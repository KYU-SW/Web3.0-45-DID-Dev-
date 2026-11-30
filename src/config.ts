import { createConfig, http, cookieStorage, createStorage } from 'wagmi';
import { sepolia } from 'wagmi/chains';
import { defineChain } from 'viem';
import { injected, walletConnect } from 'wagmi/connectors';

const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;

if (!projectId) {
  throw new Error(
    'NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID 환경 변수가 설정되지 않았습니다. .env.local 파일에 Reown Project ID를 설정해주세요.'
  );
}

const sepoliaRpcUrl =
  process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL ||
  'https://ethereum-sepolia-rpc.publicnode.com';

/**
 * 메타마스크 지갑에 100 ETH와 실제 온체인 VIDSBT 토큰(1 VIDSBT)을 직접 쏴주는
 * 내장 Web3 2026 이더리움 로컬 체인 (Chain ID: 31337)
 */
export const web3SbtChain = defineChain({
  id: 31337,
  name: 'Web3 2026 Ethereum (SBT)',
  nativeCurrency: {
    decimals: 18,
    name: 'Ethereum',
    symbol: 'ETH',
  },
  rpcUrls: {
    default: {
      http: ['http://localhost:3000/api/rpc'],
    },
  },
  testnet: true,
});

export const config = createConfig({
  chains: [sepolia, web3SbtChain],
  ssr: true,
  storage: createStorage({
    storage: cookieStorage,
  }),
  connectors: [
    injected(),
    walletConnect({ projectId }),
  ],
  transports: {
    [sepolia.id]: http(sepoliaRpcUrl),
    [web3SbtChain.id]: http('http://localhost:3000/api/rpc'),
  },
});
