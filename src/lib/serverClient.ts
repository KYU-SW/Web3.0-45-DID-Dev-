import { createPublicClient, http } from 'viem';
import { sepolia } from 'viem/chains';

const serverRpcUrl =
  process.env.SEPOLIA_SERVER_RPC_URL ||
  process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL ||
  'https://ethereum-sepolia-rpc.publicnode.com';

/**
 * 백엔드 전용 온체인 검증 클라이언트
 * - [취약점 방어: Cross-Chain Replay]
 *   클라이언트가 보낸 chainId/RPC를 절대 참조하지 않고,
 *   서버에서 고정된 Sepolia 체인 및 RPC 엔드포인트만 사용합니다.
 */
export const serverPublicClient = createPublicClient({
  chain: sepolia,
  transport: http(serverRpcUrl, {
    timeout: 10_000,
    retryCount: 3,
  }),
});
