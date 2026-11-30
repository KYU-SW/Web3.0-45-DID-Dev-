import { NextResponse, type NextRequest } from 'next/server';

/**
 * GET /api/sbt/metadata/[tokenId]
 * ERC-721 / ERC-5192 표준 tokenURI 메타데이터 및 온체인 SVG 배지 이미지 반환
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ tokenId: string }> }
) {
  const { tokenId } = await context.params;

  const svgBadge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#1e1b4b"/>
        <stop offset="50%" stop-color="#3b0764"/>
        <stop offset="100%" stop-color="#0f172a"/>
      </linearGradient>
      <linearGradient id="gold" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#f59e0b"/>
        <stop offset="50%" stop-color="#fde047"/>
        <stop offset="100%" stop-color="#d97706"/>
      </linearGradient>
    </defs>
    <rect width="400" height="400" rx="32" fill="url(#bg)" stroke="url(#gold)" stroke-width="6"/>
    <circle cx="200" cy="155" r="78" fill="#1e1b4b" stroke="url(#gold)" stroke-width="4"/>
    <path d="M200 90 L250 115 L250 165 C250 200 200 222 200 222 C200 222 150 200 150 165 L150 115 Z" fill="url(#gold)" opacity="0.9"/>
    <text x="200" y="168" font-family="monospace" font-size="26" font-weight="bold" fill="#1e1b4b" text-anchor="middle">SBT</text>
    <text x="200" y="275" font-family="sans-serif" font-size="20" font-weight="bold" fill="#ffffff" text-anchor="middle">VERIFIED IDENTITY</text>
    <text x="200" y="305" font-family="monospace" font-size="16" fill="#c084fc" text-anchor="middle">ERC-5192 SOULBOUND #${tokenId}</text>
    <rect x="95" y="325" width="210" height="32" rx="16" fill="#064e3b" stroke="#10b981" stroke-width="1.5"/>
    <text x="200" y="346" font-family="monospace" font-size="13" font-weight="bold" fill="#6ee7b7" text-anchor="middle">LOCKED: NON-TRANSFERABLE</text>
  </svg>`;

  const base64Svg = Buffer.from(svgBadge).toString('base64');

  return NextResponse.json({
    name: `Web3 2026 Verified Identity SBT #${tokenId}`,
    description:
      'W3C DID 및 EIP-5192 표준 기반의 양도 불가능한 소울바운드 신원 인증 배지(Soulbound Token)입니다.',
    image: `data:image/svg+xml;base64,${base64Svg}`,
    attributes: [
      { trait_type: 'Standard', value: 'ERC-5192 (Soulbound)' },
      { trait_type: 'Transferable', value: 'False (Locked)' },
      { trait_type: 'DID Method', value: 'did:ethr:sepolia' },
      { trait_type: 'Token ID', value: `#${tokenId}` },
    ],
  });
}
