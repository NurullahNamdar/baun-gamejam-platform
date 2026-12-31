'use client';
import { ChevronLeft, ChevronRight, CircleAlert, Inbox, Loader2, Upload, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ComponentProps, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { ApiError } from '@/lib/api';
import { cx } from '@/lib/cx';
import { fileSize } from '@/lib/format';


// ── Buton ───────────────────────────────────────────────────────────────────
const VARIANTS = {
  primary: 'bg-primary text-primary-fg hover:opacity-90', secondary: 'border border-input bg-surface text-text hover:bg-surface-2',
  danger: 'border border-danger-border bg-danger-bg text-danger hover:opacity-85', ghost: 'text-text hover:bg-surface-2',
};
const SIZES = { md: 'min-h-11 px-4 text-sm', sm: 'min-h-9 px-3 text-[13px]', lg: 'min-h-13 px-6 text-base' };
const button = (variant: keyof typeof VARIANTS, size: keyof typeof SIZES, className?: string) =>
  cx('inline-flex items-center justify-center gap-2 rounded-[10px] font-semibold no-underline transition-[opacity,background-color,transform] active:translate-y-px disabled:opacity-50', VARIANTS[variant], SIZES[size], className);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES; pending?: boolean }
export function Button({ variant = 'primary', size = 'md', pending, className, children, disabled, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} {...rest} disabled={disabled || pending} aria-busy={pending || undefined} className={button(variant, size, className)}>{pending && <Loader2 className="size-4 animate-spin" aria-hidden />}{children}</button>;
}
export function ButtonLink({ variant = 'primary', size = 'md', className, ...rest }: ComponentProps<typeof Link> & { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES }) {
  return <Link {...rest} className={button(variant, size, className)} />;
}
/** Dosya indirme ve dış bağlantı: Next yönlendirmesi kullanılmaz. */
export function ButtonAnchor({ variant = 'secondary', size = 'md', className, ...rest }: ComponentProps<'a'> & { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES }) {
  return <a {...rest} className={button(variant, size, className)} />;
}

// ── Form ────────────────────────────────────────────────────────────────────
const control = 'w-full min-h-11 rounded-[10px] border border-input bg-surface px-3.5 py-2 text-[15px] text-text placeholder:text-muted/80 aria-invalid:border-danger-border aria-invalid:border-2 disabled:opacity-60';

