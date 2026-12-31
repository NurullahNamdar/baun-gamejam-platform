import { defineConfig } from 'vitest/config';

/** pnpm --filter @gj/api perf → ölçümler; sonuç docs/olcumler/api.md dosyasına yazılır. */
export default defineConfig({ test: { include: ['perf/**/*.perf.ts'], testTimeout: 180_000, hookTimeout: 180_000, maxWorkers: 1 } });
