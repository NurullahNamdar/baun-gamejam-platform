import { existsSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';

// Geliştirmede kökteki .env okunur; üretimde değişkenler kapsayıcıdan gelir.
const envFile = path.join(import.meta.dirname, '../../.env');
if (process.env.NODE_ENV === 'development' && existsSync(envFile)) process.loadEnvFile(envFile);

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
