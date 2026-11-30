import { NextResponse } from 'next/server';
import { getAuthenticatedAddress } from '@/lib/auth';
import {
  getUserProfile,
  getDIDByWallet,
  getSBTByWallet,
  getLedgerStats,
} from '@/lib/identityStore';
import { formatEthrDid } from '@/lib/did';

export async function GET() {
  const address = await getAuthenticatedAddress();
  if (!address) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  const wallet = address.toLowerCase();

  const [user, didRecord, sbtRecord] = await Promise.all([
    getUserProfile(wallet),
    getDIDByWallet(wallet),
    getSBTByWallet(wallet),
  ]);

  const stats = getLedgerStats();

  return NextResponse.json({
    authenticated: true,
    address,
    did: didRecord?.did || formatEthrDid(wallet),
    vipLevel: user.vipLevel,
    credits: user.credits,
    hasDID: Boolean(didRecord),
    didRecord,
    hasSBT: Boolean(sbtRecord),
    sbtRecord,
    stats,
  });
}
