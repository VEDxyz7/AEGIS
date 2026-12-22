import type { NextConfig } from 'next';

const config: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  // Hosted builds use BSC testnet unless told otherwise. Development uses the local node.
  env: { NEXT_PUBLIC_CHAIN_ID: process.env.NEXT_PUBLIC_CHAIN_ID || (process.env.NODE_ENV === 'production' ? '97' : '31337') },
  // These two headers let the browser encrypt on several threads, which cuts the wait by about a third.
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
      { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
    ] }];
  },
  webpack(webpackConfig) {
    webpackConfig.experiments = { ...webpackConfig.experiments, asyncWebAssembly: true };
    return webpackConfig;
  },
};
export default config;
