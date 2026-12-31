import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import QRCode from 'qrcode';

const fontDir = path.join(path.dirname(createRequire(import.meta.url).resolve('dejavu-fonts-ttf/package.json')), 'ttf');
const fonts = { regular: 'DejaVuSans.ttf', bold: 'DejaVuSans-Bold.ttf', serif: 'DejaVuSerif-Bold.ttf' };

const color = (hex: string) => rgb(parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255);

export async function openPdf() {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const embed = async (file: string) => pdf.embedFont(await readFile(path.join(fontDir, file)), { subset: true });
  return { pdf, regular: await embed(fonts.regular), bold: await embed(fonts.bold), serif: await embed(fonts.serif) };
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) > width && line) { lines.push(line); line = word; } else line = next;
  }
  return line ? [...lines, line] : lines;
}

function centered(page: PDFPage, text: string, font: PDFFont, size: number, y: number, hex: string): void {
  page.drawText(text, { x: (page.getWidth() - font.widthOfTextAtSize(text, size)) / 2, y, size, font, color: color(hex) });
}

export interface CertificateData {
  name: string; title: string; body: string; signatory: string; serialNo: string; eventName: string; issuedAt: Date; verifyUrl: string; accent: string;
}

export async function renderCertificate(data: CertificateData): Promise<Buffer> {
  const { pdf, regular, bold, serif } = await openPdf();
  pdf.setTitle(`${data.title} · ${data.serialNo}`);
  pdf.setLanguage('tr');
  const page = pdf.addPage([841.89, 595.28]); // A4 yatay
  const [w, h] = [page.getWidth(), page.getHeight()];
  const [navy, muted] = ['#302768', '#5B5F7A'];
  page.drawRectangle({ x: 0, y: 0, width: w, height: h, color: color('#FFFFFF') });
  page.drawRectangle({ x: 24, y: 24, width: w - 48, height: h - 48, borderColor: color(navy), borderWidth: 2 });
  page.drawRectangle({ x: 24, y: h - 40, width: w - 48, height: 16, color: color(navy) });
  for (let i = 0; i < 14; i++) page.drawRectangle({ x: w - 60 - i * 22, y: h - 36, width: 8, height: 8, color: color(i % 3 ? '#31B7BC' : data.accent) });
  centered(page, 'BALIKESİR ÜNİVERSİTESİ', bold, 13, h - 92, navy);
  centered(page, data.eventName, regular, 12, h - 112, muted);
  centered(page, data.title, serif, 34, h - 178, navy);
  centered(page, 'Bu belge', regular, 13, h - 222, muted);
  let size = 30;
  while (bold.widthOfTextAtSize(data.name, size) > w - 180 && size > 14) size--;
  centered(page, data.name, bold, size, h - 266, '#16133A');
  page.drawLine({ start: { x: w / 2 - 150, y: h - 282 }, end: { x: w / 2 + 150, y: h - 282 }, thickness: 1, color: color('#31B7BC') });
  wrap(data.body, regular, 14, w - 240).slice(0, 5).forEach((line, i) => centered(page, line, regular, 14, h - 314 - i * 22, '#16133A'));

  const qr = QRCode.create(data.verifyUrl, { errorCorrectionLevel: 'M' }).modules;
  const cell = 78 / qr.size;
  for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) {
    if (qr.get(y, x)) page.drawRectangle({ x: 62 + x * cell, y: 62 + 78 - (y + 1) * cell, width: cell + 0.05, height: cell + 0.05, color: color('#16133A') });
  }
  page.drawText('Doğrulamak için okutun', { x: 152, y: 112, size: 9, font: regular, color: color(muted) });
  page.drawText(data.serialNo, { x: 152, y: 94, size: 11, font: bold, color: color(navy) });
  page.drawText(data.issuedAt.toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'long' }), { x: 152, y: 76, size: 10, font: regular, color: color(muted) });
  const signX = w - 270;
  page.drawLine({ start: { x: signX, y: 100 }, end: { x: signX + 200, y: 100 }, thickness: 0.8, color: color(muted) });
  page.drawText(data.signatory, { x: signX + 100 - regular.widthOfTextAtSize(data.signatory, 11) / 2, y: 82, size: 11, font: regular, color: color('#16133A') });
  return Buffer.from(await pdf.save());
}

/** Basit çok sayfalı tablo raporu (maliyet ve değerlendirme raporları). */
export async function renderReport(title: string, subtitle: string, sections: { heading: string; rows: [string, string][] }[]): Promise<Buffer> {
  const { pdf, regular, bold } = await openPdf();
  pdf.setTitle(title);
  pdf.setLanguage('tr');
  let page = pdf.addPage([595.28, 841.89]);
  let y = 780;
  const need = (space: number) => { if (y - space < 50) { page = pdf.addPage([595.28, 841.89]); y = 790; } };
  page.drawText(title, { x: 50, y, size: 18, font: bold, color: color('#302768') });
  page.drawText(subtitle, { x: 50, y: y - 20, size: 10, font: regular, color: color('#5B5F7A') });
  y -= 56;
  for (const section of sections) {
    need(60);
    page.drawText(section.heading, { x: 50, y, size: 13, font: bold, color: color('#16133A') });
    y -= 20;
    for (const [label, value] of section.rows) {
      const lines = wrap(label, regular, 10, 330);
      need(lines.length * 14 + 6);
      lines.forEach((line, i) => page.drawText(line, { x: 50, y: y - i * 14, size: 10, font: regular, color: color('#16133A') }));
      page.drawText(value, { x: 545 - bold.widthOfTextAtSize(value, 10), y, size: 10, font: bold, color: color('#16133A') });
      y -= lines.length * 14 + 3;
      page.drawLine({ start: { x: 50, y: y + 5 }, end: { x: 545, y: y + 5 }, thickness: 0.4, color: color('#E2E4EE') });
      y -= 6;
    }
    y -= 14;
  }
  return Buffer.from(await pdf.save());
}