interface FieldProps { label: ReactNode; hint?: ReactNode; error?: string; required?: boolean; className?: string }
export function Field({ label, hint, error, required, className, children }: FieldProps & { children: (props: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string; required?: boolean }) => ReactNode }) {
  const id = useId();
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-semibold">{label}{required && <span className="text-danger" aria-hidden> *</span>}</label>
      {children({ id, required, ...(error && { 'aria-invalid': true as const }), ...((error || hint) && { 'aria-describedby': `${id}-d` }) })}
      {error ? <p id={`${id}-d`} role="alert" className="flex items-start gap-1.5 text-[13px] font-medium text-danger"><CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />{error}</p> : hint && <p id={`${id}-d`} className="text-[13px] text-muted">{hint}</p>}
    </div>
  );
}
const split = <T extends FieldProps>({ label, hint, error, required, className, ...rest }: T) => ({ field: { label, hint, error, required, className }, rest });
export function Input(props: FieldProps & InputHTMLAttributes<HTMLInputElement>) { const { field, rest } = split(props); return <Field {...field}>{(a) => <input {...rest} {...a} className={control} />}</Field>; }
export function Textarea(props: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) { const { field, rest } = split(props); return <Field {...field}>{(a) => <textarea rows={4} {...rest} {...a} className={cx(control, 'resize-y py-2.5 leading-relaxed')} />}</Field>; }
export function Select({ options, placeholder, ...props }: FieldProps & SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string; group?: string }[]; placeholder?: string }) {
  const { field, rest } = split(props);
  const groups = [...new Set(options.map((o) => o.group))];
  const item = (o: { value: string; label: string }) => <option key={o.value} value={o.value}>{o.label}</option>;
  return <Field {...field}>{(a) => <select {...rest} {...a} className={cx(control, 'cursor-pointer')}>{placeholder !== undefined && <option value="">{placeholder}</option>}{groups.map((g) => (g ? <optgroup key={g} label={g}>{options.filter((o) => o.group === g).map(item)}</optgroup> : options.filter((o) => !o.group).map(item)))}</select>}</Field>;
}
export function Check({ label, hint, ...rest }: { label: ReactNode; hint?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return <label className="flex min-h-11 items-start gap-3 py-2 text-sm"><input type="checkbox" {...rest} className="mt-0.5 size-5 shrink-0" /><span><span className="font-medium">{label}</span>{hint && <span className="block text-[13px] text-muted">{hint}</span>}</span></label>;
}
export function Choices<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string; hint?: string }[] }) {
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-sm font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-2.5">
        {options.map((o) => (
          <label key={o.value} className={cx('flex min-h-11 flex-1 basis-40 items-start gap-2.5 rounded-[10px] border px-3.5 py-2.5 text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-link', value === o.value ? 'border-primary bg-surface-2 font-semibold' : 'border-input bg-surface')}>
            <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} className="mt-0.5 size-4" /><span>{o.label}{o.hint && <span className="block text-[13px] font-normal text-muted">{o.hint}</span>}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
export function FileInput({ accept, file, onFile, percent, ...props }: FieldProps & { accept: string; file: File | null; onFile: (f: File | null) => void; percent?: number | null }) {
  const [over, setOver] = useState(false);
  return (
    <Field {...props}>{(a) => (
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); onFile(e.dataTransfer.files[0] ?? null); }}
        className={cx('relative flex min-h-20 items-center gap-3 rounded-[10px] border border-dashed px-4 py-3 has-focus-visible:outline-2 has-focus-visible:outline-link', over ? 'border-link bg-surface-2' : 'border-input bg-surface', props.error && 'border-danger-border')}>
        <Upload className="size-5 shrink-0 text-muted" aria-hidden />
        <span className="min-w-0 text-sm">{file ? <><span className="block truncate font-semibold">{file.name}</span><span className="text-muted">{fileSize(file.size)}</span></> : <span className="text-muted">Dosya seç veya buraya sürükle</span>}</span>
        <input type="file" accept={accept} {...a} required={a.required && !file} onChange={(e) => onFile(e.target.files?.[0] ?? null)} className="absolute inset-0 cursor-pointer opacity-0" />
        {typeof percent === 'number' && <div className="absolute inset-x-0 bottom-0 h-1.5 overflow-hidden rounded-b-[10px] bg-border" role="progressbar" aria-valuenow={percent} aria-label="Yükleme ilerlemesi"><div className="h-full bg-progress transition-[width]" style={{ width: `${percent}%` }} /></div>}
      </div>
    )}</Field>
  );
}

/** Form gönderimi: bekleme durumu, alan hataları ve genel hata tek yerde. */
export function useSubmit() {
  const [state, set] = useState<{ pending: boolean; fields: Record<string, string>; error: string | null }>({ pending: false, fields: {}, error: null });
  const run = async (task: () => Promise<unknown>): Promise<boolean> => {
    set({ pending: true, fields: {}, error: null });
    try { await task(); set({ pending: false, fields: {}, error: null }); return true; } catch (e) {
      const error = e instanceof ApiError ? e : new ApiError(0, 'INTERNAL', 'Beklenmeyen bir hata oluştu.');
      const visible = Object.keys(error.fields).length > 0 && !error.fields._;
      set({ pending: false, fields: error.fields, error: visible ? 'İşaretli alanları kontrol edin.' : error.fields._ ?? error.message });
      return false;
    }
  };
  return { ...state, run };
}
export function FormError({ children }: { children: ReactNode }) {
  return children ? <p role="alert" className="flex items-start gap-2 rounded-[10px] bg-danger-bg px-3.5 py-3 text-sm font-medium text-danger"><CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{children}</p> : null;
}

