import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getAuthenticatedAddress } from '@/lib/auth';
import {
  getDIDByWallet,
  getSBTByWallet,
  getUserProfile,
} from '@/lib/identityStore';

/**
 * GET /api/vip-vault
 * [SBT & DID 전용 보호된 웹서버 API]
 * - 1) SIWE 지갑 소유권 서명 여부
 * - 2) W3C DID & Verifiable Credential 유효 여부
 * - 3) ERC-5192 SBT(소울바운드 토큰) 보유 및 locked == true 여부
 * 위 3가지를 모두 통과한 지갑에게만 서버의 기밀 리소스와 인증 토큰을 개방합니다.
 */
export async function GET() {
  const address = await getAuthenticatedAddress();
  if (!address) {
    return NextResponse.json(
      {
        accessGranted: false,
        reason: 'SIWE_REQUIRED',
        error: '접근 거부: 먼저 SIWE 지갑 소유권 서명 로그인이 필요합니다.',
      },
      { status: 401 }
    );
  }

  const wallet = address.toLowerCase();
  const [didRecord, sbtRecord, userProfile] = await Promise.all([
    getDIDByWallet(wallet),
    getSBTByWallet(wallet),
    getUserProfile(wallet),
  ]);

  if (!didRecord || didRecord.status !== 'active') {
    return NextResponse.json(
      {
        accessGranted: false,
        reason: 'DID_REQUIRED',
        error: '접근 거부: 유효한 W3C DID 신원증명서(VC)가 없습니다. 1단계 DID를 먼저 발급받아주세요.',
      },
      { status: 403 }
    );
  }

  if (!sbtRecord || sbtRecord.locked !== true) {
    return NextResponse.json(
      {
        accessGranted: false,
        reason: 'SBT_REQUIRED',
        error: '접근 거부: 지갑에 귀속된 ERC-5192 소울바운드 토큰(SBT)이 없습니다. 2단계 SBT를 먼저 발행해주세요.',
      },
      { status: 403 }
    );
  }

  // 모든 신원/SBT 검증 통과 -> 보안 서버 리소스 발급
  const accessTicket =
    'SBT-ACCESS-' +
    crypto
      .createHash('sha256')
      .update(`${wallet}:${sbtRecord.tokenId}:${didRecord.credentialHash}`)
      .digest('hex')
      .slice(0, 24)
      .toUpperCase();

  return NextResponse.json({
    accessGranted: true,
    message: '🎉 DID + ERC-5192 SBT 신원 검증 통과! 보호된 Web3 보안 서버 볼트가 개방되었습니다.',
    vaultData: {
      accessTicket,
      verifiedDid: didRecord.did,
      sbtTokenId: sbtRecord.tokenId,
      sbtStandard: sbtRecord.standard,
      soulboundLocked: sbtRecord.locked,
      vipLevel: userProfile.vipLevel,
      availableCredits: userProfile.credits,
      serverSecretPayload: {
        nodeEndpoint: 'wss://secure-node.web3-2026.internal/v1/stream',
        privilegeRole: userProfile.vipLevel >= 2 ? 'SBT_VIP_OPERATOR' : 'SBT_VERIFIED_MEMBER',
        unlockedAt: new Date().toISOString(),
      },
    },
  });
}
