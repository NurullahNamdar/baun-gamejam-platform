'use client';
import { api } from '@/lib/api';
import { useRefresh } from '@/lib/providers';
import { Button, Card, Confirm, FormError, Input, PageHead, toast, useSubmit } from '@/ui';
import { enter } from '../auth/session';
import { useMe } from './context';
import { Load } from './query';

interface Profile { email: string; fullName: string; phone: string | null; studentNo: string | null; classYear: number | null; githubUsername: string | null; portfolioUrl: string | null; department: string | null; faculty: string | null }

export function ProfilePage() {
  const me = useMe();
  const form = useSubmit(), pass = useSubmit();
  const refresh = useRefresh();
  return (
    <>
      <PageHead title="Profil ve güvenlik" />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Load<Profile> path="/me/profile">{(p) => (
          <Card title="Bilgilerim"><form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); const text = (k: string) => String(d.get(k) ?? '').trim() || null; void form.run(() => api('/me/profile', { method: 'PATCH', body: { fullName: text('fullName'), phone: text('phone'), githubUsername: text('githubUsername'), portfolioUrl: text('portfolioUrl') } })).then((ok) => { if (ok) { toast('Bilgiler kaydedildi'); void refresh('/me/profile'); } }); }}>
            <Input label="Ad soyad" name="fullName" required minLength={3} defaultValue={p.fullName} error={form.fields.fullName} /><Input label="E-posta" value={p.email} disabled hint="E-posta değiştirilemez." /><Input label="Telefon" name="phone" type="tel" defaultValue={p.phone ?? ''} error={form.fields.phone} /><Input label="GitHub kullanıcı adı" name="githubUsername" defaultValue={p.githubUsername ?? ''} error={form.fields.githubUsername} /><Input label="Portfolyo bağlantısı" name="portfolioUrl" type="url" defaultValue={p.portfolioUrl ?? ''} error={form.fields.portfolioUrl} className="sm:col-span-2" />
            {p.studentNo && <p className="text-sm text-muted sm:col-span-2">{p.studentNo} · {p.department} · {p.classYear}. sınıf</p>}<div className="space-y-3 sm:col-span-2"><FormError>{form.error}</FormError><Button type="submit" pending={form.pending}>Kaydet</Button></div>
          </form></Card>
        )}</Load>
        <div className="space-y-5">
          {me.hasPassword && <Card title="Parola"><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const target = e.currentTarget, d = new FormData(target); void pass.run(() => api('/auth/change-password', { body: { current: d.get('current'), next: d.get('next') } })).then((ok) => { if (ok) { target.reset(); toast('Parolan değişti, diğer oturumların kapandı'); } }); }}><Input label="Mevcut parola" name="current" type="password" autoComplete="current-password" required error={pass.fields.current} /><Input label="Yeni parola" name="next" type="password" autoComplete="new-password" required minLength={10} hint="En az 10 karakter." error={pass.fields.next} /><FormError>{pass.error}</FormError><Button type="submit" pending={pass.pending}>Parolayı değiştir</Button></form></Card>}
          <Card title="Oturumlar"><p className="mb-4 text-muted">Hesabını başka bir cihazda açık bıraktıysan bütün oturumları kapatabilirsin.</p><Confirm tone="danger" title="Bütün oturumlar kapatılsın mı?" text="Bu cihaz dahil her yerde yeniden giriş yapman gerekir." action="Hepsini kapat" onConfirm={async () => { await api('/auth/logout-all', { method: 'POST' }); enter('/giris'); }} trigger={(open) => <Button variant="secondary" onClick={open}>Bütün oturumları kapat</Button>} /></Card>
        </div>
      </div>
    </>
  );
}