// ── Gösterim ────────────────────────────────────────────────────────────────
const TONES = { calm: 'bg-[var(--calm-bg)] text-[var(--calm-fg)]', good: 'bg-[var(--good-bg)] text-[var(--good-fg)]', care: 'bg-[var(--care-bg)] text-[var(--care-fg)]', bad: 'bg-[var(--bad-bg)] text-[var(--bad-fg)]', corp: 'bg-[var(--corp-bg)] text-[var(--corp-fg)]', solid: 'bg-primary text-primary-fg' };
export type Tone = keyof typeof TONES;
export function Badge({ tone = 'calm', children }: { tone?: Tone; children: ReactNode }) { return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold', TONES[tone])}>{children}</span>; }

export function Card({ title, actions, children, className, flush }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cx('min-w-0 rounded-2xl border bg-surface', className)}>
      {(title || actions) && <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3"><h2 className="text-lg font-semibold">{title}</h2>{actions && <div className="flex flex-wrap gap-2">{actions}</div>}</div>}
      <div className={flush ? '' : cx('px-5 pb-5', !title && !actions && 'pt-5')}>{children}</div>
    </section>
  );
}
export function PageHead({ title, text, actions, crumb }: { title: ReactNode; text?: ReactNode; actions?: ReactNode; crumb?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 space-y-1.5">{crumb && <div className="text-[13px] text-muted">{crumb}</div>}<h1 className="text-[28px] font-bold sm:text-[32px]">{title}</h1>{text && <p className="max-w-2xl text-muted">{text}</p>}</div>
      {actions && <div className="flex flex-wrap gap-2.5">{actions}</div>}
    </header>
  );
}
export function Stat({ label, value, note, bar }: { label: ReactNode; value: ReactNode; note?: ReactNode; bar?: number }) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-surface p-4.5">
      <span className="text-sm text-muted">{label}</span><span className="text-2xl font-bold tabular">{value}</span>
      {bar !== undefined && <Bar percent={bar} />}{note && <span className="text-[13px] text-muted">{note}</span>}
    </div>
  );
}
export function Bar({ percent, label }: { percent: number; label?: string }) {
  const value = Math.max(0, Math.min(100, percent));
  return <div role={label ? 'progressbar' : undefined} aria-label={label} aria-valuenow={label ? Math.round(value) : undefined} className="h-2 overflow-hidden rounded-full bg-border"><div className={cx('h-full rounded-full', value >= 100 ? 'bg-link' : 'bg-progress')} style={{ width: `${value}%` }} /></div>;
}
export const Avatar = ({ text, className }: { text: string; className?: string }) => <span aria-hidden className={cx('grid size-9 shrink-0 place-items-center rounded-full bg-primary text-[13px] font-bold text-primary-fg', className)}>{text}</span>;

