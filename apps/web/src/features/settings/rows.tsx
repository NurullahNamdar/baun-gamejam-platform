'use client';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button, Card, FormError, toast, useSubmit } from '@/ui';
import { useEvent } from '../panel/context';

/** Sıralı satır düzenleyici: kriterler, form alanları, ödül kategorileri ve girdi türleri aynı kalıbı kullanır. */
export function RowEditor<T>({ title, text, initial, blank, row, save, check, lockedNote }: { title: string; text?: ReactNode; initial: T[]; blank: T; row: (value: T, set: (patch: Partial<T>) => void, index: number) => ReactNode; save: (rows: T[]) => Promise<unknown>; check?: (rows: T[]) => ReactNode; lockedNote?: ReactNode }) {
  const [rows, setRows] = useState(initial);
  const { archived } = useEvent();
  const form = useSubmit();
  return (
    <Card title={title}>
      {text && <p className="mb-4 max-w-2xl text-sm text-muted">{text}</p>}
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void form.run(() => save(rows)).then((ok) => { if (ok) toast('Kaydedildi'); }); }}>
        <fieldset disabled={archived} className="space-y-4">{rows.map((value, i) => <div key={i} className="flex items-end gap-2.5 border-b pb-4 last:border-0"><div className="grid flex-1 items-end gap-3 sm:grid-cols-[repeat(auto-fit,minmax(130px,1fr))]">{row(value, (patch) => setRows(rows.map((r, k) => (k === i ? { ...r, ...patch } : r))), i)}</div><Button variant="ghost" aria-label={`${i + 1}. satırı sil`} disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, k) => k !== i))}><Trash2 className="size-4" /></Button></div>)}</fieldset>
        {check?.(rows)}<FormError>{form.error && [form.error, ...Object.values(form.fields)].join(' ')}</FormError>{lockedNote && <p className="text-[13px] text-muted">{lockedNote}</p>}
        {!archived && <div className="flex flex-wrap gap-2.5"><Button variant="secondary" onClick={() => setRows([...rows, blank])}><Plus className="size-4" aria-hidden />Satır ekle</Button><Button type="submit" pending={form.pending}>Kaydet</Button></div>}
      </form>
    </Card>
  );
}
export const WeightTotal = ({ weights }: { weights: number[] }) => { const total = Math.round(weights.reduce((a, b) => a + b, 0) * 100) / 100; return <p className={`text-sm font-semibold ${total === 100 ? 'text-link' : 'text-danger'}`} role="status">Ağırlık toplamı %{total.toLocaleString('tr-TR')}{total !== 100 && ' · 100 olmalı'}</p>; };
