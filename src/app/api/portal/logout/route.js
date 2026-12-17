import { PORTAL_COOKIE_NAME } from '@/lib/portal-auth';
import { NextResponse } from 'next/server';

// POST /api/portal/logout - Encerra sessão do funcionário
export async function POST() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(PORTAL_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return response;
}
