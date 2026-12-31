import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { loginAs, watch, type Role } from './helpers';

const PUBLIC = ['/', '/etkinlik/kis-kampi-2027', '/etkinlik/yilbasi-jami-2026', '/etkinlik/baun-game-jam-2025', '/etkinlik/baun-game-jam-2024', '/etkinlik/baun-game-jam-2025/galeri', '/oyun/ters-2026', '/arsiv', '/giris', '/etkinlik/baun-game-jam-2027/basvuru', '/dogrula', '/nasil-incelenir', '/gizlilik', '/hakkinda', '/posta-kutusu'];
const PANEL: Record<Exclude<Role, 'basvuran'>, string[]> = {
  organizator: ['/panel', '/panel/profil', ...['', 'basvurular', 'secim', 'egitimler', 'devam', 'hakedisler', 'takimlar', 'oyunlar', 'destek', 'sonuclar', 'medya', 'duyurular', 'belgeler', 'organizasyon', 'butce', 'raporlar', 'ekip', 'kriterler', 'ayarlar', 'tema', 'denetim'].map((p) => `/panel/yilbasi-jami-2026/${p}`)],
  katilimci: ['/panel/belgelerim', ...['', 'takimim', 'yaratici', 'egitimler', 'devamim', 'yoklama', 'medya'].map((p) => `/panel/yilbasi-jami-2026/${p}`)],
  egitmen: ['', 'egitimler', 'hakedisim', 'destek'].map((p) => `/panel/kis-kampi-2027/${p}`), juri: ['', 'juri'].map((p) => `/panel/yilbasi-jami-2026/${p}`), yonetici: ['/panel/yonetim'],
};

async function audit(page: Page, path: string, scheme: 'light' | 'dark'): Promise<string[]> {
  await page.goto(path, { waitUntil: 'networkidle' });
  await expect(page.locator('[aria-label="Yükleniyor"]')).toHaveCount(0);
  await page.waitForTimeout(600); // giriş animasyonu bitsin; yarı saydam metin yanlış kontrast ölçtürür
  const found: string[] = [];
  const { violations } = await new AxeBuilder({ page }).options({ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }, rules: { 'heading-order': { enabled: true } } }).exclude('iframe').analyze();
  for (const v of violations) found.push(`${path} [${scheme}] ${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`).join(' | ')}`);
  const headings = await page.evaluate(() => [...document.querySelectorAll('h1')].filter((h) => !h.closest('[inert]')).length); // tema ön izlemesi inert'tir
  if (headings !== 1) found.push(`${path}: h1 sayısı ${headings}`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (overflow > 0) found.push(`${path}: mobilde ${overflow}px yatay taşma`);
  await page.setViewportSize({ width: 1366, height: 860 });
  return found;
}

test('herkese açık sayfalar WCAG AA denetiminden geçer, telefonda taşmaz', async ({ page }) => {
  test.setTimeout(240_000);
  const problems = watch(page), found: string[] = [];
  for (const path of PUBLIC) found.push(...await audit(page, path, 'light'));
  expect([...found, ...problems]).toEqual([]);
});

for (const [role, paths] of Object.entries(PANEL)) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${role} paneli (${scheme === 'light' ? 'açık' : 'koyu'} tema) WCAG AA denetiminden geçer, telefonda taşmaz`, async ({ page }) => {
      test.setTimeout(300_000);
      await page.emulateMedia({ colorScheme: scheme });
      const problems = watch(page), found: string[] = [];
      await loginAs(page, role as Role);
      for (const path of paths) found.push(...await audit(page, path, scheme));
      expect([...found, ...problems]).toEqual([]);
    });
  }
}
