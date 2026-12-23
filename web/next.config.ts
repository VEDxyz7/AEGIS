import type { NextConfig } from 'next';

const development = process.env.NODE_ENV !== 'production';
/** The private pages may open connections only to this site and to Nym's entry points. The browser enforces it. */
const privatePolicy = [
  "default-src 'self'", "base-uri 'none'", "object-src 'none'", "form-action 'none'", "frame-ancestors 'none'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${development ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self' data:", "worker-src 'self' blob:",
  // Nym picks its entry point while running, so any secure WebSocket address has to be allowed.
  `connect-src 'self' data: blob: https://validator.nymtech.net wss:${process.env.FAMILY_TEST_TUNNEL ? ` ${process.env.FAMILY_TEST_TUNNEL}` : ''}`,
].join('; ');

const config: NextConfig = {
  // The encryption test is a page only in a build made with NEXT_PUBLIC_ENCRYPT_TEST=1. Never host that build.
  pageExtensions: ['tsx', 'ts', ...(process.env.NEXT_PUBLIC_ENCRYPT_TEST === '1' ? ['flag.tsx'] : [])],
  devIndicators: false,
  poweredByHeader: false,
  // Hosted builds use BSC testnet unless told otherwise. Development uses the local node.
  env: { NEXT_PUBLIC_CHAIN_ID: process.env.NEXT_PUBLIC_CHAIN_ID || (process.env.NODE_ENV === 'production' ? '97' : '31337') },
  async headers() {
    return [
      // These two headers let the browser encrypt on several threads, which cuts the wait by about a third.
      { source: '/:path*', headers: [
        { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
      ] },
      // Zama's public files are named after their content, so a saved copy is always the right one.
      { source: '/encryption/:file', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      ...['/family', '/gifts/check', '/encrypt-test'].map(source => ({ source, headers: [
        { key: 'Content-Security-Policy', value: privatePolicy },
        { key: 'Referrer-Policy', value: 'no-referrer' },
      ] })),
    ];
  },
  webpack(webpackConfig) {
    webpackConfig.experiments = { ...webpackConfig.experiments, asyncWebAssembly: true };
    return webpackConfig;
  },
};
export default config;
