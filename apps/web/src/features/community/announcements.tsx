'use client';
import { LABELS, type EventRole } from '@gj/shared';
import { useState } from 'react';
import { api } from '@/lib/api';
import { dateTime, fromLocalInput, toLocalInput } from '@/lib/format';
import { useRefresh } from '@/lib/providers';
import { Badge, Button, Card, Check, Confirm, Empty, FormError, Input, PageHead, Select, Tabs, Textarea, toast, useSubmit } from '@/ui';
import { useEvent } from '../panel/context';
import { Load } from '../panel/query';

interface Announcement { id: string; title: string; body: string; targetRoles: EventRole[]; publishAt: string; sendEmail: boolean; dispatchedAt: string | null }
interface Template { key: string; label: string; vars: string[]; subject: string; body: string; isCustom: boolean }

function Templates() {
  const event = useEvent(), form = useSubmit(), refresh = useRefresh();
  const [key, setKey] = useState('application.accepted');
  return <Load<Template[]> path={`${event.api}/mail-templates`}>{(list) => { const t = list.find((x) => x.key === key)!; return <Card title="E-posta şablonları"><form key={t.key + t.isCustom} className="space-y-4" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); void form.run(() => api(`${event.api}/mail-templates/${t.key}`, { method: 'PUT', body: { subject: d.get('subject'), body: d.get('body') } })).then((ok) => { if (ok) { toast('Şablon kaydedildi'); void refresh(`${event.api}/mail-templates`); } }); }}><Select label="Şablon" value={key} onChange={(e) => setKey(e.target.value)} options={list.map((x) => ({ value: x.key, label: `${x.label}${x.isCustom ? ' (özelleştirildi)' : ''}` }))} /><Input label="Konu" name="subject" required defaultValue={t.subject} /><Textarea label="Metin" name="body" required rows={11} defaultValue={t.body} error={form.fields.body} hint={<>Kullanılabilen değişkenler: {t.vars.map((v) => <code key={v} className="mr-1.5 rounded bg-surface-2 px-1.5 py-0.5">{`{{${v}}}`}</code>)}</>} /><FormError>{form.error}</FormError>{!event.archived && <div className="flex gap-2.5"><Button type="submit" pending={form.pending}>Kaydet</Button>{t.isCustom && <Button variant="secondary" onClick={() => void api(`${event.api}/mail-templates/${t.key}`, { method: 'DELETE' }).then(() => { toast('Varsayılana dönüldü'); void refresh(`${event.api}/mail-templates`); })}>Varsayılana dön</Button>}</div>}</form></Card>; }}</Load>;
}

export function AnnouncementsPage() {
  const event = useEvent(), form = useSubmit(), refresh = useRefresh();
  const [tab, setTab] = useState<'list' | 'templates'>('list'), [roles, setRoles] = useState<EventRole[]>(['PARTICIPANT']);
  const path = `${event.api}/announcements`;
  return (
    <>
      <PageHead title="Duyurular" text="Seçtiğin rollere uygulama içi bildirim, istersen e-posta olarak gider." />
      <Tabs label="Bölüm" value={tab} onChange={setTab} items={[{ value: 'list', label: 'Duyurular' }, { value: 'templates', label: 'E-posta şablonları' }]} />
      {tab === 'templates' ? <Templates /> : <div className="grid items-start gap-5 xl:grid-cols-[1fr_1.3fr]">
        {!event.archived && <Card title="Yeni duyuru"><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const t = e.currentTarget, d = new FormData(t); void form.run(() => api(path, { body: { title: d.get('title'), body: d.get('body'), targetRoles: roles, publishAt: fromLocalInput(String(d.get('publishAt'))), sendEmail: d.get('sendEmail') === 'on' } })).then((ok) => { if (ok) { t.reset(); toast('Duyuru kaydedildi'); void refresh(path); } }); }}><Input label="Başlık" name="title" required minLength={3} error={form.fields.title} /><Textarea label="Metin" name="body" required minLength={3} rows={5} error={form.fields.body} /><fieldset><legend className="text-sm font-semibold">Kimlere?</legend><div className="grid grid-cols-2">{(Object.entries(LABELS.role) as [EventRole, string][]).map(([r, label]) => <Check key={r} label={label} checked={roles.includes(r)} onChange={(e) => setRoles(e.target.checked ? [...roles, r] : roles.filter((x) => x !== r))} />)}</div>{form.fields.targetRoles && <p role="alert" className="text-[13px] text-danger">{form.fields.targetRoles}</p>}</fieldset><Input label="Yayın zamanı" name="publishAt" type="datetime-local" required defaultValue={toLocalInput(new Date())} hint="İleri bir zaman seçersen o anda gönderilir." /><Check label="E-posta da gönder" name="sendEmail" /><FormError>{form.error}</FormError><Button type="submit" pending={form.pending}>Yayınla veya planla</Button></form></Card>}
        <Load<Announcement[]> path={path}>{(list) => <Card title="Geçmiş ve planlananlar">{list.length ? <ul className="divide-y">{list.map((a) => <li key={a.id} className="space-y-1.5 py-4 first:pt-0"><div className="flex flex-wrap items-center justify-between gap-2"><strong>{a.title}</strong><Badge tone={a.dispatchedAt ? 'good' : 'care'}>{a.dispatchedAt ? 'Gönderildi' : 'Planlandı'}</Badge></div><p className="text-sm">{a.body}</p><p className="text-[13px] text-muted">{dateTime(a.publishAt)} · {a.targetRoles.map((r) => LABELS.role[r]).join(', ')}{a.sendEmail && ' · e-posta ile'}</p>{!a.dispatchedAt && !event.archived && <Confirm tone="danger" title="Planlanan duyuru silinsin mi?" text={a.title} action="Sil" onConfirm={async () => { await api(`${path}/${a.id}`, { method: 'DELETE' }); await refresh(path); }} trigger={(o) => <Button size="sm" variant="secondary" onClick={o}>Gönderimi iptal et</Button>} />}</li>)}</ul> : <Empty title="Duyuru yok" />}</Card>}</Load>
      </div>}
    </>
  );
}
