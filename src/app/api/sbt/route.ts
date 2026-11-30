import { NextResponse, type NextRequest } from 'next/server';
import { verifyMessage, type Address } from 'viem';
import { getAuthenticatedAddress } from '@/lib/auth';
import {
  getDIDByWallet,
  getSBTByWallet,
  mintSBTRecord,
  addCreditsAndUpgradeUser,
  getUserProfile,
} from '@/lib/identityStore';

/**
 * POST /api/sbt
 * 발급된 DID 및 VC 해시를 기반으로 양도 불가능한 ERC-5192 SBT(소울바운드 토큰) 발행
 */
export async function POST(req: NextRequest) {
  try {
    const authenticatedAddress = await getAuthenticatedAddress();
    if (!authenticatedAddress) {
      return NextResponse.json(
        { error: '먼저 SIWE 지갑 소유권 서명 로그인을 완료해주세요.' },
        { status: 401 }
      );
    }

    const wallet = authenticatedAddress.toLowerCase();

    // 1. 이미 SBT를 보유 중인지 확인 (1인 1SBT 원칙)
    const existingSbt = await getSBTByWallet(wallet);
    if (existingSbt) {
      return NextResponse.json(
        {
          error: `이미 영구 귀속된 SBT(Token #${existingSbt.tokenId})를 보유하고 있습니다. (1지갑 1SBT 제한)`,
          sbtRecord: existingSbt,
        },
        { status: 409 }
      );
    }

    // 2. DID가 먼저 발급되어 있는지 확인
    const didRecord = await getDIDByWallet(wallet);
    if (!didRecord) {
      return NextResponse.json(
        { error: 'SBT를 발행하려면 먼저 1단계에서 DID 신원증명서(VC)를 발급받아야 합니다.' },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { mintMessage, mintSignature, txHash } = body;

    // 3. 메타마스크 SBT 민팅 서명 검증
    if (mintMessage && mintSignature) {
      const isValid = await verifyMessage({
        address: authenticatedAddress as Address,
        message: mintMessage,
        signature: mintSignature,
      });
      if (!isValid) {
        return NextResponse.json(
          { error: 'SBT 발행 서명 검증에 실패했습니다.' },
          { status: 401 }
        );
      }
    }

    // 4. 유저 보너스 크레딧(+50 P) 지급 및 배지 등급 결정
    const currentProfile = await getUserProfile(wallet);
    const badgeTier =
      currentProfile.vipLevel >= 2 ? 'VIP_SOULBOUND_GUARDIAN' : 'VERIFIED_CITIZEN';

    await addCreditsAndUpgradeUser({
      walletAddress: wallet,
      addCredits: 50,
      minVipLevel: currentProfile.vipLevel,
    });

    // 5. ERC-5192 SBT 발행 및 영구 잠금(locked = true) 설정
    const { sbt, syncedToSupabase } = await mintSBTRecord({
      walletAddress: wallet,
      did: didRecord.did,
      credentialHash: didRecord.credentialHash,
      txHash: txHash || mintSignature || null,
      badgeTier,
    });

    return NextResponse.json({
      success: true,
      message:
        'ERC-5192 소울바운드 토큰(SBT)이 영구 귀속 발행되었습니다! (양도 불가 잠금 완료 + 50 크레딧 지급)',
      syncedToSupabase,
      sbtRecord: sbt,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'SBT 발행 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/sbt
 * ERC-5192 소울바운드 토큰 양도/전송 차단 검증 시뮬레이터 (transferFrom 호출 시 Revert 재현)
 */
export async function PUT(req: NextRequest) {
  const authenticatedAddress = await getAuthenticatedAddress();
  if (!authenticatedAddress) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const { toAddress, tokenId } = body;

  return NextResponse.json(
    {
      ok: false,
      reverted: true,
      errorName: 'SoulboundTransferNotAllowed',
      standard: 'EIP-5192 (Minimal Soulbound NFTs)',
      locked: true,
      message: `🚨 스마트 컨트랙트 실행 거부(Revert): Token #${tokenId || 1}은(는) 소울바운드 토큰(SBT, locked=true)이므로 타인(${toAddress || '0x...'})에게 양도하거나 판매할 수 없습니다!`,
    },
    { status: 403 }
  );
}
