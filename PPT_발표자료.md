# 📊 [PPT 제작 및 발표 자료] 공장근로자 자격증 및 특수 장비 조작 이력 DID · SBT 증명 시스템

## 슬라이드 1. 표지 (Title)
* **메인 타이틀:** 블록체인(DID · SBT) 기반 공장근로자 자격증 및 특수 장비 조작 이력 증명 시스템
* **서브 타이틀:** 국가 공인 자격증 및 안전 교육 이수의 디지털 배지(ERC-5192 SBT)화를 통한 무자격 기기 조작 원천 차단
* **핵심 키워드:** `#Web3.0` `#W3C-DID` `#ERC-5192-SBT` `#EIP-4361-SIWE` `#스마트팩토리안전` `#Supabase`

---

## 슬라이드 2. 추진 배경 및 문제 정의 (Problem)
* **현장 문제점: 특수 장비(지게차·크레인·위험물) 무자격 조작 사고 빈발**
  1. **자격증 허위 기재 및 위변조:** 종이 자격증이나 단순 이미지 사본 제출로 인한 진위 확인의 한계
  2. **면허 대여 및 대리 작업:** 유자격자의 출입 카드나 계정을 무자격 동료에게 빌려주어 기기를 조작하는 관행
  3. **안전 교육 미이수 및 조작 이력 부재:** 사내 필수 안전 교육을 받지 않거나, 사고 발생 시 실제 기기를 조작한 작업자 추적이 어려움

---

## 슬라이드 3. 핵심 해결 방안 (Solution)
* **Web3.0 블록체인(DID · SBT) 기반 3단계 물리적 시동 제어 프로세스**
  * **1단계 (자격 증명 발급 - DID & ERC-5192 SBT):** 작업자가 국가공인 자격(지게차·크레인·위험물) 및 사내 안전 교육(24시간)을 이수하면, 기관/기업이 작업자의 **DID 지갑으로 양도 불가능한 SBT(`VID-SBT`, `locked=true`)**를 발급 및 영구 귀속
  * **2단계 (시동 요청 및 온체인 실시간 검증 - Kiosk/Tablet/NFC):** 작업자가 장비 부착 단말기(키오스크·태블릿·NFC 인식기)에 자신의 DID 지갑을 전자서명(SIWE)으로 인증하면, 시스템이 블록체인 상에서 해당 장비 가동 권한(SBT 및 면허 종목 해시) 보유 여부를 실시간 검증
  * **3단계 (물리적 시동 제어 - Smart Contract → PLC 컨트롤러):** 검증이 성공하면 스마트 컨트랙트/검증 노드가 **장비의 컨트롤러(PLC 등)에 `UNLOCKED` 신호를 보내 전원을 켜거나 시동 모터를 활성화**하고 조작 이력 해시(`operationHistoryHash`)를 기록

---

## 슬라이드 4. 전체 시스템 아키텍처 및 기술 스택 (Architecture)
| 구분 | 적용 기술 스택 | 핵심 역할 |
| :--- | :--- | :--- |
| **Frontend / Wallet** | Next.js 16 (App Router), TypeScript, Tailwind v4, Wagmi v2, RainbowKit | 메타마스크 연동, SSR 쿠키 상태 동기화, 자격증/장비 관제 UI |
| **Smart Contract** | Solidity (`^0.8.20`), Viem, EIP-5192 Standard | 양도 불가능 소울바운드 토큰(`contracts/SoulboundIdentitySBT.sol`) |
| **Identity & Auth** | EIP-4361 (SIWE), W3C DID Core (`did:ethr`), EIP-712 / Keccak256 VC | 지갑 소유권 서명 검증 및 국가기술자격증 VC 발급 (`src/lib/did.ts`) |
| **Backend & DB** | Next.js API Routes, Supabase PostgreSQL, Local JSON Ledger | 영구 원장 기록, 기기 접근 제어, 이중 결제 차단 (`src/lib/identityStore.ts`) |

---

## 슬라이드 5. 핵심 기술 ① — W3C DID & Verifiable Credential(VC) 자격 증명
* **표준 식별자 생성 (`EIP-1056` 기반 `did:ethr`)**
  * 형식: `did:ethr:sepolia:0x3888745f3cb3c676124b7dc977291ca433052a16`
* **국가 공인 자격증 및 안전교육 VC(검증 가능한 증명서) 구조**
  * **보유 자격 종목:** `지게차운전기능사(FORKLIFT)`, `타워크레인운전기능사(CRANE)`, `위험물기능사(HAZMAT)`
  * **자격증 번호:** `HRDK-2026-388874`
  * **사내 안전교육:** `24시간 필수 안전교육 이수 완료 (verified: true)`
  * **무결성 보장:** 증명서 전체 본문을 `Keccak256`으로 해싱(`credentialHash`)하여 1글자라도 변조 시 검증 즉시 실패

---

## 슬라이드 6. 핵심 기술 ② — 왜 일반 NFT가 아닌 'SBT(ERC-5192)'인가?
* **일반 NFT (ERC-721)의 한계점**
  * 지갑 간 자유로운 전송(`transferFrom`)이 가능하여, **자격증 배지를 무자격 동료에게 빌려주거나 돈 받고 파는 '면허 대여' 발생**
