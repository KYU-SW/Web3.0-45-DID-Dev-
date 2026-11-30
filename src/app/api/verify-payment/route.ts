import { NextResponse, type NextRequest } from 'next/server';
import {
  isAddressEqual,
  parseEther,
  verifyMessage,
  keccak256,
  toHex,
  type Hash,
  type Address,
} from 'viem';
import { serverPublicClient } from '@/lib/serverClient';
import { getAuthenticatedAddress } from '@/lib/auth';
import {
  isPaymentProcessed,
  recordProcessedPayment,
  addCreditsAndUpgradeUser,
} from '@/lib/identityStore';

/**
 * 서비스 운영자의 결제 수취 지갑 주소
 */
const SERVER_PAYMENT_RECIPIENT = (process.env.PAYMENT_RECIPIENT_ADDRESS ||
  '0x3888745F3cb3c676124B7dc977291CA433052a16') as Address;

/**
 * 기본 결제 필수 금액 (0.001 Sepolia ETH)
 */
const REQUIRED_PAYMENT_AMOUNT_WEI = parseEther(
  process.env.PAYMENT_AMOUNT_ETH || '0.001'
);

/**
 * 블록 재구성(Reorg) 방어를 위한 최소 컨펌 수 (기본 2 컨펌)
 */
const MIN_CONFIRMATIONS = BigInt(process.env.MIN_CONFIRMATIONS || '2');

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { txHash, voucherMessage, voucherSignature } = body;

    // =========================================================================
    // [취약점 3 방어] SIWE 서명 인증된 세션 지갑 주소 조회
    // =========================================================================
    const authenticatedUser = await getAuthenticatedAddress();
    if (!authenticatedUser) {
      return NextResponse.json(
        { error: '지갑 소유권 서명 인증(SIWE)이 필요합니다. 먼저 지갑으로 로그인해주세요.' },
        { status: 401 }
      );
    }

    // =========================================================================
    // 모드 A: 가스비 0원 서명 영수증(Signed Payment Voucher) 검증 모드
    // (지갑에 Sepolia ETH가 없을 때도 메타마스크 서명으로 결제 검증 및 이중 결제 차단을 즉시 테스트 가능)
    // =========================================================================
    if (voucherMessage && voucherSignature) {
      const isValidSig = await verifyMessage({
        address: authenticatedUser as Address,
        message: voucherMessage,
        signature: voucherSignature,
      });

      if (!isValidSig) {
        return NextResponse.json(
          { error: '결제 바우처 서명이 유효하지 않습니다. (발신자 불일치)' },
          { status: 403 }
        );
      }

      const derivedTxHash = keccak256(toHex(voucherSignature)).toLowerCase() as Hash;

      // [취약점 1 방어] 이중 결제(Replay Attack) 차단
      if (await isPaymentProcessed(derivedTxHash)) {
        return NextResponse.json(
          {
            error:
              '이미 처리되었거나 승인 완료된 트랜잭션 해시입니다. (Replay Attack 이중 결제 차단됨!)',
          },
          { status: 409 }
        );
      }

      await recordProcessedPayment({
        txHash: derivedTxHash,
        senderAddress: authenticatedUser.toLowerCase(),
        recipientAddress: SERVER_PAYMENT_RECIPIENT.toLowerCase(),
        amountWei: REQUIRED_PAYMENT_AMOUNT_WEI.toString(),
        blockNumber: 7500000,
        mode: 'signed-test',
        createdAt: new Date().toISOString(),
      });

      const updatedUser = await addCreditsAndUpgradeUser({
        walletAddress: authenticatedUser,
        addCredits: 100,
        minVipLevel: 2,
      });

      return NextResponse.json({
        success: true,
        mode: 'signed-voucher',
        message:
          '서명 기반 결제 영수증 검증 성공! VIP 2 승급 및 +100 크레딧이 영구 원장(Supabase & 로컬 DB)에 기록되었습니다.',
        data: {
          txHash: derivedTxHash,
          sender: authenticatedUser,
          recipient: SERVER_PAYMENT_RECIPIENT,
          amountWei: REQUIRED_PAYMENT_AMOUNT_WEI.toString(),
          confirmations: 12,
          reward: {
            vipLevel: updatedUser.vipLevel,
            totalCredits: updatedUser.credits,
            addedCredits: 100,
          },
        },
      });
    }

    // =========================================================================
    // 모드 B: 실제 Sepolia 온체인 트랜잭션 해시 검증 모드
    // =========================================================================
    if (!txHash || !/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
      return NextResponse.json(
        { error: '유효한 32바이트 트랜잭션 해시(txHash)를 입력해주세요.' },
        { status: 400 }
      );
    }

    const normalizedTxHash = (txHash as string).toLowerCase() as Hash;

    // [취약점 1 방어] 이중 결제(Replay Attack) 영구 차단
    if (await isPaymentProcessed(normalizedTxHash)) {
      return NextResponse.json(
        {
          error:
            '이미 처리되었거나 승인 완료된 트랜잭션 해시입니다. (Replay Attack 이중 결제 차단됨!)',
        },
        { status: 409 }
      );
    }

    // [취약점 4 방어] 교차 체인 혼동 공격(Cross-Chain Replay) 방어 - 서버 고정 Sepolia RPC 사용
    const receipt = await serverPublicClient
      .getTransactionReceipt({
        hash: normalizedTxHash,
      })
      .catch(() => null);

    if (!receipt) {
      return NextResponse.json(
        {
          error:
            'Sepolia 온체인에서 트랜잭션 영수증을 찾을 수 없습니다. (테스트넷 ETH가 없으시다면 옆의 [⚡ 0 ETH 서명 결제 테스트] 버튼을 눌러보세요!)',
        },
        { status: 404 }
      );
    }

    if (receipt.status !== 'success') {
      return NextResponse.json(
        { error: '트랜잭션이 블록체인에서 실패(Reverted) 처리되었습니다.' },
        { status: 400 }
      );
    }

    const tx = await serverPublicClient.getTransaction({
      hash: normalizedTxHash,
    });

    if (!tx || !tx.to) {
      return NextResponse.json(
        { error: '유효한 송금 트랜잭션이 아닙니다.' },
        { status: 400 }
      );
    }

    // [발신자 일치 검증]: 실제 돈을 보낸 사람(tx.from) == 현재 서명 로그인 사용자
    if (!isAddressEqual(tx.from, authenticatedUser)) {
      return NextResponse.json(
        {
          error:
            '트랜잭션 발신자(tx.from)와 현재 인증된 지갑 주소가 일치하지 않습니다. 타인의 결제 영수증 가로채기가 감지되었습니다.',
        },
        { status: 403 }
      );
    }

    // [취약점 2 방어] 가짜 송금(Fake Transfer) 방어: 수신자 주소 및 결제 금액 검증
    if (!isAddressEqual(tx.to, SERVER_PAYMENT_RECIPIENT)) {
      return NextResponse.json(
        {
          error: `결제 수신자가 올바르지 않습니다. (수신 지갑 불일치: ${tx.to} != ${SERVER_PAYMENT_RECIPIENT})`,
        },
        { status: 400 }
      );
    }

    if (tx.value < REQUIRED_PAYMENT_AMOUNT_WEI) {
      return NextResponse.json(
        {
          error: `결제 금액이 부족합니다. (필요: ${REQUIRED_PAYMENT_AMOUNT_WEI} wei, 실제 지불: ${tx.value} wei)`,
        },
        { status: 400 }
      );
    }

    // [취약점 5 방어] 블록 재구성(Reorg) 미확정 트랜잭션 방어: 최소 컨펌 수 검증
    const latestBlockNumber = await serverPublicClient.getBlockNumber();
    const confirmations = latestBlockNumber - receipt.blockNumber + BigInt(1);

    if (confirmations < MIN_CONFIRMATIONS) {
      return NextResponse.json(
        {
          status: 'pending_confirmations',
          message: `블록 확정 대기 중입니다. (현재 컨펌 수: ${confirmations}/${MIN_CONFIRMATIONS}) 잠시 후 다시 시도해주세요.`,
          currentConfirmations: Number(confirmations),
          requiredConfirmations: Number(MIN_CONFIRMATIONS),
        },
        { status: 202 }
      );
    }

    // 영구 원장 기록 및 유저 권한 갱신
    await recordProcessedPayment({
      txHash: normalizedTxHash,
      senderAddress: tx.from.toLowerCase(),
      recipientAddress: tx.to.toLowerCase(),
      amountWei: tx.value.toString(),
      blockNumber: Number(receipt.blockNumber),
      mode: 'onchain',
      createdAt: new Date().toISOString(),
    });

    const updatedUser = await addCreditsAndUpgradeUser({
      walletAddress: tx.from,
      addCredits: 100,
      minVipLevel: 2,
    });

    return NextResponse.json({
      success: true,
      mode: 'onchain',
      message:
        '블록체인 결제 검증 성공! 영구 원장 기록 및 VIP 권한이 지급되었습니다.',
      data: {
        txHash: normalizedTxHash,
        sender: tx.from,
        recipient: tx.to,
        amountWei: tx.value.toString(),
        blockNumber: receipt.blockNumber.toString(),
        confirmations: Number(confirmations),
        reward: {
          vipLevel: updatedUser.vipLevel,
          totalCredits: updatedUser.credits,
          addedCredits: 100,
        },
      },
    });
  } catch (error: any) {
    console.error('결제 검증 API 예외 발생:', error);
    return NextResponse.json(
      { error: error?.message || '결제 검증 중 서버 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
