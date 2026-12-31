'use client';
import { ArrowRight, Mail } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Button, FormError, Input, Tabs, useSubmit } from '@/ui';
import { enter } from './session';

export function CodeForm({ next, demo, note, domains }: { next: string; demo: boolean; note?: string; domains?: string[] }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const form = useSubmit();
  const send = () => form.run(async () => { await api('/auth/code', { body: { email } }); setSent(true); });
  if (!sent) return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <Input label={domains ? 'Öğrenci e-postan' : 'E-posta'} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={domains ? `ogrencino@${domains[0]}` : undefined} error={form.fields.email} hint={note ?? 'Adresine 6 haneli, 10 dakika geçerli bir kod gönderiyoruz. Parola gerekmez.'} />
      <FormError>{form.error}</FormError><Button type="submit" className="w-full" pending={form.pending}><Mail className="size-4" aria-hidden />Kod gönder</Button>
    </form>
  );
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); const fullName = String(data.get('fullName') ?? '').trim(); void form.run(() => api('/auth/code/verify', { body: { email, code: data.get('code'), ...(fullName && { fullName }) } })).then((ok) => { if (ok) enter(next); }); }}>
      <p className="text-sm text-muted"><strong className="text-text">{email}</strong> adresine kod gönderdik.{demo && <> Bu demo sürümünde e-postalar dışarı gitmez; kodu <Link href={`/posta-kutusu?adres=${encodeURIComponent(email)}`} target="_blank" className="font-semibold text-link underline">demo posta kutusunda</Link> görebilirsin.</>}</p>
      <Input label="6 haneli kod" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus error={form.fields.code} />
      <Input label="Ad soyad" name="fullName" autoComplete="name" minLength={3} hint="Yalnızca ilk girişte gerekir." error={form.fields.fullName} />
      <FormError>{form.error}</FormError>
      <div className="flex gap-2.5"><Button variant="secondary" onClick={() => setSent(false)}>Adresi değiştir</Button><Button type="submit" className="flex-1" pending={form.pending}>Doğrula ve devam et</Button></div>
    </form>
  );
}

export function LoginPanel({ next, demo, initial }: { next: string; demo: boolean; initial: 'password' | 'code' }) {
  const [mode, setMode] = useState(initial);
  const form = useSubmit();
  return (
    <div className="space-y-5">
      <Tabs label="Giriş yöntemi" value={mode} onChange={setMode} items={[{ value: 'password', label: 'Parola ile' }, { value: 'code', label: 'E-posta koduyla' }]} />
      {mode === 'code' ? <CodeForm next={next} demo={demo} note="Başvuru sahipleri ve oy verecek ziyaretçiler parolasız girer. Parolası olan hesaplar parola sekmesini kullanır." /> : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); void form.run(() => api('/auth/login', { body: { email: data.get('email'), password: data.get('password') } })).then((ok) => { if (ok) enter(next); }); }}>
          <Input label="E-posta" name="email" type="email" autoComplete="username" required error={form.fields.email} /><Input label="Parola" name="password" type="password" autoComplete="current-password" required error={form.fields.password} />
          <FormError>{form.error}</FormError><Button type="submit" className="w-full" pending={form.pending}>Giriş yap</Button><p className="text-sm"><Link href="/parolami-unuttum" className="text-link underline underline-offset-4">Parolamı unuttum</Link></p>
        </form>
      )}
    </div>
  );
}

export interface DemoAccount { key: string; label: string; name: string; hint: string; path: string }
export function DemoLogins({ accounts, next }: { accounts: DemoAccount[]; next?: string }) {
  const [busy, setBusy] = useState('');
  const form = useSubmit();
  return (
    <div className="space-y-3">
      <ul className="grid gap-2.5 sm:grid-cols-2">{accounts.map((a) => <li key={a.key} className="grid"><button type="button" disabled={form.pending} onClick={() => { setBusy(a.key); void form.run(() => api('/auth/demo', { body: { key: a.key } })).then((ok) => { if (ok) enter(next ?? a.path); }); }} className="group flex min-h-20 items-center gap-3 rounded-xl border bg-surface p-3.5 text-left transition-colors hover:border-link disabled:opacity-60"><span className="min-w-0 flex-1"><span className="block font-bold">{a.label}</span><span className="block text-[13px] text-muted">{a.hint}</span></span><ArrowRight className={`size-4 shrink-0 text-link transition-transform group-hover:translate-x-1 ${busy === a.key && form.pending ? 'animate-pulse' : ''}`} aria-hidden /></button></li>)}</ul>
      <FormError>{form.error}</FormError>
    </div>
  );
}

export function ForgotForm() {
  const [done, setDone] = useState(false);
  const form = useSubmit();
  if (done) return <p role="status" className="rounded-xl bg-[var(--good-bg)] p-4 text-[var(--good-fg)]">Bu adrese ait parolalı bir hesap varsa sıfırlama bağlantısı gönderildi. Bağlantı 1 saat geçerli.</p>;
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const email = new FormData(e.currentTarget).get('email'); void form.run(() => api('/auth/forgot', { body: { email } })).then(setDone); }}><Input label="E-posta" name="email" type="email" autoComplete="email" required error={form.fields.email} /><FormError>{form.error}</FormError><Button type="submit" className="w-full" pending={form.pending}>Bağlantı gönder</Button></form>;
}

export function PasswordForm({ token, mode, next }: { token: string; mode: 'activate' | 'reset'; next: string }) {
  const form = useSubmit();
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const mismatch = second.length > 0 && first !== second;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (mismatch) return; void form.run(() => api(`/auth/${mode}`, { body: { token, password: first } })).then((ok) => { if (ok) enter(next); }); }}>
      <Input label="Yeni parola" type="password" autoComplete="new-password" required minLength={10} value={first} onChange={(e) => setFirst(e.target.value)} hint="En az 10 karakter. Birkaç kelimelik bir cümle hem güçlü hem akılda kalıcıdır." error={form.fields.password} />
      <Input label="Yeni parola (tekrar)" type="password" autoComplete="new-password" required value={second} onChange={(e) => setSecond(e.target.value)} error={mismatch ? 'Parolalar aynı değil.' : undefined} />
      <FormError>{form.error}</FormError><Button type="submit" className="w-full" pending={form.pending}>{mode === 'activate' ? 'Hesabımı etkinleştir' : 'Parolamı yenile'}</Button>
    </form>
  );
}
