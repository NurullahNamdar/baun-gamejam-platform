import path from 'node:path';
import type { NextConfig } from 'next';

const api = process.env.INTERNAL_API_URL ?? 'http://localhost:3001';

const config: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
  poweredByHeader: false,
  reactStrictMode: true,
  // Üretimde /api isteklerini Caddy doğrudan API'ye yollar; bu kural yerel geliştirme içindir.
  rewrites: async () => [{ source: '/api/:path*', destination: `${api}/api/:path*` }],
};
export default config;
