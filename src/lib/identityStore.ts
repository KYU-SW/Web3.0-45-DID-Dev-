import fs from 'fs';
import path from 'path';
import { supabaseAdmin } from './supabaseAdmin';
import type { W3CDIDDocument, W3CVerifiableCredential, SBTRecord } from './did';
import type { Hex } from 'viem';

export interface StoredDIDRecord {
  did: string;
  walletAddress: string;
  didDocument: W3CDIDDocument;
  verifiableCredential: W3CVerifiableCredential;
  credentialHash: Hex;
  status: 'active' | 'revoked';
  issuedAt: string;
}

export interface StoredUserRecord {
  walletAddress: string;
  vipLevel: number;
  credits: number;
  updatedAt: string;
}

export interface StoredPaymentRecord {
  txHash: string;
  senderAddress: string;
  recipientAddress: string;
  amountWei: string;
  blockNumber: number;
  mode: 'onchain' | 'signed-test';
  createdAt: string;
}

interface PersistentLedgerSchema {
  tokenCounter: number;
  users: Record<string, StoredUserRecord>;
  dids: Record<string, StoredDIDRecord>;
  sbts: Record<string, SBTRecord>;
  payments: Record<string, StoredPaymentRecord>;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const LEDGER_FILE = path.join(DATA_DIR, 'web3-ledger.json');

function loadLedger(): PersistentLedgerSchema {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(LEDGER_FILE)) {
      const raw = fs.readFileSync(LEDGER_FILE, 'utf-8');
      return JSON.parse(raw) as PersistentLedgerSchema;
    }
  } catch (e) {
    console.error('로컬 원장 로드 경고:', e);
  }
  return {
    tokenCounter: 1001,
    users: {},
    dids: {},
    sbts: {},
    payments: {},
  };
}

function saveLedger(ledger: PersistentLedgerSchema) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(LEDGER_FILE, JSON.stringify(ledger, null, 2), 'utf-8');
  } catch (e) {
    console.error('로컬 원장 저장 경고:', e);
  }
}

/**
 * 유저 프로필 조회 (Supabase + 로컬 영구 원장 병합)
 */
export async function getUserProfile(walletAddress: string): Promise<StoredUserRecord> {
  const wallet = walletAddress.toLowerCase();
  const ledger = loadLedger();
  const localUser = ledger.users[wallet];

  try {
    const { data, error } = await supabaseAdmin
      .from('users')
      .select('vip_level, credits, updated_at')
      .eq('wallet_address', wallet)
      .maybeSingle();

    if (!error && data) {
      const merged: StoredUserRecord = {
        walletAddress: wallet,
        vipLevel: Math.max(data.vip_level ?? 1, localUser?.vipLevel ?? 1),
        credits: Math.max(data.credits ?? 0, localUser?.credits ?? 0),
        updatedAt: data.updated_at || new Date().toISOString(),
      };
      ledger.users[wallet] = merged;
      saveLedger(ledger);
      return merged;
    }
  } catch {
    // 로컬 원장 사용
  }

  return (
    localUser || {
      walletAddress: wallet,
      vipLevel: 1,
      credits: 0,
      updatedAt: new Date().toISOString(),
    }
  );
}

/**
 * 유저 VIP 등급 및 크레딧 증가 (Supabase + 로컬 영구 원장 동시 업데이트)
 */
export async function addCreditsAndUpgradeUser({
  walletAddress,
  addCredits,
  minVipLevel = 1,
}: {
  walletAddress: string;
  addCredits: number;
  minVipLevel?: number;
}): Promise<StoredUserRecord> {
  const wallet = walletAddress.toLowerCase();
  const current = await getUserProfile(wallet);

  const updated: StoredUserRecord = {
    walletAddress: wallet,
    vipLevel: Math.max(current.vipLevel, minVipLevel),
    credits: current.credits + addCredits,
    updatedAt: new Date().toISOString(),
  };

  const ledger = loadLedger();
  ledger.users[wallet] = updated;
  saveLedger(ledger);

  try {
    const { data: existing } = await supabaseAdmin
      .from('users')
      .select('wallet_address')
      .eq('wallet_address', wallet)
      .maybeSingle();

    if (!existing) {
      await supabaseAdmin.from('users').insert({
        wallet_address: wallet,
        vip_level: updated.vipLevel,
        credits: updated.credits,
        updated_at: updated.updatedAt,
      });
    } else {
      await supabaseAdmin
        .from('users')
        .update({
          vip_level: updated.vipLevel,
          credits: updated.credits,
          updated_at: updated.updatedAt,
        })
        .eq('wallet_address', wallet);
    }
  } catch {
    // 로컬 원장에 이미 영구 기록됨
  }

  return updated;
}

/**
 * 지갑 주소로 발급된 DID 및 VC 조회
 */
export async function getDIDByWallet(walletAddress: string): Promise<StoredDIDRecord | null> {
  const wallet = walletAddress.toLowerCase();

  try {
    const { data, error } = await supabaseAdmin
      .from('did_identities')
      .select('*')
      .eq('wallet_address', wallet)
      .maybeSingle();

    if (!error && data) {
      return {
        did: data.did,
        walletAddress: data.wallet_address,
        didDocument: data.did_document,
        verifiableCredential: data.verifiable_credential,
        credentialHash: data.credential_hash as Hex,
        status: data.status,
        issuedAt: data.issued_at,
      };
    }
  } catch {
    // 로컬 원장 폴백
  }

  const ledger = loadLedger();
  return ledger.dids[wallet] || null;
}

