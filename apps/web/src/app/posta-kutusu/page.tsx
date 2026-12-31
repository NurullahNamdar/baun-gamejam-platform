import type { Metadata } from 'next';
import { AuthShell } from '@/features/auth/shell';
import { Markdown } from '@/lib/markdown';
import { serverApi } from '@/lib/server';
import { Badge, Button, Empty, Input } from '@/ui';

export const metadata: Metadata = { title: 'Demo posta kutusu', robots: { index: false } };
interface Mail { id: string; subject: string; body: string; status: string; when: string }
const STATUS = { SENT: ['Gönderildi', 'good'], PENDING: ['Kuyrukta', 'care'], SENDING: ['Gönderiliyor', 'care'], FAILED: ['Başarısız', 'bad'] } as const;

export default async function Page({ searchParams }: { searchParams: Promise<{ adres?: string }> }) {
  const { adres = '' } = await searchParams;
  const isValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adres);
  const mails = isValid ? await serverApi<Mail[]>(`/demo/mails?email=${encodeURIComponent(adres)}`) : [];
  return (
    <AuthShell title="Demo posta kutusu" text="Demo sürümünde e-postalar gerçekten gönderilmez. Sistemin bir adrese yazdığı iletileri burada okuyabilirsin.">
      <form className="mb-5 flex flex-wrap items-end gap-3"><Input className="flex-1 basis-56" label="E-posta adresi" name="adres" type="email" required defaultValue={adres} /><Button type="submit">Göster</Button></form>
      {isValid && (mails.length ? <ul className="space-y-3">{mails.map((m) => <li key={m.id}><details className="rounded-xl border p-4" open={m === mails[0]}><summary className="font-semibold">{m.subject}</summary><p className="my-2 flex items-center gap-2 text-[13px] text-muted">{m.when}<Badge tone={STATUS[m.status as 'SENT'][1]}>{STATUS[m.status as 'SENT'][0]}</Badge></p><Markdown text={m.body} className="text-sm break-words" /></details></li>)}</ul> : <Empty title="Bu adrese ileti yok">Kod istediysen birkaç saniye sonra sayfayı yenile.</Empty>)}
    </AuthShell>
  );
}
