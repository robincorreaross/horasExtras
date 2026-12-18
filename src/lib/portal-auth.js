import crypto from 'crypto';
import { cookies } from 'next/headers';

export const PORTAL_COOKIE_NAME = 'portal_session';
export const SESSION_IDLE_SECONDS = 60 * 60; // 60 minutos de inatividade
const ALLOWED_PORTAL_TYPES = new Set(['extra_50', 'extra_100']);

function getSecret() {
  return (
    process.env.PORTAL_SESSION_SECRET ||
    process.env.CRON_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'timeflow-portal-session-secret'
  );
}

function sign(payloadB64) {
  return crypto
    .createHmac('sha256', getSecret())
    .update(payloadB64)
    .digest('base64url');
}

export function isValidFourDigitPin(pin) {
  return /^\d{4}$/.test(String(pin ?? ''));
}

export function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(pin), salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPin(pin, storedHash) {
  if (!storedHash || typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(String(pin), salt, 32);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export function createPortalToken(funcionarioId) {
  const payload = {
    id: String(funcionarioId),
    exp: Math.floor(Date.now() / 1000) + SESSION_IDLE_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = sign(payloadB64);
  return `${payloadB64}.${signature}`;
}

export function verifyPortalToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadB64, signature] = parts;
  const expected = sign(payloadB64);

  try {
    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload?.id || !payload?.exp) return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;

    return payload;
  } catch {
    return null;
  }
}

export async function getPortalSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(PORTAL_COOKIE_NAME)?.value;
  return verifyPortalToken(token);
}

/**
 * Cookie de sessão puro (sem maxAge/expires):
 * é descartado pelo navegador ao fechar e expira no servidor após 60 min sem atividade.
 */
export function getPortalCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  };
}

export function attachRefreshedPortalCookie(response, funcionarioId) {
  const freshToken = createPortalToken(funcionarioId);
  response.cookies.set(PORTAL_COOKIE_NAME, freshToken, getPortalCookieOptions());
  return response;
}

export function clearPortalCookie(response) {
  response.cookies.set(PORTAL_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return response;
}

export function getBrazilTodayParts() {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const formatted = formatter.format(new Date()); // YYYY-MM-DD
  const [yearStr, monthStr, dayStr] = formatted.split('-');
  return {
    today: formatted,
    year: parseInt(yearStr, 10),
    monthIndex: parseInt(monthStr, 10) - 1, // 0-11
    monthNumber: parseInt(monthStr, 10), // 1-12
    day: parseInt(dayStr, 10),
  };
}

export function isDateInCurrentBrazilMonth(dateValue) {
  if (!dateValue) return false;
  const dateStr =
    dateValue instanceof Date
      ? dateValue.toISOString().split('T')[0]
      : String(dateValue).split('T')[0];

  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;

  const y = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const { year, monthNumber } = getBrazilTodayParts();
  return y === year && m === monthNumber;
}

export function isAllowedPortalMovementType(tipo) {
  return ALLOWED_PORTAL_TYPES.has(tipo);
}
