import ExcelJS from 'exceljs';
import type { Response } from 'express';

export interface Column<T> { header: string; width?: number; value: (row: T) => string | number | null }

/** Tablo programlarında formül gibi çalışabilecek hücreler etkisizleştirilir (CSV injection). */
const safeCell = (v: string | number | null): string | number =>
  v === null ? '' : typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;

export async function sendTable<T>(res: Response, format: 'xlsx' | 'csv', name: string, columns: Column<T>[], rows: T[]): Promise<void> {
  const disposition = `attachment; filename*=UTF-8''${encodeURIComponent(`${name}.${format}`)}`;
  res.set({ 'Content-Disposition': disposition, 'Cache-Control': 'private, no-store' });
  if (format === 'csv') {
    const quote = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;
    const lines = [columns.map((c) => quote(c.header)), ...rows.map((r) => columns.map((c) => quote(safeCell(c.value(r)))))].map((l) => l.join(';'));
    res.type('text/csv; charset=utf-8').send(`\uFEFF${lines.join('\r\n')}`); // BOM: Excel Türkçe karakterleri doğru açar
    return;
  }
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet(name.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = columns.map((c) => ({ header: c.header, width: c.width ?? 20 }));
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) sheet.addRow(columns.map((c) => safeCell(c.value(row))));
  const buffer = await book.xlsx.writeBuffer();
  res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(Buffer.from(buffer));
}

export const tl = (kurus: number): number => Math.round(kurus) / 100;
export const trDate = (d: Date): string => d.toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'long', timeStyle: 'short' });
