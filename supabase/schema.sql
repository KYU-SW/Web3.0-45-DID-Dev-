-- ============================================================================
-- Web3 2026 통합 스키마 (결제 + 유저 + W3C DID 신원증명 + ERC-5192 SBT 소울바운드 토큰)
-- ============================================================================

-- 1. 온체인 결제 영수증 장부 (Replay Attack 방어)
CREATE TABLE IF NOT EXISTS processed_payments (
    tx_hash TEXT PRIMARY KEY,
    sender_address TEXT NOT NULL,
    recipient_address TEXT NOT NULL,
    amount_wei NUMERIC NOT NULL,
    block_number BIGINT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. 유저 정보 및 권한 장부
CREATE TABLE IF NOT EXISTS users (
    wallet_address TEXT PRIMARY KEY,
    vip_level INTEGER DEFAULT 1,
    credits INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. W3C DID (탈중앙화 신원증명) 및 Verifiable Credential(VC) 저장소
CREATE TABLE IF NOT EXISTS did_identities (
    did TEXT PRIMARY KEY,                       -- 예: did:ethr:sepolia:0x3888...
    wallet_address TEXT UNIQUE NOT NULL,        -- 소유자 지갑 주소 (소문자)
    did_document JSONB NOT NULL,                -- W3C 표준 DID Document
    verifiable_credential JSONB NOT NULL,       -- 발급된 VC (Verifiable Credential)
    credential_hash TEXT NOT NULL,              -- VC의 Keccak256 해시 (0x...)
    status TEXT DEFAULT 'active',               -- active | revoked
    issued_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 4. ERC-5192 SBT (소울바운드 토큰 - 양도 불가 인증 배지) 원장
CREATE TABLE IF NOT EXISTS sbt_tokens (
    token_id SERIAL PRIMARY KEY,
    wallet_address TEXT UNIQUE NOT NULL,        -- 영구 귀속된 소유자 지갑 주소 (양도 불가)
    did TEXT NOT NULL,                          -- 연결된 DID 식별자
    credential_hash TEXT NOT NULL,              -- 온체인/오프체인 증명 해시
    tx_hash TEXT,                               -- 온체인 앵커링/민팅 트랜잭션 해시 (선택)
    locked BOOLEAN DEFAULT TRUE NOT NULL,       -- ERC-5192 표준: 항상 TRUE (전송 불가)
    badge_tier TEXT DEFAULT 'VERIFIED_CITIZEN', -- VERIFIED_CITIZEN | VIP_SOULBOUND
    minted_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_sender ON processed_payments(sender_address);
CREATE INDEX IF NOT EXISTS idx_did_wallet ON did_identities(wallet_address);
CREATE INDEX IF NOT EXISTS idx_sbt_wallet ON sbt_tokens(wallet_address);