* **소울바운드 토큰 (ERC-5192 SBT)을 통한 해결 (`contracts/SoulboundIdentitySBT.sol`)**
  * `locked(tokenId)` 함수가 영구적으로 `true`를 반환
  * `transferFrom`, `safeTransferFrom`, `approve` 호출 시 스마트 컨트랙트 레벨에서 즉시 **`revert SoulboundTransferNotAllowed()`** 발생!
  * 근로자의 메타마스크 지갑에 **`1 VIDSBT` 배지 토큰**이 영구 귀속되어 **면허 대여 및 매매가 기술적으로 100% 불가능**

---

## 슬라이드 7. 핵심 기술 ③ — 특수 장비 기기 접근 권한(PLC 시동 컨트롤러) 직접 연동
* **장비 단말기(키오스크·태블릿·NFC) 시동 요청 시 실시간 3중 검증 (`/api/worker-safety`)**
  1. **DID 지갑 본인 서명 확인 (EIP-4361 SIWE):** 장비 단말기에 인증한 지갑 소유자가 실제 작업자 본인인가?
  2. **온체인 SBT 가동 권한 검증:** 블록체인 상에서 작업자 지갑에 유효한 `VID-SBT` 배지(`locked == true`) 및 자격 해시(`credentialHash`)가 귀속되어 있는가?
  3. **장비별 면허 종목 일치 확인:** 조작하려는 특수 장비(`지게차`/`타워크레인`/`위험물`)가 작업자 SBT의 허용 면허 종목에 포함되어 있는가?
* **스마트 컨트랙트 기반 물리적 시동 제어 (PLC 컨트롤러 연동)**
  * **검증 성공 시 (`200 OK`):** 스마트 컨트랙트/검증 노드가 장비 **PLC 컨트롤러에 `UNLOCKED` 신호를 전달하여 전원 ON 및 시동 모터 활성화** + 조작 이력 해시(`operationHistoryHash`) 원장 기록
  * **무면허/타 장비 접근 시 (`403 Forbidden`):** `LOCKED (무면허 기기 조작 차단)` 신호를 유지하여 물리적 시동 모터 전원 원천 봉쇄

---

## 슬라이드 8. 핵심 기술 ④ — 엔터프라이즈급 웹3 보안 및 영구 원장 설계
* **프론트엔드·백엔드·온체인 10대 보안 취약점 완벽 방어**
  * **주소 사칭(Address Spoofing) 방어:** `EIP-4361 SIWE` 암호학적 Nonce 서명 검증 및 HttpOnly HMAC 세션 쿠키 적용
  * **Clickjacking & XSS 방어:** `X-Frame-Options: DENY`, `CSP: frame-ancestors 'none'` 보안 헤더 적용
  * **SSR 데이터 오염 방지:** React 생명주기 내 격리된 `QueryClient` 및 `cookieStorage` 기반 SSR 상태 동기화
  * **온체인 결제 5대 공격 방어 (`/api/verify-payment`):** Replay Attack(이중 결제), Fake Transfer, Tx Hijacking, Cross-Chain Replay, Block Reorg 방어

---

## 슬라이드 9. 구현 결과 및 기존 시스템 대비 비교 분석 (Comparison & Results)
| 비교 항목 | 기존 산업현장 관리 방식 | 제안 시스템 (DID + ERC-5192 SBT) |
| :--- | :--- | :--- |
| **자격증 진위 확인** | 종이 자격증/사본 육안 확인 (위변조 취약) | **W3C DID & Keccak256 해시** 기반 실시간 자동 검증 |
| **면허 대여·양도 방지** | 출입증·계정 대여 빈발 (적발 불가) | **ERC-5192 소울바운드 토큰(SBT)**으로 타인 전송 원천 차단 (`locked == true`) |
| **장비 시동 제어** | 물리적 열쇠 또는 단순 사원증 태그 | **SIWE 서명 + DID 자격 종목 + SBT** 3중 검증 후 시동 인터록 해제 |
| **조작 이력 관리** | 수기 작업 일지 작성 (사후 조작 가능) | 장비 시동 즉시 **암호학적 조작 이력 해시(`operationHistoryHash`)** 원장 기록 |

* **핵심 구현 완료 모듈 (`web3-2026`)**
  * **온체인 스마트 컨트랙트:** `contracts/SoulboundIdentitySBT.sol` (`IERC5192` 표준 구현)
  * **신원·배지·안전제어 API:** `/api/did`, `/api/sbt`, `/api/worker-safety`, `/api/rpc`
  * **웹3 관제 대시보드:** 자격증 선택 발급, SBT 배지 시각화, 장비별(`지게차`/`크레인`/`위험물`) 시동 잠금/해제 제어 UI

---

## 슬라이드 10. 기대 효과 및 결론 (Expected Impact)
* **1. 무자격 기기 조작 사고 제로(Zero)화:** 종이 자격증 위조 및 면허 대여 관행을 ERC-5192 SBT와 기기 인터록 연동으로 기술적 원천 차단
* **2. 투명한 특수 장비 조작 이력 추적:** 누가, 언제, 어떤 자격으로 어떤 장비를 조작했는지 암호학적 해시로 영구 원장에 기록
* **3. 자격 검증 비용 및 행정 시간 90% 이상 단축:** 지갑 서명 1초 만에 국가공인 자격증과 안전교육 이수 여부를 실시간 자동 검증