/**
 * DID 및 Verifiable Credential 저장 (Supabase + 로컬 영구 원장 동시 기록)
 */
export async function saveDIDRecord(record: StoredDIDRecord): Promise<{ syncedToSupabase: boolean }> {
  const wallet = record.walletAddress.toLowerCase();
  const ledger = loadLedger();
  ledger.dids[wallet] = record;
  saveLedger(ledger);

  try {
    const { error } = await supabaseAdmin.from('did_identities').upsert(
      {
        did: record.did,
        wallet_address: wallet,
        did_document: record.didDocument,
        verifiable_credential: record.verifiableCredential,
        credential_hash: record.credentialHash,
        status: record.status,
        issued_at: record.issuedAt,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'wallet_address' }
    );

    if (!error) {
      return { syncedToSupabase: true };
    }
  } catch {
    // 로컬 원장 유지
  }

  return { syncedToSupabase: false };
}

/**
 * 지갑 주소로 보유 중인 SBT(소울바운드 토큰) 조회
 */
export async function getSBTByWallet(walletAddress: string): Promise<SBTRecord | null> {
  const wallet = walletAddress.toLowerCase();

  try {
    const { data, error } = await supabaseAdmin
      .from('sbt_tokens')
      .select('*')
      .eq('wallet_address', wallet)
      .maybeSingle();

    if (!error && data) {
      return {
        tokenId: data.token_id,
        walletAddress: data.wallet_address,
        did: data.did,
        credentialHash: data.credential_hash as Hex,
        txHash: data.tx_hash,
        locked: true,
        badgeTier: data.badge_tier || 'VERIFIED_CITIZEN',
        name: 'Web3 2026 Verified Identity SBT',
        symbol: 'VID-SBT',
        standard: 'ERC-5192 (Soulbound)',
        mintedAt: data.minted_at,
      };
    }
  } catch {
    // 로컬 원장 폴백
  }

  const ledger = loadLedger();
  return ledger.sbts[wallet] || null;
}

/**
 * SBT(소울바운드 토큰) 발행 기록 영구 저장
 */
export async function mintSBTRecord({
  walletAddress,
  did,
  credentialHash,
  txHash = null,
  badgeTier = 'VERIFIED_CITIZEN',
}: {
  walletAddress: string;
  did: string;
  credentialHash: Hex;
  txHash?: string | null;
  badgeTier?: string;
}): Promise<{ sbt: SBTRecord; syncedToSupabase: boolean }> {
  const wallet = walletAddress.toLowerCase();
  const existing = await getSBTByWallet(wallet);
  if (existing) {
    return { sbt: existing, syncedToSupabase: true };
  }

  const ledger = loadLedger();
  const mintedAt = new Date().toISOString();
  let tokenId = ledger.tokenCounter++;
  let syncedToSupabase = false;

  try {
    const { data, error } = await supabaseAdmin
      .from('sbt_tokens')
      .insert({
        wallet_address: wallet,
        did,
        credential_hash: credentialHash,
        tx_hash: txHash,
        locked: true,
        badge_tier: badgeTier,
        minted_at: mintedAt,
      })
      .select('token_id')
      .single();

    if (!error && data) {
      tokenId = data.token_id;
      syncedToSupabase = true;
    }
  } catch {
    // 로컬 원장 유지
  }

  const sbt: SBTRecord = {
    tokenId,
    walletAddress: wallet,
    did,
    credentialHash,
    txHash,
    locked: true,
    badgeTier,
    name: 'Web3 2026 Verified Identity SBT',
    symbol: 'VID-SBT',
    standard: 'ERC-5192 (Soulbound)',
    mintedAt,
  };

  ledger.sbts[wallet] = sbt;
  saveLedger(ledger);
  return { sbt, syncedToSupabase };
}

/**
 * 결제 해시 중복 여부 확인 (Replay Attack 2중 방어: Supabase + 로컬 영구 원장)
 */
export async function isPaymentProcessed(txHash: string): Promise<boolean> {
  const normalized = txHash.toLowerCase();
  const ledger = loadLedger();
  if (ledger.payments[normalized]) {
    return true;
  }

  try {
    const { data } = await supabaseAdmin
      .from('processed_payments')
      .select('tx_hash')
      .eq('tx_hash', normalized)
      .maybeSingle();
    if (data) return true;
  } catch {
    // 로컬 원장 기준
  }

  return false;
}

/**
 * 처리된 결제 영수증 영구 기록
 */
export async function recordProcessedPayment(payment: StoredPaymentRecord): Promise<void> {
  const normalized = payment.txHash.toLowerCase();
  const ledger = loadLedger();
  ledger.payments[normalized] = {
    ...payment,
    txHash: normalized,
  };
  saveLedger(ledger);

  try {
    await supabaseAdmin.from('processed_payments').insert({
      tx_hash: normalized,
      sender_address: payment.senderAddress.toLowerCase(),
      recipient_address: payment.recipientAddress.toLowerCase(),
      amount_wei: payment.amountWei,
      block_number: payment.blockNumber,
    });
  } catch {
    // 로컬 원장에 이미 영구 기록됨
  }
}

/**
 * 전체 발급된 DID/SBT/결제 통계 및 최근 목록 조회
 */
export function getLedgerStats() {
  const ledger = loadLedger();
  return {
    totalDIDs: Object.keys(ledger.dids).length,
    totalSBTs: Object.keys(ledger.sbts).length,
    totalPayments: Object.keys(ledger.payments).length,
    recentPayments: Object.values(ledger.payments).slice(-5).reverse(),
  };
}
