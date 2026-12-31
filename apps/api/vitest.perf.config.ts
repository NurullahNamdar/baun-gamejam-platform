import { defineConfig } from 'vitest/config';

/** perf: yük ölçümü (docs/olcumler/api.md) · belge: veri modeli ve API belgelerinin otomatik bölümleri. */
export default defineConfig({ test: { include: ['perf/**/*.perf.ts', 'belge/**/*.belge.ts'], testTimeout: 180_000, hookTimeout: 180_000, maxWorkers: 1 } });
