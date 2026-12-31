'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { ago } from '@/lib/format';
import { useRefresh } from '@/lib/providers';
import { Button, Card, Empty, FormError, Input, PageHead, Select, Tabs, Textarea, toast, useSubmit } from '@/ui';
import { useEvent } from '../panel/context';
import { Load } from '../panel/query';
import { TicketBadge } from '../panel/status';

export interface Ticket { id: string; subject: string; status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED'; createdAt: string; team: string; openedBy: string; messages: { body: string; createdAt: string; author: string }[] }

function Thread({ t, reload, staff }: { t: Ticket; reload: () => void; staff?: boolean }) {
  const event = useEvent(), form = useSubmit();
  return (
    <details className="rounded-2xl border bg-surface" open={t.status !== 'RESOLVED'}>
      <summary className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-5 py-3"><span><span className="font-bold">{t.subject}</span><span className="block text-[13px] text-muted">{t.team} · {t.openedBy} · {ago(t.createdAt)}</span></span><TicketBadge status={t.status} /></summary>
      <div className="space-y-4 border-t p-5"><ul className="space-y-3">{t.messages.map((m, i) => <li key={i}><p className="text-[13px] text-muted">{m.author} · {ago(m.createdAt)}</p><p>{m.body}</p></li>)}</ul>
        {!event.archived && (staff || t.status !== 'RESOLVED') && <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); const target = e.currentTarget, d = new FormData(target); void form.run(() => api(`${event.api}/tickets/${t.id}/messages`, { body: { body: d.get('body'), ...(d.get('status') && { status: d.get('status') }) } })).then((ok) => { if (ok) { target.reset(); toast('Mesaj gönderildi'); reload(); } }); }}><Textarea label="Mesaj" name="body" required rows={2} /><FormError>{form.error}</FormError><div className="flex flex-wrap items-end gap-3">{staff && <Select label="Durum" name="status" defaultValue="IN_PROGRESS" options={[{ value: 'IN_PROGRESS', label: 'İlgileniliyor' }, { value: 'RESOLVED', label: 'Çözüldü' }]} />}<Button type="submit" pending={form.pending}>Gönder</Button></div></form>}</div>
    </details>
  );
}

export function TicketThread({ tickets, canOpen, reload }: { tickets: Ticket[]; canOpen: boolean; reload: () => void }) {
  const event = useEvent(), form = useSubmit();
  return <div className="grid items-start gap-5 lg:grid-cols-[1fr_1.4fr]">{canOpen && <Card title="Eğitmenlerden destek iste"><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const t = e.currentTarget, d = new FormData(t); void form.run(() => api(`${event.api}/team/tickets`, { body: { subject: d.get('subject'), body: d.get('body') } })).then((ok) => { if (ok) { t.reset(); toast('Talebin eğitmenlere iletildi'); reload(); } }); }}><Input label="Konu" name="subject" required minLength={3} error={form.fields.subject} /><Textarea label="Sorun ne?" name="body" required minLength={3} error={form.fields.body} /><FormError>{form.error}</FormError><Button type="submit" pending={form.pending}>Talep aç</Button></form></Card>}<div className="space-y-4">{tickets.map((t) => <Thread key={t.id} t={t} reload={reload} />)}{!tickets.length && <Card><Empty title="Açık talep yok" /></Card>}</div></div>;
}

export function TicketsPage() {
  const event = useEvent(), refresh = useRefresh();
  const [tab, setTab] = useState<'open' | 'done'>('open');
  return <><PageHead title="Destek talepleri" text="Takımların Jam sırasında açtığı talepler." /><Load<Ticket[]> path={`${event.api}/tickets`} every={20_000}>{(all) => { const list = all.filter((t) => (t.status === 'RESOLVED') === (tab === 'done')); return <><Tabs label="Durum" value={tab} onChange={setTab} items={[{ value: 'open', label: `Açık (${all.filter((t) => t.status !== 'RESOLVED').length})` }, { value: 'done', label: 'Çözülenler' }]} /><div className="space-y-4">{list.map((t) => <Thread key={t.id} t={t} staff reload={() => void refresh(`${event.api}/tickets`)} />)}{!list.length && <Card><Empty title={tab === 'open' ? 'Bekleyen talep yok' : 'Çözülmüş talep yok'} /></Card>}</div></>; }}</Load></>;
}
