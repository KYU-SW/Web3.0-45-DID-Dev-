import { NextResponse, type NextRequest } from 'next/server';
import { verifyMessage, type Address } from 'viem';
import crypto from 'crypto';
import { getAuthenticatedAddress } from '@/lib/auth';
import {
  formatEthrDid,
  buildDidDocument,
  createVerifiableCredential,
} from '@/lib/did';
import {
  getDIDByWallet,
  saveDIDRecord,
  getSBTByWallet,
  getUserProfile,
} from '@/lib/identityStore';

export async function GET() {
  const address = await getAuthenticatedAddress();
  if (!address) {
    return NextResponse.json(
      { error: 'SIWE 서명 로그인이 필요합니다.' },
      { status: 401 }
    );
  }

  const [didRecord, sbtRecord] = await Promise.all([
    getDIDByWallet(address),
    getSBTByWallet(address),
  ]);

  return NextResponse.json({
    authenticated: true,
    address,
    did: didRecord?.did || formatEthrDid(address),
    hasDID: Boolean(didRecord),
    didRecord,
    hasSBT: Boolean(sbtRecord),
    sbtRecord,
  });
}

export async function POST(req: NextRequest) {
  try {
    const authenticatedAddress = await getAuthenticatedAddress();
    if (!authenticatedAddress) {
      return NextResponse.json(
        { error: '먼저 SIWE 지갑 소유권 서명 로그인을 완료해주세요.' },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const {
      claimMessage,
      claimSignature,
      licensedEquipments = ['FORKLIFT', 'CRANE', 'HAZMAT'],
    } = body;

    if (claimMessage && claimSignature) {
      const valid = await verifyMessage({
        address: authenticatedAddress as Address,
        message: claimMessage,
        signature: claimSignature,
      });
      if (!valid) {
        return NextResponse.json(
          { error: 'DID 발급 요청 서명이 유효하지 않습니다.' },
          { status: 401 }
        );
      }
    }

    const userProfile = await getUserProfile(authenticatedAddress);
    const did = formatEthrDid(authenticatedAddress, 'sepolia');
    const didDocument = buildDidDocument(authenticatedAddress, 11155111, 'sepolia');

    const secret = process.env.AUTH_SECRET || 'did-issuer-secret-key-2026';
    const issuerSig =
      claimSignature ||
      '0x' +
        crypto
          .createHmac('sha256', secret)
          .update(`${did}:${userProfile.vipLevel}:${Date.now()}`)
          .digest('hex');

    const { vc, credentialHash } = createVerifiableCredential({
      address: authenticatedAddress,
      vipLevel: userProfile.vipLevel,
      chainId: 11155111,
      network: 'sepolia',
      signatureHex: issuerSig,
      licensedEquipments,
    });

    const record = {
      did,
      walletAddress: authenticatedAddress.toLowerCase(),
      didDocument,
      verifiableCredential: vc,
      credentialHash,
      status: 'active' as const,
      issuedAt: vc.issuanceDate,
    };

    const { syncedToSupabase } = await saveDIDRecord(record);

    return NextResponse.json({
      success: true,
      message:
        '국가공인 특수장비 자격증 및 사내 안전교육 이수 DID 증명서(VC)가 발급되었습니다.',
      syncedToSupabase,
      didRecord: record,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'DID 발급 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
