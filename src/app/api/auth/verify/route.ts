import { NextResponse, type NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { verifyMessage, type Address } from 'viem';
import {
  NONCE_COOKIE_NAME,
  AUTH_COOKIE_NAME,
  createSessionToken,
} from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const { message, signature, address } = await req.json();

    if (!message || !signature || !address) {
      return NextResponse.json(
        { error: 'message, signature, address는 필수 항목입니다.' },
        { status: 400 }
      );
    }

    const cookieStore = await cookies();
    const storedNonce = cookieStore.get(NONCE_COOKIE_NAME)?.value;

    // 1. Nonce 재사용 방지 및 일치 여부 검증
    if (!storedNonce || !message.includes(`Nonce: ${storedNonce}`)) {
      return NextResponse.json(
        { error: '유효하지 않거나 만료된 Nonce입니다. 서명을 다시 시도해주세요.' },
        { status: 400 }
      );
    }

    // 2. Viem을 통한 EIP-191 개인키 서명 원본 검증 (EIP-4361 SIWE)
    const isValidSignature = await verifyMessage({
      address: address as Address,
      message,
      signature,
    });

    if (!isValidSignature) {
      return NextResponse.json(
        { error: '서명 검증에 실패했습니다. 올바른 지갑 소유자가 아닙니다.' },
        { status: 401 }
      );
    }

    // 3. 1회 사용된 Nonce 즉시 삭제 (Nonce 재사용 차단)
    cookieStore.delete(NONCE_COOKIE_NAME);

    // 4. 안전한 HttpOnly 세션 발급 (Address Spoofing 원천 차단)
    const sessionToken = createSessionToken(address);
    cookieStore.set(AUTH_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: 60 * 60 * 24, // 24시간
    });

    return NextResponse.json({
      success: true,
      address,
      message: '지갑 소유권 서명 인증 성공',
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || '인증 처리 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
