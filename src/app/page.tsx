'use client';

import { useState, useEffect, useCallback } from 'react';
import { ConnectButton } from '@rainbow-me/rainbowkit';
import { useAccount, useSignMessage, useSendTransaction } from 'wagmi';
import { parseEther } from 'viem';
import { createSiweMessage } from '@/lib/siwe';

export default function Home() {
  const { address, isConnected, chain } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const { sendTransactionAsync } = useSendTransaction();

  const [authAddress, setAuthAddress] = useState<string | null>(null);
  const [userProfile, setUserProfile] = useState<{
    vipLevel: number;
    credits: number;
    did: string;
    hasDID: boolean;
    didRecord: any;
    hasSBT: boolean;
    sbtRecord: any;
  } | null>(null);

  const [selectedLicenses, setSelectedLicenses] = useState<string[]>([
    'FORKLIFT',
    'CRANE',
    'HAZMAT',
  ]);

  const [authLoading, setAuthLoading] = useState(false);
  const [didLoading, setDidLoading] = useState(false);
  const [sbtLoading, setSbtLoading] = useState(false);
  const [showDidJson, setShowDidJson] = useState(false);
  const [transferTestResult, setTransferTestResult] = useState<string | null>(null);

  const [equipmentResult, setEquipmentResult] = useState<any>(null);
  const [equipmentLoading, setEquipmentLoading] = useState(false);

  const [txHashInput, setTxHashInput] = useState('');
  const [lastSignedVoucher, setLastSignedVoucher] = useState<{
    voucherMessage: string;
    voucherSignature: string;
  } | null>(null);
  const [verifyResult, setVerifyResult] = useState<any>(null);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [payLoading, setPayLoading] = useState(false);
  const [voucherLoading, setVoucherLoading] = useState(false);

  // 1. 현재 세션 인증 상태 + DID + SBT + 영구 원장 프로필 통합 조회
  const checkAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me');
      if (res.ok) {
        const data = await res.json();
        setAuthAddress(data.address);
        setUserProfile({
          vipLevel: data.vipLevel,
          credits: data.credits,
          did: data.did,
          hasDID: data.hasDID,
          didRecord: data.didRecord,
          hasSBT: data.hasSBT,
          sbtRecord: data.sbtRecord,
        });
      } else {
        setAuthAddress(null);
        setUserProfile(null);
      }
    } catch {
      setAuthAddress(null);
      setUserProfile(null);
    }
  }, []);

  useEffect(() => {
    if (isConnected) {
      checkAuthStatus();
    } else {
      setAuthAddress(null);
      setUserProfile(null);
    }
  }, [isConnected, address, checkAuthStatus]);

  const isAddressMismatch =
    Boolean(authAddress) &&
    Boolean(address) &&
    authAddress!.toLowerCase() !== address!.toLowerCase();

  const toggleLicense = (code: string) => {
    setSelectedLicenses((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  // 2. SIWE 지갑 소유권 서명 인증 (EIP-4361)
  const handleSignInWithEthereum = async () => {
    if (!address) return;
    setAuthLoading(true);
    try {
      const nonceRes = await fetch('/api/auth/nonce');
      const { nonce } = await nonceRes.json();

      const message = createSiweMessage({
        domain: window.location.host,
        address,
        statement:
          '공장근로자 특수장비 자격증 DID 증명 및 SBT 기기 접근 제어 시스템 로그인을 위해 서명합니다.',
        uri: window.location.origin,
        chainId: chain?.id || 11155111,
        nonce,
        issuedAt: new Date().toISOString(),
      });

      const signature = await signMessageAsync({ message });

      const verifyRes = await fetch('/api/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, signature, address }),
      });

      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) throw new Error(verifyData.error || '서명 검증 실패');

      await checkAuthStatus();
    } catch (err: any) {
      alert(`인증 실패: ${err.message}`);
    } finally {
      setAuthLoading(false);
    }
  };

  // 3. 로그아웃
  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setAuthAddress(null);
    setUserProfile(null);
    setTransferTestResult(null);
    setEquipmentResult(null);
  };

  // 4. 국가공인 자격증 및 사내 안전교육 이수 W3C DID & VC 발급 요청
  const handleIssueDID = async () => {
    if (!address) return;
    if (selectedLicenses.length === 0) {
      alert('최소 1개 이상의 국가공인 특수장비 자격증을 선택해주세요.');
      return;
    }
    setDidLoading(true);
    try {
      const didUri = `did:ethr:sepolia:${address.toLowerCase()}`;
      const claimMessage = `[공장근로자 국가공인 자격증 & 안전교육 이수 DID 증명 발급]\n\n근로자 지갑: ${address}\n근로자 DID: ${didUri}\n보유 면허: ${selectedLicenses.join(', ')}\n사내 안전교육: 24시간 이수 완료\n발급 시각: ${new Date().toISOString()}`;

      const claimSignature = await signMessageAsync({ message: claimMessage });

      const res = await fetch('/api/did', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          claimMessage,
          claimSignature,
          licensedEquipments: selectedLicenses,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'DID 발급 실패');

      await checkAuthStatus();
    } catch (err: any) {
      alert(`DID 발급 오류: ${err.message}`);
    } finally {
      setDidLoading(false);
    }
  };

  // 5. DID 기반 디지털 배지(ERC-5192 SBT) 발행 요청
  const handleMintSBT = async () => {
    if (!address || !userProfile?.didRecord) return;
    setSbtLoading(true);
    setTransferTestResult(null);
    try {
      const { did, credentialHash } = userProfile.didRecord;
      const mintMessage = `[DID 기반 특수장비 면허 디지털 배지(ERC-5192 SBT) 영구 발급]\n\n작업자 지갑: ${address}\n연결 DID: ${did}\n자격증 VC 해시: ${credentialHash}\n양도/대여 가능 여부: false (ERC-5192 영구 Lock)\n\n본 디지털 배지(SBT)는 타인에게 대여하거나 양도할 수 없으며, 특수장비 시동 권한과 직접 연동됩니다.`;

      const mintSignature = await signMessageAsync({ message: mintMessage });

      const res = await fetch('/api/sbt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mintMessage, mintSignature }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'SBT 발행 실패');

      await checkAuthStatus();
    } catch (err: any) {
      alert(`SBT 발행 오류: ${err.message}`);
    } finally {
      setSbtLoading(false);
    }
  };

  // 6-A. SBT 면허 대여/양도 차단(Soulbound Lock) 테스트
  const handleTestTransferLock = async () => {
    if (!userProfile?.sbtRecord) return;
    const res = await fetch('/api/sbt', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tokenId: userProfile.sbtRecord.tokenId,
        toAddress: '0x000000000000000000000000000000000000dEaD',
      }),
    });
    const data = await res.json();
    setTransferTestResult(data.message);
  };

  // 6-B. 메타마스크 지갑에 실제 SBT 토큰(1 VIDSBT) + 100 ETH 자동 등록
  const handleAddSbtToMetaMask = async () => {
    try {
      const eth = (window as any).ethereum;
      if (!eth) {
        alert('메타마스크가 감지되지 않습니다.');
        return;
      }

      await eth.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: '0x7a69',
            chainName: 'Web3 2026 Ethereum (SBT)',
            nativeCurrency: {
              name: 'Ethereum',
              symbol: 'ETH',
              decimals: 18,
            },
            rpcUrls: ['http://localhost:3000/api/rpc'],
          },
        ],
      });

      await eth.request({
        method: 'wallet_watchAsset',
        params: {
          type: 'ERC20',
          options: {
            address: '0x5192000000000000000000000000000000005192',
            symbol: 'VIDSBT',
            decimals: 18,
          },
        },
      });
    } catch (err: any) {
      alert(`메타마스크 토큰 등록 안내: ${err.message}`);
    }
  };

  // 7. 특수 장비(지게차/크레인/위험물 설비) 기기 접근 권한 연동 요청
  const handleRequestEquipmentAccess = async (
    equipmentType: 'FORKLIFT' | 'CRANE' | 'HAZMAT'
  ) => {
    setEquipmentLoading(true);
    setEquipmentResult(null);
    try {
      const res = await fetch('/api/worker-safety', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          equipmentType,
          equipmentId: `${equipmentType}-2026-01`,
        }),
      });
      const data = await res.json();
      setEquipmentResult({ status: res.status, data });
    } catch (err: any) {
      setEquipmentResult({ status: 500, data: { error: err.message } });
    } finally {
      setEquipmentLoading(false);
    }
  };

  // 8-A. 가스비 0원 서명 결제 영수증 생성 & 즉시 검증
  const handleZeroGasSignedPayment = async () => {
    if (!address) return;
    setVoucherLoading(true);
    setVerifyResult(null);
    try {
      const voucherMessage = `[특수장비 안전교육 및 자격 갱신 수수료 결제]\n\n작업자(From): ${address}\n수취 기관(To): 0x3888745F3cb3c676124B7dc977291CA433052a16\n결제 금액: 0.001 ETH (숙련도 등급 승급 + 100 크레딧)\n결제 시각: ${new Date().toISOString()}`;

      const voucherSignature = await signMessageAsync({ message: voucherMessage });
      setLastSignedVoucher({ voucherMessage, voucherSignature });

      const res = await fetch('/api/verify-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voucherMessage, voucherSignature }),
      });
      const data = await res.json();
      setVerifyResult({ status: res.status, data });

      if (data?.data?.txHash) {
        setTxHashInput(data.data.txHash);
      }
      if (res.ok) {
        await checkAuthStatus();
      }
    } catch (err: any) {
      alert(`서명 결제 취소/오류: ${err.message}`);
    } finally {
      setVoucherLoading(false);
    }
  };

  // 8-B. 이중 결제(Replay Attack) 방어 테스트
  const handleReplayAttackTest = async () => {
    if (!lastSignedVoucher && !txHashInput.trim()) {
      alert('먼저 결제를 1회 진행한 후 재사용 차단 테스트를 눌러보세요!');
      return;
    }
    setVerifyLoading(true);
    try {
      const payload = lastSignedVoucher
        ? lastSignedVoucher
        : { txHash: txHashInput.trim() };

      const res = await fetch('/api/verify-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      setVerifyResult({ status: res.status, data });
    } finally {
      setVerifyLoading(false);
    }
  };

  // 8-C. Sepolia 온체인 결제 전송
  const handleSendTestPayment = async () => {
    setPayLoading(true);
    try {
      const txHash = await sendTransactionAsync({
        to: '0x3888745F3cb3c676124B7dc977291CA433052a16',
        value: parseEther('0.001'),
      });
      setTxHashInput(txHash);
      alert(`트랜잭션이 전송되었습니다!\n해시: ${txHash}`);
    } catch (err: any) {
      alert(`온체인 전송 안내: ${err.message}`);
    } finally {
      setPayLoading(false);
    }
  };

  const handleVerifyPayment = async () => {
    if (!txHashInput.trim()) {
      alert('트랜잭션 해시를 입력해주세요.');
      return;
    }
    setVerifyLoading(true);
    setVerifyResult(null);
    try {
      const res = await fetch('/api/verify-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ txHash: txHashInput.trim() }),
      });
      const data = await res.json();
      setVerifyResult({ status: res.status, data });

      if (res.ok) {
        await checkAuthStatus();
      }
    } catch (err: any) {
      setVerifyResult({ status: 500, data: { error: err.message } });
    } finally {
      setVerifyLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-6 md:p-10 bg-gray-950 text-white font-sans">
      <div className="max-w-3xl w-full bg-gray-900 border border-gray-800 rounded-2xl p-6 md:p-8 shadow-2xl space-y-8">
        {/* 헤더: 프로젝트 주제 명시 */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-950/80 border border-indigo-700/60 text-indigo-300 text-xs font-semibold mb-1">
            <span>🚜 특수장비 면허 DID</span>
            <span>•</span>
            <span>🔒 디지털 배지(ERC-5192 SBT)</span>
            <span>•</span>
            <span>🔑 기기 시동 권한 연동</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight bg-gradient-to-r from-amber-300 via-indigo-300 to-emerald-300 bg-clip-text text-transparent">
            공장근로자 자격증 및 특수 장비 조작 이력 DID · SBT 증명
          </h1>
          <p className="text-xs md:text-sm text-gray-400 max-w-2xl mx-auto">
            국가 공인 자격증(지게차·크레인·위험물) 및 사내 안전 교육 이수를 DID 기반{' '}
            <strong className="text-purple-300">디지털 배지(SBT)</strong>로 발급하여 무자격자의 기기 조작을 원천 차단합니다.
          </p>
        </div>

        {/* 1. 지갑 연결 버튼 */}
        <div className="flex justify-center">
          <ConnectButton />
        </div>

        {isConnected && (
          <div className="space-y-6 pt-4 border-t border-gray-800">
            {/* STEP 0: 작업자 지갑 본인 서명 인증 (SIWE) */}
            <div className="bg-gray-800/60 p-5 rounded-xl border border-gray-700/60 space-y-3">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-gray-400 font-semibold uppercase">
                    STEP 0. 근로자 지갑 소유권 본인 인증 (EIP-4361 SIWE)
                  </p>
                  {authAddress && !isAddressMismatch ? (
                    <p className="text-sm text-green-400 font-medium mt-1">
                      ✅ 작업자 본인 서명 완료: <span className="font-mono text-xs">{authAddress}</span>
                    </p>
                  ) : isAddressMismatch ? (
                    <p className="text-sm text-amber-400 font-medium mt-1">
                      ⚠️ 지갑이 변경되었습니다 ({address?.slice(0, 8)}...). 현재 지갑으로 다시 서명해주세요!
                    </p>
                  ) : (
                    <p className="text-sm text-yellow-400 font-medium mt-1">
                      ⚠️ 대리 출석 및 면허 도용 방지를 위해 먼저 지갑 서명 인증을 진행해주세요
                    </p>
                  )}
                </div>

                <div className="flex gap-2">
                  {authAddress && !isAddressMismatch ? (
                    <button
                      onClick={handleLogout}
                      className="px-4 py-2 text-xs bg-gray-700 hover:bg-gray-600 rounded-lg transition"
                    >
                      로그아웃
                    </button>
                  ) : (
                    <button
                      onClick={handleSignInWithEthereum}
                      disabled={authLoading}
                      className="px-4 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg transition"
                    >
                      {authLoading ? '서명 대기 중...' : '작업자 본인 서명 인증 (SIWE)'}
                    </button>
                  )}
                </div>
              </div>

              {authAddress && !isAddressMismatch && userProfile && (
                <div className="pt-3 border-t border-gray-700/50 grid grid-cols-2 md:grid-cols-4 gap-2 text-xs font-mono bg-gray-900/50 p-3 rounded-lg">
                  <div className="flex flex-col">
                    <span className="text-gray-500 text-[10px]">작업자 숙련 등급</span>
                    <span className="text-amber-400 font-bold">👷 LEVEL {userProfile.vipLevel}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-gray-500 text-[10px]">안전 마일리지</span>
                    <span className="text-blue-400 font-bold">💎 {userProfile.credits} P</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-gray-500 text-[10px]">국가자격증 DID</span>
                    <span className={userProfile.hasDID ? 'text-emerald-400 font-bold' : 'text-gray-400'}>
                      {userProfile.hasDID ? '🆔 검증 완료' : '미발급'}
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-gray-500 text-[10px]">디지털 배지(SBT)</span>
                    <span className={userProfile.hasSBT ? 'text-purple-400 font-bold' : 'text-gray-400'}>
                      {userProfile.hasSBT ? `🔒 #${userProfile.sbtRecord?.tokenId} 귀속됨` : '미발행'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* STEP 1: 국가 공인 자격증 및 사내 안전교육 이수 DID 증명서(VC) 발급 */}
            {authAddress && !isAddressMismatch && (
              <div className="bg-gray-800/40 p-5 rounded-xl border border-indigo-900/60 space-y-4">
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-bold text-indigo-400 uppercase tracking-wider">
                      STEP 1. 국가 공인 자격증 & 사내 안전교육 W3C DID 증명
                    </span>
                    <h3 className="text-lg font-bold text-white">
                      특수 장비 면허 및 안전교육 이수 증명서 (DID & VC)
                    </h3>
                    <p className="text-xs text-gray-400 font-mono mt-0.5 break-all">
                      근로자 고유 DID: <span className="text-indigo-300">{userProfile?.did}</span>
                    </p>
                  </div>

                  <button
                    onClick={handleIssueDID}
                    disabled={didLoading}
                    className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg transition shrink-0"
                  >
                    {didLoading
                      ? '메타마스크 서명 중...'
                      : userProfile?.hasDID
                      ? '🔄 자격증 DID 증명서 재발급/갱신'
                      : '🆔 1단계: 자격증 & 안전교육 DID 발급받기'}
                  </button>
                </div>

                {/* 보유 자격증 선택 체크박스 */}
                <div className="bg-gray-900/60 p-3 rounded-lg border border-gray-800 space-y-2">
                  <p className="text-xs text-gray-300 font-semibold">
                    📋 증명할 국가공인 특수장비 면허 선택 (선택하지 않은 장비는 3단계에서 시동이 차단됩니다):
                  </p>
                  <div className="flex flex-wrap gap-3 text-xs">
                    {[
                      { code: 'FORKLIFT', label: '🚜 지게차운전기능사' },
                      { code: 'CRANE', label: '🏗️ 타워크레인운전기능사' },
                      { code: 'HAZMAT', label: '☣️ 위험물기능사(특수취급)' },
                    ].map((item) => (
                      <label
                        key={item.code}
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border cursor-pointer transition ${
                          selectedLicenses.includes(item.code)
                            ? 'bg-indigo-950/80 border-indigo-500 text-white font-semibold'
                            : 'bg-gray-900 border-gray-700 text-gray-400'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selectedLicenses.includes(item.code)}
                          onChange={() => toggleLicense(item.code)}
                          className="accent-indigo-500"
                        />
                        {item.label}
                      </label>
                    ))}
                  </div>
                </div>

                {userProfile?.hasDID && userProfile.didRecord && (
                  <div className="bg-gray-900/80 border border-indigo-800/50 rounded-lg p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-emerald-400 font-semibold">
                        ✅ 국가공인 자격증 및 사내 안전교육(24시간) DID 증명 완료
                      </span>
                      <button
                        onClick={() => setShowDidJson(!showDidJson)}
                        className="text-indigo-400 hover:underline text-[11px]"
                      >
                        {showDidJson ? '증명서 JSON 접기 ▲' : 'W3C DID / VC 원본 JSON 보기 ▼'}
                      </button>
                    </div>
                    <p className="font-mono text-gray-300">
                      <span className="text-gray-500">인증 자격종목:</span>{' '}
                      {(userProfile.didRecord.verifiableCredential?.credentialSubject as any)
                        ?.nationalLicenseName || '지게차운전기능사, 타워크레인운전기능사, 위험물기능사'}
                    </p>
                    <p className="font-mono text-gray-300 break-all">
                      <span className="text-gray-500">VC 위변조 방지 해시(Keccak256):</span>{' '}
                      {userProfile.didRecord.credentialHash}
                    </p>

                    {showDidJson && (
                      <pre className="mt-2 p-3 bg-black/70 rounded border border-gray-800 text-[11px] text-indigo-200 overflow-x-auto max-h-60">
                        {JSON.stringify(
                          {
                            didDocument: userProfile.didRecord.didDocument,
                            verifiableCredential: userProfile.didRecord.verifiableCredential,
                          },
                          null,
                          2
                        )}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* STEP 2: DID 기반 디지털 배지(ERC-5192 SBT) 발급 */}
            {authAddress && !isAddressMismatch && (
              <div className="bg-gray-800/40 p-5 rounded-xl border border-purple-900/60 space-y-4">
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-bold text-purple-400 uppercase tracking-wider">
                      STEP 2. DID 기반 디지털 배지 (ERC-5192 Soulbound Token)
                    </span>
                    <h3 className="text-lg font-bold text-white">
                      양도·대여 불가능 특수장비 안전 면허 디지털 배지 (SBT)
                    </h3>
                    <p className="text-xs text-gray-400 mt-0.5">
                      면허 허위 기재 및 타인 대여 사고를 막기 위해 근로자 지갑에 영구 귀속(locked=true)되는 디지털 배지입니다.
                    </p>
                  </div>

                  {!userProfile?.hasSBT && (
                    <button
                      onClick={handleMintSBT}
                      disabled={sbtLoading || !userProfile?.hasDID}
                      className="px-4 py-2 text-xs font-bold bg-purple-600 hover:bg-purple-500 disabled:opacity-40 rounded-lg transition shrink-0"
                    >
                      {sbtLoading
                        ? 'SBT 발급 서명 중...'
                        : !userProfile?.hasDID
                        ? '🔒 먼저 1단계 DID를 발급하세요'
                        : '🛡️ 2단계: 디지털 배지(SBT) 발급받기 (+50P)'}
                    </button>
                  )}
                </div>

                {userProfile?.hasSBT && userProfile.sbtRecord && (
                  <div className="bg-gradient-to-br from-purple-950/70 via-gray-900 to-indigo-950/70 border border-purple-500/50 rounded-xl p-5 space-y-4 shadow-lg">
                    <div className="flex flex-col sm:flex-row items-center gap-5">
                      {/* 황금 방패 SBT 디지털 배지 아이콘 */}
                      <div className="w-28 h-28 shrink-0 rounded-2xl bg-gradient-to-br from-indigo-950 via-purple-900 to-slate-900 p-1 border-2 border-amber-400/80 shadow-xl flex flex-col items-center justify-center relative">
                        <svg viewBox="0 0 100 100" className="w-16 h-16">
                          <defs>
                            <linearGradient id="shieldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="#f59e0b" />
                              <stop offset="50%" stopColor="#fde047" />
                              <stop offset="100%" stopColor="#d97706" />
                            </linearGradient>
                          </defs>
                          <path
                            d="M50 10 L85 25 L85 55 C85 77 50 92 50 92 C50 92 15 77 15 55 L15 25 Z"
                            fill="url(#shieldGrad)"
                          />
                          <text
                            x="50"
                            y="57"
                            fontFamily="monospace"
                            fontSize="20"
                            fontWeight="bold"
                            fill="#1e1b4b"
                            textAnchor="middle"
                          >
                            SBT
                          </text>
                        </svg>
                        <span className="text-[10px] font-mono font-bold text-amber-300">
                          #{userProfile.sbtRecord.tokenId}
                        </span>
                      </div>

                      <div className="flex-1 w-full flex flex-col sm:flex-row items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-900/80 border border-purple-500/50 text-purple-200 text-[10px] font-bold">
                            🔒 ERC-5192 LOCKED (면허 대여 및 양도 영구 차단)
                          </div>
                          <h4 className="text-base font-extrabold text-white">
                            특수장비 안전 면허 디지털 배지 #{userProfile.sbtRecord.tokenId}
                          </h4>
                          <p className="text-xs text-amber-300 font-mono font-semibold">
                            🏅 승인 자격:{' '}
                            {(userProfile.didRecord?.verifiableCredential?.credentialSubject as any)
                              ?.nationalLicenseName || '지게차·크레인·위험물 취급 면허'}
                          </p>
                        </div>
                        <div className="text-left sm:text-right font-mono text-xs text-gray-400">
                          <div>Symbol: {userProfile.sbtRecord.symbol}</div>
                          <div className="text-emerald-400 font-bold">locked(): true</div>
                          <a
                            href={`/api/sbt/metadata/${userProfile.sbtRecord.tokenId}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-block mt-1 text-[11px] text-indigo-300 hover:underline"
                          >
                            배지 메타데이터(URI) 열기 ↗
                          </a>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 text-xs font-mono bg-black/40 p-3 rounded-lg border border-purple-900/40 break-all">
                      <div>
                        <span className="text-gray-500">귀속 근로자 지갑:</span>{' '}
                        <span className="text-gray-200">{userProfile.sbtRecord.walletAddress}</span>
                      </div>
                      <div>
                        <span className="text-gray-500">근로자 DID:</span>{' '}
                        <span className="text-indigo-300">{userProfile.sbtRecord.did}</span>
                      </div>
                      <div>
                        <span className="text-gray-500">자격증 VC 해시:</span>{' '}
                        <span className="text-purple-300">{userProfile.sbtRecord.credentialHash}</span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-gray-400">
                        발급 일시: {new Date(userProfile.sbtRecord.mintedAt).toLocaleString()}
                      </span>
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={handleAddSbtToMetaMask}
                          className="px-3 py-1.5 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-gray-950 rounded-lg transition shadow-md"
                        >
                          🦊 메타마스크 지갑에 SBT 배지 토큰(1 VIDSBT) 넣기
                        </button>
                        <button
                          onClick={handleTestTransferLock}
                          className="px-3 py-1.5 text-xs font-semibold bg-rose-900/70 hover:bg-rose-800 border border-rose-600/50 text-rose-200 rounded-lg transition"
                        >
                          🚫 타인에게 면허 대여(양도) 시도 테스트
                        </button>
                      </div>
                    </div>

                    {transferTestResult && (
                      <div className="p-3 bg-rose-950/60 border border-rose-700 rounded-lg text-xs text-rose-200 font-mono">
                        {transferTestResult}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* STEP 3: 특수 장비(지게차 / 크레인 / 위험물 설비) 기기 접근 권한 직접 연동 */}
            {authAddress && !isAddressMismatch && (
              <div className="bg-gray-800/40 p-5 rounded-xl border border-amber-900/60 space-y-4">
                <div>
                  <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">
                    STEP 3. DID + SBT 연동 특수 장비 기기 접근 권한 제어 (시동 인터록)
                  </span>
                  <h3 className="text-lg font-bold text-white">
                    현장 특수 장비(지게차 · 크레인 · 위험물) 시동 권한 검증 및 조작 이력 기록
                  </h3>
                  <p className="text-xs text-gray-400 mt-0.5">
                    작업자의 DID 자격증 및 SBT 디지털 배지를 실시간 검증하여, 무자격자의 기기 조작을 차단하고 승인된 조작 이력을 블록체인 원장에 기록합니다.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    onClick={() => handleRequestEquipmentAccess('FORKLIFT')}
                    disabled={equipmentLoading}
                    className="p-3 rounded-xl bg-amber-950/50 hover:bg-amber-900/60 border border-amber-600/50 text-left transition space-y-1"
                  >
                    <div className="text-base font-bold text-amber-300">🚜 3톤 전동 지게차</div>
                    <div className="text-[11px] text-gray-400">필요 면허: 지게차운전기능사</div>
                    <div className="text-xs font-semibold text-white pt-1">🔑 시동 및 접근 권한 요청 →</div>
                  </button>

                  <button
                    onClick={() => handleRequestEquipmentAccess('CRANE')}
                    disabled={equipmentLoading}
                    className="p-3 rounded-xl bg-blue-950/50 hover:bg-blue-900/60 border border-blue-600/50 text-left transition space-y-1"
                  >
                    <div className="text-base font-bold text-blue-300">🏗️ 20톤 타워크레인</div>
                    <div className="text-[11px] text-gray-400">필요 면허: 타워크레인운전기능사</div>
                    <div className="text-xs font-semibold text-white pt-1">🔑 시동 및 접근 권한 요청 →</div>
                  </button>

                  <button
                    onClick={() => handleRequestEquipmentAccess('HAZMAT')}
                    disabled={equipmentLoading}
                    className="p-3 rounded-xl bg-rose-950/50 hover:bg-rose-900/60 border border-rose-600/50 text-left transition space-y-1"
                  >
                    <div className="text-base font-bold text-rose-300">☣️ 위험물 반응기 제어반</div>
                    <div className="text-[11px] text-gray-400">필요 면허: 위험물기능사</div>
                    <div className="text-xs font-semibold text-white pt-1">🔑 시동 및 접근 권한 요청 →</div>
                  </button>
                </div>

                {equipmentResult && (
                  <div
                    className={`p-4 rounded-xl border text-xs font-mono break-all ${
                      equipmentResult.status === 200
                        ? 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
                        : 'bg-rose-950/40 border-rose-800 text-rose-300'
                    }`}
                  >
                    <p className="font-bold text-sm mb-1">
                      기기 인터록 상태:{' '}
                      {equipmentResult.data?.interlockStatus ||
                        (equipmentResult.status === 200 ? '시동 승인' : '시동 차단')}
                    </p>
                    <pre className="whitespace-pre-wrap">
                      {JSON.stringify(equipmentResult.data, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            )}

            {/* STEP 4: 온체인 수수료 결제 검증 & 이중 결제 차단 */}
            <div className="bg-gray-800/40 p-5 rounded-xl border border-emerald-900/60 space-y-4">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider">
                    STEP 4. On-Chain Fee Verification & Replay Defense
                  </span>
                  <h3 className="text-lg font-bold text-gray-200">
                    안전교육·면허 갱신 온체인 결제 검증 (+100P)
                  </h3>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={handleZeroGasSignedPayment}
                    disabled={voucherLoading}
                    className="px-3 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 rounded-lg transition"
                  >
                    {voucherLoading ? '서명 중...' : '⚡ 0 ETH 서명 결제 & 즉시 검증 (+100P)'}
                  </button>
                  <button
                    onClick={handleReplayAttackTest}
                    disabled={verifyLoading}
                    className="px-3 py-1.5 text-xs font-semibold bg-rose-800 hover:bg-rose-700 disabled:opacity-50 rounded-lg transition"
                  >
                    🛡️ 영수증 재사용(Replay) 차단 테스트
                  </button>
                  <button
                    onClick={handleSendTestPayment}
                    disabled={payLoading}
                    className="px-3 py-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-600 disabled:opacity-50 rounded-lg transition"
                  >
                    {payLoading ? '전송 중...' : 'Sepolia 실전송 (0.001 ETH)'}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs text-gray-400">트랜잭션 해시 (txHash)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={txHashInput}
                    onChange={(e) => setTxHashInput(e.target.value)}
                    placeholder="0x... 트랜잭션 해시를 입력하거나 위 [⚡ 0 ETH 서명 결제] 버튼을 클릭하세요"
                    className="flex-1 bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm font-mono text-white placeholder-gray-500 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    onClick={handleVerifyPayment}
                    disabled={verifyLoading}
                    className="px-4 py-2 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-xs font-bold rounded-lg transition"
                  >
                    {verifyLoading ? '검증 중...' : '해시 조회'}
                  </button>
                </div>
              </div>

              {verifyResult && (
                <div
                  className={`p-4 rounded-xl border text-xs font-mono break-all ${
                    verifyResult.status === 200
                      ? 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
                      : verifyResult.status === 202
                      ? 'bg-amber-950/40 border-amber-800 text-amber-300'
                      : 'bg-rose-950/40 border-rose-800 text-rose-300'
                  }`}
                >
                  <p className="font-bold mb-1">
                    응답 상태 코드: {verifyResult.status}{' '}
                    {verifyResult.status === 200
                      ? '(결제 승인 & 영구 원장 저장 성공!)'
                      : verifyResult.status === 409
                      ? '(🚨 Replay Attack 이중 결제 완벽 차단됨!)'
                      : '(검증 차단)'}
                  </p>
                  <pre className="whitespace-pre-wrap">
                    {JSON.stringify(verifyResult.data, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
