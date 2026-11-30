import { verifyMessage, type Address } from 'viem';
import { cookies } from 'next/headers';
import crypto from 'crypto';

const AUTH_COOKIE_NAME = 'web3_session';
const NONCE_COOKIE_NAME = 'web3_nonce';
const AUTH_SECRET = process.env.AUTH_SECRET || 'fallback-secret-key-change-in-production-min-32-chars';

/**
 * 암호학적으로 안전한 16바이트 16진수 Nonce 생성
 */
export function generateNonce(): string {
  return crypto.randomBytes(16).toString('hex');
}

/**
 * 세션 토큰 서명 (주소 변조 방지용 HMAC)
 */
export function createSessionToken(address: string): string {
  const payload = JSON.stringify({
    address: address.toLowerCase(),
    iat: Date.now(),
    exp: Date.now() + 1000 * 60 * 60 * 24, // 24시간
  });
  const hmac = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('hex');
  return Buffer.from(payload).toString('base64url') + '.' + hmac;
}

/**
 * 세션 토큰 검증 및 인증된 지갑 주소 추출
 */
export function verifySessionToken(token: string): Address | null {
  try {
    const [payloadB64, hmac] = token.split('.');
    if (!payloadB64 || !hmac) return null;

    const payloadStr = Buffer.from(payloadB64, 'base64url').toString('utf-8');
    const expectedHmac = crypto.createHmac('sha256', AUTH_SECRET).update(payloadStr).digest('hex');

    if (!crypto.timingSafeEqual(Buffer.from(hmac), Buffer.from(expectedHmac))) {
      return null;
    }

    const payload = JSON.parse(payloadStr);
    if (Date.now() > payload.exp) {
      return null; // 만료됨
    }

    return payload.address as Address;
  } catch {
    return null;
  }
}

/**
 * 서버 요청의 쿠키에서 현재 인증된 지갑 주소 가져오기
 */
export async function getAuthenticatedAddress(): Promise<Address | null> {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!sessionToken) return null;
  return verifySessionToken(sessionToken);
}

export { AUTH_COOKIE_NAME, NONCE_COOKIE_NAME };
