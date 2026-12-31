import { crc32 } from 'node:zlib';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';

export type Role = 'organizator' | 'basvuran' | 'katilimci' | 'egitmen' | 'juri' | 'yonetici';
const LABEL: Record<Role, string> = { organizator: 'Organizatör', basvuran: 'Başvuru sahibi', katilimci: 'Katılımcı', egitmen: 'Eğitmen', juri: 'Jüri', yonetici: 'Sistem yöneticisi' };

/** Hatalar sessizce geçmesin: sayfa istisnaları ve CSP ihlalleri testi düşürür. */
export function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`istisna: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|hydrat/i.test(m.text())) problems.push(m.text()); });
  return problems;
}
export async function loginAs(page: Page, role: Role): Promise<void> {
  await page.goto('/giris');
  await page.getByRole('button', { name: LABEL[role] }).first().click();
  await expect(page).toHaveURL(/\/panel/);
}
export async function newSession(browser: Browser, role?: Role): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  if (role) await loginAs(page, role);
  return { context, page };
}
/** Kodu, kullanıcının yapacağı gibi demo posta kutusundan okur. */
export async function readCode(page: Page, email: string): Promise<string> {
  const mailbox = await page.context().newPage();
  await mailbox.goto(`/posta-kutusu?adres=${encodeURIComponent(email)}`);
  const text = await mailbox.locator('details').first().innerText();
  await mailbox.close();
  return /doğrulama kodunuz: (\d{6})/i.exec(text)![1]!;
}
export async function decodeQr(page: Page): Promise<string> {
  const { data, width, height } = PNG.sync.read(await page.getByRole('img', { name: 'Yoklama QR kodu' }).screenshot());
  return jsQR(new Uint8ClampedArray(data), width, height)!.data;
}
export const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');

export function zip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [], central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const [title, data] = [Buffer.from(name), Buffer.from(text)], h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt32LE(crc32(data), 10); h.writeUInt32LE(data.length, 14); h.writeUInt32LE(data.length, 18); h.writeUInt16LE(title.length, 22);
    const tail = Buffer.alloc(14); tail.writeUInt32LE(offset, 10);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), h, title, data); central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, tail, title);
    offset += 30 + title.length + data.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(18);
  end.writeUInt16LE(central.length / 4, 4); end.writeUInt16LE(central.length / 4, 6); end.writeUInt32LE(dir.length, 8); end.writeUInt32LE(offset, 12);
  return Buffer.concat([...parts, dir, Buffer.from('PK\x05\x06', 'latin1'), end]);
}
