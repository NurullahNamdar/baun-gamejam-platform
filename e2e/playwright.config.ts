import { defineConfig, devices } from '@playwright/test';

/** Çalışan bir kuruluma (varsayılan: yerel üretim derlemesi) karşı koşar. DEMO_MODE açık olmalıdır; testler başlamadan demo verisi sıfırlanır. */
export default defineConfig({
  testDir: '.',
  globalSetup: './reset.ts',
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: '../playwright-report' }], ['json', { outputFile: '../test-results/e2e.json' }]],
  outputDir: '../test-results/artifacts',
  use: { baseURL: process.env.E2E_URL ?? 'http://localhost:3000', locale: 'tr-TR', timezoneId: 'Europe/Istanbul', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [{ name: 'masaustu', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 860 } } }],
});
