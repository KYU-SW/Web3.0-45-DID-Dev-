import type { NextConfig } from "next";

const securityHeaders = [
  {
    key: "X-Frame-Options",
    value: "DENY", // Clickjacking 방어: 외부 iframe 삽입 원천 차단
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff", // MIME 스니핑 방어
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-eval' 'unsafe-inline'", // Next.js & Wagmi 동작 스크립트
      "style-src 'self' 'unsafe-inline'", // Tailwind & RainbowKit 스타일
      "img-src 'self' data: https:", // 지갑 및 토큰 아이콘
      "font-src 'self' data:",
      "connect-src 'self' https://*.walletconnect.com https://*.walletconnect.org https://*.reown.com https://sepolia.infura.io https://rpc.sepolia.org https://eth-sepolia.public.blastapi.io https://ethereum-sepolia-rpc.publicnode.com wss://*.walletconnect.org wss://*.walletconnect.com wss://*.reown.com https:",
      "frame-ancestors 'none'", // CSP Level 2 Clickjacking 이중 방어
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  serverExternalPackages: ["@coinbase/cdp-sdk", "@base-org/account"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
