import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { generateNonce, NONCE_COOKIE_NAME } from '@/lib/auth';

export async function GET() {
  const nonce = generateNonce();
  const cookieStore = await cookies();

  cookieStore.set(NONCE_COOKIE_NAME, nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 60 * 10, // 10분 유효
  });

  return NextResponse.json({ nonce });
}
