import crypto from 'crypto';
import { cookies } from 'next/headers';

export const PORTAL_COOKIE_NAME = 'portal_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 dias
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

export function createPortalToken(funcionarioId) {
  const payload = {
    id: String(funcionarioId),
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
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

export function getPortalCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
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
