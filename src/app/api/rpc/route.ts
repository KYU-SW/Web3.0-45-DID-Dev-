import { NextResponse, type NextRequest } from 'next/server';
import { encodeAbiParameters, parseAbiParameters, parseEther, toHex } from 'viem';
import { getSBTByWallet } from '@/lib/identityStore';

export const SBT_CONTRACT_ADDRESS = '0x5192000000000000000000000000000000005192';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

async function handleSingleRpc(payload: any) {
  const { id = 1, method, params = [] } = payload || {};
  const ok = (result: any) => ({ jsonrpc: '2.0', id, result });
  const err = (code: number, message: string) => ({
    jsonrpc: '2.0',
    id,
    error: { code, message },
  });

  switch (method) {
    case 'eth_chainId':
      return ok('0x7a69'); // 31337 (Web3 2026 Local Ethereum Chain)

    case 'net_version':
      return ok('31337');

    case 'eth_blockNumber':
      return ok('0x7270e0'); // 7,500,000

    case 'eth_gasPrice':
    case 'eth_maxPriorityFeePerGas':
      return ok('0x3b9aca00'); // 1 gwei

    case 'eth_getBalance': {
      // 모든 연결 지갑에 테스트용 100 ETH 기본 제공
      const hundredEthHex = toHex(parseEther('100'));
      return ok(hundredEthHex);
    }

    case 'eth_getTransactionCount':
      return ok('0x1');

    case 'eth_getCode': {
      const target = (params[0] || '').toLowerCase();
      if (target === SBT_CONTRACT_ADDRESS.toLowerCase()) {
        // 스마트 컨트랙트 바이트코드 존재 표시
        return ok('0x6080604052600436106049576000357c0100000000000000000000000000000000000000000000000000000000900463ffffffff16806370a0823114605057005b');
      }
      return ok('0x');
    }

    case 'eth_estimateGas': {
      const callObj = params[0] || {};
      const data: string = (callObj.data || '').toLowerCase();
      // SBT 전송(transfer / transferFrom) 시도 시 메타마스크에서 즉시 Revert 발생!
      if (data.startsWith('0xa9059cbb') || data.startsWith('0x23b872dd')) {
        return err(
          3,
          'execution reverted: SoulboundTransferNotAllowed (ERC-5192: 양도 불가능한 SBT 토큰입니다!)'
        );
      }
      return ok('0x5208');
    }

    case 'eth_call': {
      const callObj = params[0] || {};
      const to = (callObj.to || '').toLowerCase();
      const data: string = (callObj.data || callObj.input || '').toLowerCase();

      if (to === SBT_CONTRACT_ADDRESS.toLowerCase()) {
        // 1. balanceOf(address) -> 0x70a08231
        if (data.startsWith('0x70a08231') && data.length >= 74) {
          const walletAddress = '0x' + data.slice(-40);
          const sbt = await getSBTByWallet(walletAddress);
          const balanceWei = sbt ? parseEther('1') : BigInt(0);
          return ok(
            encodeAbiParameters(parseAbiParameters('uint256'), [balanceWei])
          );
        }

        // 2. decimals() -> 0x313ce567
        if (data.startsWith('0x313ce567')) {
          return ok(
            encodeAbiParameters(parseAbiParameters('uint8'), [18])
          );
        }

        // 3. symbol() -> 0x95d89b41
        if (data.startsWith('0x95d89b41')) {
          return ok(
            encodeAbiParameters(parseAbiParameters('string'), ['VIDSBT'])
          );
        }

        // 4. name() -> 0x06fdde03
        if (data.startsWith('0x06fdde03')) {
          return ok(
            encodeAbiParameters(parseAbiParameters('string'), [
              'Web3 2026 Verified Identity SBT',
            ])
          );
        }

        // 5. locked(uint256) -> ERC-5192 (0xb45a3c0e)
        if (data.startsWith('0xb45a3c0e')) {
          return ok(
            encodeAbiParameters(parseAbiParameters('bool'), [true])
          );
        }

        // 6. transfer / transferFrom 호출 시 Revert
        if (data.startsWith('0xa9059cbb') || data.startsWith('0x23b872dd')) {
          return err(
            3,
            'execution reverted: SoulboundTransferNotAllowed (ERC-5192: 양도 불가능한 SBT 토큰입니다!)'
          );
        }
      }

      return ok(
        '0x0000000000000000000000000000000000000000000000000000000000000001'
      );
    }

    case 'eth_getBlockByNumber':
      return ok({
        number: '0x7270e0',
        hash: '0x1111111111111111111111111111111111111111111111111111111111111111',
        parentHash:
          '0x0000000000000000000000000000000000000000000000000000000000000000',
        timestamp: toHex(Math.floor(Date.now() / 1000)),
        gasLimit: '0x1c9c380',
        gasUsed: '0x0',
        baseFeePerGas: '0x3b9aca00',
        transactions: [],
      });

    default:
      return ok(null);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    if (Array.isArray(body)) {
      const results = await Promise.all(body.map((item) => handleSingleRpc(item)));
      return NextResponse.json(results, { headers: CORS_HEADERS });
    }

    const result = await handleSingleRpc(body);
    return NextResponse.json(result, { headers: CORS_HEADERS });
  } catch (error: any) {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32603, message: error?.message || 'Internal RPC error' },
      },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
