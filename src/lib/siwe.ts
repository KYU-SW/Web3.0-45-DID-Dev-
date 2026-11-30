import type { Address } from 'viem';

/**
 * EIP-4361 (SIWE: Sign-In with Ethereum) 표준 규격 메시지 생성 헬퍼
 * 클라이언트 및 서버 어디서든 호출 가능한 순수 유틸리티
 */
export function createSiweMessage({
  domain,
  address,
  statement,
  uri,
  version = '1',
  chainId,
  nonce,
  issuedAt,
}: {
  domain: string;
  address: Address;
  statement: string;
  uri: string;
  version?: string;
  chainId: number;
  nonce: string;
  issuedAt: string;
}) {
  return `${domain} wants you to sign in with your Ethereum account:\n${address}\n\n${statement}\n\nURI: ${uri}\nVersion: ${version}\nChain ID: ${chainId}\nNonce: ${nonce}\nIssued At: ${issuedAt}`;
}
