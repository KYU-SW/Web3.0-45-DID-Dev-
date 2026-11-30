import { keccak256, toHex, type Address, type Hex } from 'viem';

export interface W3CDIDDocument {
  '@context': string[];
  id: string;
  controller: string;
  verificationMethod: Array<{
    id: string;
    type: string;
    controller: string;
    blockchainAccountId: string;
  }>;
  authentication: string[];
  assertionMethod: string[];
}

export interface W3CVerifiableCredential {
  '@context': string[];
  id: string;
  type: string[];
  issuer: {
    id: string;
    name: string;
  };
  issuanceDate: string;
  credentialSubject: {
    id: string;
    walletAddress: string;
    workerName: string;
    nationalLicenseName: string;
    nationalLicenseNo: string;
    licensedEquipments: string[];
    safetyEducationCompleted: boolean;
    safetyEducationHours: number;
    network: string;
    chainId: number;
    vipLevel: number;
    sybilResistance: string;
    verified: boolean;
  };
  proof?: {
    type: string;
    created: string;
    verificationMethod: string;
    proofPurpose: string;
    credentialHash: Hex;
    jws: string;
  };
}

export interface SBTRecord {
  tokenId: number;
  walletAddress: string;
  did: string;
  credentialHash: Hex;
  txHash: string | null;
  locked: true; // ERC-5192: Soulbound 토큰은 항상 locked = true (면허 대여/양도 불가)
  badgeTier: string;
  name: string;
  symbol: string;
  standard: 'ERC-5192 (Soulbound)';
  mintedAt: string;
}

/**
 * 지갑 주소를 기반으로 표준 W3C did:ethr 식별자 생성 (EIP-1056)
 */
export function formatEthrDid(address: string, network = 'sepolia'): string {
  return `did:ethr:${network}:${address.toLowerCase()}`;
}

/**
 * W3C 표준 DID Document 생성
 */
export function buildDidDocument(
  address: string,
  chainId = 11155111,
  network = 'sepolia'
): W3CDIDDocument {
  const normalized = address.toLowerCase();
  const did = formatEthrDid(normalized, network);
  const keyId = `${did}#controller`;

  return {
    '@context': [
      'https://www.w3.org/ns/did/v1',
      'https://w3id.org/security/suites/secp256k1recovery-2020/v2',
    ],
    id: did,
    controller: did,
    verificationMethod: [
      {
        id: keyId,
        type: 'EcdsaSecp256k1RecoveryMethod2020',
        controller: did,
        blockchainAccountId: `eip155:${chainId}:${normalized}`,
      },
    ],
    authentication: [keyId],
    assertionMethod: [keyId],
  };
}

/**
 * 공장근로자 국가공인 자격증 및 사내 안전교육 이수 W3C Verifiable Credential (VC) 생성
 */
export function createVerifiableCredential({
  address,
  vipLevel = 1,
  chainId = 11155111,
  network = 'sepolia',
  signatureHex,
  workerName = '현장 기술작업자',
  licensedEquipments = ['FORKLIFT', 'CRANE', 'HAZMAT'],
}: {
  address: Address | string;
  vipLevel?: number;
  chainId?: number;
  network?: string;
  signatureHex: string;
  workerName?: string;
  licensedEquipments?: string[];
}): { vc: W3CVerifiableCredential; credentialHash: Hex } {
  const normalized = address.toLowerCase();
  const did = formatEthrDid(normalized, network);
  const issuedAt = new Date().toISOString();

  const licenseLabels: Record<string, string> = {
    FORKLIFT: '지게차운전기능사',
    CRANE: '타워크레인운전기능사',
    HAZMAT: '위험물기능사(특수취급)',
  };

  const nationalLicenseName = licensedEquipments
    .map((eq) => licenseLabels[eq] || eq)
    .join(', ');

  const coreVc: W3CVerifiableCredential = {
    '@context': [
      'https://www.w3.org/2018/credentials/v1',
      'https://w3id.org/security/suites/eip712sig-2021/v1',
    ],
    id: `urn:uuid:${did}:${issuedAt}`,
    type: [
      'VerifiableCredential',
      'IndustrialEquipmentLicenseCredential',
      'SafetyTrainingCompletionCredential',
    ],
    issuer: {
      id: 'did:web:smartfactory-safety-authority.kr:issuer',
      name: '국가공인 산업안전 자격검정 및 사내 안전교육 인증원',
    },
    issuanceDate: issuedAt,
    credentialSubject: {
      id: did,
      walletAddress: normalized,
      workerName,
      nationalLicenseName,
      nationalLicenseNo: `HRDK-2026-${normalized.slice(2, 8).toUpperCase()}`,
      licensedEquipments,
      safetyEducationCompleted: true,
      safetyEducationHours: 24,
      network,
      chainId,
      vipLevel,
      sybilResistance: 'EIP-4361-SIWE-Verified',
      verified: true,
    },
  };

  const payloadString = JSON.stringify(coreVc.credentialSubject);
  const credentialHash = keccak256(toHex(payloadString));

  const signedVc: W3CVerifiableCredential = {
    ...coreVc,
    proof: {
      type: 'EthereumEip712Signature2021',
      created: issuedAt,
      verificationMethod: 'did:web:smartfactory-safety-authority.kr:issuer#key-1',
      proofPurpose: 'assertionMethod',
      credentialHash,
      jws: signatureHex,
    },
  };

  return { vc: signedVc, credentialHash };
}