export function Table({ head, children, label }: { head: ReactNode[]; children: ReactNode; label: string }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={label}>
      <table className="w-full min-w-max border-collapse text-sm [&_td]:border-t [&_td]:px-4 [&_td]:py-3 [&_td]:align-middle">
        <thead><tr>{head.map((h, i) => <th key={i} scope="col" className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-muted">{h}</th>)}</tr></thead><tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  return (
    <nav aria-label="Sayfalama" className="flex items-center justify-between gap-3 border-t px-4 py-2.5 text-[13px] text-muted">
      <span className="tabular">{total} kayıttan {(page - 1) * pageSize + 1}–{Math.min(total, page * pageSize)}</span>
      <div className="flex gap-1.5"><Button variant="secondary" size="sm" className="min-h-11 min-w-11" aria-label="Önceki sayfa" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="size-4" /></Button><Button variant="secondary" size="sm" className="min-h-11 min-w-11" aria-label="Sonraki sayfa" disabled={page >= pages} onClick={() => onPage(page + 1)}><ChevronRight className="size-4" /></Button></div>
    </nav>
  );
}
export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">{icon ?? <Inbox className="size-8 text-muted" aria-hidden />}<p className="font-semibold">{title}</p>{children && <div className="max-w-md text-sm text-muted">{children}</div>}</div>;
}
export function Failure({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const e = error instanceof ApiError ? error : null;
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl border bg-surface px-6 py-12 text-center">
      <CircleAlert className="size-8 text-danger" aria-hidden /><p className="font-semibold">{e?.message ?? 'Sayfa yüklenemedi.'}</p>{e?.requestId && <p className="text-xs text-muted">Destek için istek numarası: <code>{e.requestId}</code></p>}{onRetry && <Button variant="secondary" onClick={onRetry}>Tekrar dene</Button>}
    </div>
  );
}
export function Skeleton({ rows = 4 }: { rows?: number }) { return <div role="status" aria-label="Yükleniyor" className="space-y-3">{Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton h-14" style={{ opacity: 1 - i / (rows + 2) }} />)}</div>; }

/** Yatay çubuk grafik: değer her zaman metin olarak da yazılır. */
export function Bars({ data, unit = '' }: { data: { label: string; value: number; sub?: number }[]; unit?: string }) {
  const top = Math.max(1, ...data.map((d) => d.value));
  if (!data.length) return <p className="py-6 text-center text-sm text-muted">Gösterilecek veri yok.</p>;
  return (
    <ul className="space-y-3">
      {data.map((d) => (
        <li key={d.label} className="text-sm">
          <div className="mb-1 flex justify-between gap-3"><span className="min-w-0 truncate" title={d.label}>{d.label}</span><span className="shrink-0 font-semibold tabular">{d.value.toLocaleString('tr-TR')}{unit}{d.sub !== undefined && <span className="font-normal text-muted"> · {d.sub} kabul</span>}</span></div>
          <div className="relative h-2.5 rounded-full bg-border"><div className="absolute inset-y-0 left-0 rounded-full bg-progress/45" style={{ width: `${(d.value / top) * 100}%` }} /><div className="absolute inset-y-0 left-0 rounded-full bg-progress" style={{ width: `${((d.sub ?? d.value) / top) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

export function Tabs<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 overflow-x-auto rounded-xl border bg-surface p-1">
      {items.map((i) => <button key={i.value} type="button" aria-pressed={value === i.value} onClick={() => onChange(i.value)} className={cx('min-h-10 shrink-0 rounded-lg px-4 text-sm font-semibold transition-colors', value === i.value ? 'bg-primary text-primary-fg' : 'text-muted hover:text-text')}>{i.label}</button>)}
    </div>
  );
}

// ── Pencere, onay, bildirim ─────────────────────────────────────────────────
export function Dialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { const d = ref.current; if (open && !d?.open) d?.showModal(); if (!open && d?.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={titleId} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} className={cx('w-[calc(100%-2rem)] rounded-2xl border bg-surface p-0 text-text backdrop:bg-black/55', wide ? 'max-w-3xl' : 'max-w-lg')}>
      {open && <div className="flex max-h-[88vh] flex-col"><div className="flex items-center justify-between gap-3 border-b px-5 py-3.5"><h2 id={titleId} className="text-lg font-semibold">{title}</h2><button type="button" onClick={onClose} aria-label="Kapat" className="grid size-11 place-items-center rounded-lg hover:bg-surface-2"><X className="size-5" /></button></div><div className="overflow-y-auto p-5">{children}</div></div>}
    </dialog>
  );
}

export function toast(message: string, tone: 'good' | 'bad' = 'good') { window.dispatchEvent(new CustomEvent('gj:toast', { detail: { message, tone } })); }
export function Toaster() {
  const [items, set] = useState<{ id: number; message: string; tone: 'good' | 'bad' }[]>([]);
  useEffect(() => {
    const on = (e: Event) => { const id = Date.now() + Math.random(); set((x) => [...x.slice(-2), { id, ...(e as CustomEvent<{ message: string; tone: 'good' | 'bad' }>).detail }]); setTimeout(() => set((x) => x.filter((i) => i.id !== id)), 5000); };
    window.addEventListener('gj:toast', on);
    return () => window.removeEventListener('gj:toast', on);
  }, []);
  return <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-20 z-50 flex flex-col items-center gap-2 sm:bottom-6">{items.map((i) => <div key={i.id} className={cx('rise rounded-xl px-4 py-3 text-sm font-semibold shadow-lg', i.tone === 'good' ? 'bg-[#16133a] text-white ring-1 ring-white/15' : 'bg-[#a32416] text-white')}>{i.message}</div>)}</div>;
}

/** Kritik işlem onayı. reason verilirse gerekçe zorunlu olur ve işleme aktarılır. */
export function Confirm({ trigger, title, text, action, onConfirm, tone = 'primary', reason, done }: { trigger: (open: () => void) => ReactNode; title: string; text: ReactNode; action: string; onConfirm: (reason: string) => Promise<unknown>; tone?: 'primary' | 'danger'; reason?: string; done?: string }) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState('');
  const form = useSubmit();
  return (
    <>
      {trigger(() => setOpen(true))}
      <Dialog open={open} onClose={() => setOpen(false)} title={title}>
        <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await form.run(() => onConfirm(why))) { setOpen(false); setWhy(''); if (done) toast(done); } }}>
          <div className="text-[15px] leading-relaxed text-muted">{text}</div>
          {reason && <Textarea label={reason} required minLength={5} rows={3} value={why} onChange={(e) => setWhy(e.target.value)} error={form.fields.reason} />}
          <FormError>{form.error}</FormError>
          <div className="flex justify-end gap-2.5"><Button variant="secondary" onClick={() => setOpen(false)}>Vazgeç</Button><Button type="submit" variant={tone} pending={form.pending}>{action}</Button></div>
        </form>
      </Dialog>
    </>
  );
}
