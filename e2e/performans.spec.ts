import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser } from '@playwright/test';
import { loginAs } from './helpers.js';

/** Orta seviye telefon benzetimi: 4 kat yavaş işlemci, hızlı 4G (9 Mb/sn, 150 ms gidiş dönüş), 390 px ekran, boş önbellek. */
const PUBLIC = [['Ana sayfa', '/'], ['Etkinlik vitrini', '/etkinlik/baun-game-jam-2027'], ['Başvuru formu girişi', '/etkinlik/baun-game-jam-2027/basvuru'], ['Oyun sayfası', '/oyun/ters-2026'], ['Arşiv', '/arsiv']] as const;
const PANEL = [['Organizatör: başvuru listesi', '/panel/baun-game-jam-2027/basvurular'], ['Organizatör: raporlar', '/panel/baun-game-jam-2025/raporlar']] as const;
const rows: string[] = [];

async function measure(browser: Browser, name: string, url: string, as?: Parameters<typeof loginAs>[1]) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  if (as) await loginAs(page, as);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const types = new Map<string, string>(); let total = 0; let script = 0;
  cdp.on('Network.responseReceived', (e) => types.set(e.requestId, e.type));
  cdp.on('Network.loadingFinished', (e) => { total += e.encodedDataLength; if (types.get(e.requestId) === 'Script') script += e.encodedDataLength; });
  await page.addInitScript(() => {
    const w = window as unknown as { __lcp: number; __cls: number }; w.__lcp = 0; w.__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  });
  await page.goto(url, { waitUntil: 'networkidle' }); await page.waitForTimeout(500);
  const m = await page.evaluate(() => {
    const w = window as unknown as { __lcp: number; __cls: number }; const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    return { ttfb: nav.responseStart, lcp: w.__lcp, cls: w.__cls };
  });
  rows.push(`| ${name} | ${Math.round(m.ttfb)} | ${Math.round(m.lcp)} | ${m.cls.toFixed(3)} | ${Math.round(script / 1024)} | ${Math.round(total / 1024)} |`);
  await context.close();
  return m;
}

test('sayfalar orta seviye telefonda hızlı açılır, içerik kaymaz', async ({ browser }) => {
  test.setTimeout(180_000);
  const slow: string[] = [];
  for (const [name, url, as] of [...PUBLIC.map((p) => [...p, undefined] as const), ...PANEL.map((p) => [...p, 'organizator'] as const)]) {
    const m = await measure(browser, name, url, as);
    if (m.lcp > 2500 || m.cls > 0.1) slow.push(`${name}: LCP ${Math.round(m.lcp)} ms, CLS ${m.cls.toFixed(3)}`);
  }
  const dir = path.join(import.meta.dirname, '../docs/olcumler'); mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'sayfalar.md'), `# Sayfa açılış ölçümü

Bu dosya \`pnpm test:e2e performans\` komutuyla üretilir. Üretim derlemesi, orta seviye telefon benzetimi: 4 kat yavaşlatılmış işlemci, 9 Mb/sn ve 150 ms gecikme, 390 px ekran, boş önbellek. Eşikler Google Core Web Vitals "iyi" sınırlarıdır: LCP en çok 2.500 ms, CLS en çok 0,1.

| Sayfa | İlk bayt (ms) | LCP (ms) | CLS | Betik (KB) | Toplam (KB) |
|---|---:|---:|---:|---:|---:|
${rows.join('\n')}
`);
  expect(slow).toEqual([]);
});
