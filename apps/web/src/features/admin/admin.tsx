'use client';
import { LABELS, type EventStatus } from '@gj/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { date } from '@/lib/format';
import { useApi, useRefresh } from '@/lib/providers';
import type { Paged } from '@/lib/types';
import { Badge, Button, Card, Confirm, Dialog, Empty, FormError, Input, PageHead, Pager, Select, Skeleton, Table, Tabs, toast, useSubmit } from '@/ui';
import { AuditTable } from '../settings/people';
import { useMe } from '../panel/context';
import { Load } from '../panel/query';

interface EventRow { id: string; slug: string; name: string; year: number; status: EventStatus; createdAt: string }
interface UserRow { id: string; email: string; fullName: string; isActive: boolean; isSystemAdmin: boolean; lastLoginAt: string | null; createdAt: string }
const slugify = (s: string) => s.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

function Events() {
  const form = useSubmit(), member = useSubmit(), refresh = useRefresh(), router = useRouter();
  const [open, setOpen] = useState(false), [name, setName] = useState(''), [slug, setSlug] = useState(''), [assign, setAssign] = useState<EventRow | null>(null);
  return <Load<EventRow[]> path="/events">{(list) => <><Card title="Etkinlikler" actions={<Button size="sm" onClick={() => setOpen(true)}>Yeni etkinlik</Button>} flush><Table label="Etkinlikler" head={['Etkinlik', 'Yıl', 'Durum', 'Oluşturma', '']}>{list.map((e) => <tr key={e.id}><td className="font-semibold">{e.name}<span className="block text-xs font-normal text-muted">/{e.slug}</span></td><td>{e.year}</td><td><Badge tone={e.status === 'PUBLISHED' ? 'good' : e.status === 'ARCHIVED' ? 'corp' : 'calm'}>{LABELS.eventStatus[e.status]}</Badge></td><td>{date(e.createdAt)}</td><td>{e.status !== 'ARCHIVED' && <Button size="sm" variant="secondary" onClick={() => setAssign(e)}>Görevli ata</Button>}</td></tr>)}</Table></Card>
    <Dialog open={open} onClose={() => setOpen(false)} title="Yeni etkinlik"><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void form.run(() => api('/events', { body: { name, slug: slug || slugify(name), year: Number(f.get('year')), ...(f.get('copyFromId') && { copyFromId: f.get('copyFromId') }) } })).then((ok) => { if (ok) { toast('Etkinlik taslak olarak açıldı'); setOpen(false); void refresh('/events'); router.push(`/panel/${slug || slugify(name)}/ayarlar`); router.refresh(); } }); }}><Input label="Etkinlik adı" required minLength={3} value={name} onChange={(e) => setName(e.target.value)} error={form.fields.name} /><Input label="Adres" value={slug || slugify(name)} onChange={(e) => setSlug(e.target.value)} pattern="[a-z0-9]+(-[a-z0-9]+)*" hint="Etkinlik sayfasının bağlantısında görünür." error={form.fields.slug} /><Input label="Yıl" name="year" type="number" min={2020} max={2100} required defaultValue={new Date().getFullYear()} /><Select label="Ayarları kopyala" name="copyFromId" placeholder="Varsayılan ayarlarla başla" options={list.map((x) => ({ value: x.id, label: x.name }))} hint="Kontenjan, form, kriter, tema ve kurallar kopyalanır; kişiler ve kayıtlar kopyalanmaz." /><FormError>{form.error}</FormError><Button type="submit" pending={form.pending}>Taslak oluştur</Button></form></Dialog>
    <Dialog open={assign !== null} onClose={() => setAssign(null)} title={`${assign?.name}: görevli ata`}>{assign && <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void member.run(() => api(`/admin/events/${assign.id}/members`, { body: { email: f.get('email'), fullName: f.get('fullName'), role: f.get('role') } })).then((ok) => { if (ok) { toast('Görevli atandı'); setAssign(null); } }); }}><Input label="Ad soyad" name="fullName" required minLength={3} error={member.fields.fullName} /><Input label="E-posta" name="email" type="email" required error={member.fields.email} /><Select label="Rol" name="role" options={(['ORGANIZER', 'INSTRUCTOR', 'ASSISTANT', 'JURY'] as const).map((r) => ({ value: r, label: LABELS.role[r] }))} /><FormError>{member.error}</FormError><Button type="submit" pending={member.pending}>Ata</Button></form>}</Dialog></>}</Load>;
}

function Users() {
  const me = useMe(), form = useSubmit(), refresh = useRefresh();
  const [text, setText] = useState(''), [q, setQ] = useState(''), [page, setPage] = useState(1), [open, setOpen] = useState(false);
  useEffect(() => { const t = setTimeout(() => { setQ(text); setPage(1); }, 300); return () => clearTimeout(t); }, [text]);
  const { data } = useApi<Paged<UserRow>>(`/admin/users?${new URLSearchParams({ q, page: String(page) })}`);
  return <><div className="flex flex-wrap items-end gap-3"><Input className="flex-1 basis-64" label="Ad veya e-posta ara" type="search" value={text} onChange={(e) => setText(e.target.value)} /><Button onClick={() => setOpen(true)}>Hesap aç</Button></div>{!data ? <Skeleton rows={8} /> : <Card flush>{data.items.length ? <Table label="Kullanıcılar" head={['Kişi', 'E-posta', 'Son giriş', 'Durum', '']}>{data.items.map((u) => <tr key={u.id}><td className="font-semibold">{u.fullName}{u.isSystemAdmin && <> <Badge tone="corp">Yönetici</Badge></>}</td><td>{u.email}</td><td>{u.lastLoginAt ? date(u.lastLoginAt) : 'Henüz yok'}</td><td><Badge tone={u.isActive ? 'good' : 'bad'}>{u.isActive ? 'Etkin' : 'Kapalı'}</Badge></td><td>{u.id !== me.id && <Confirm tone={u.isActive ? 'danger' : 'primary'} title={u.isActive ? 'Hesap kapatılsın mı?' : 'Hesap açılsın mı?'} text={u.isActive ? `${u.fullName} bütün oturumlarından çıkarılır ve giriş yapamaz.` : `${u.fullName} yeniden giriş yapabilir.`} action={u.isActive ? 'Kapat' : 'Aç'} onConfirm={async () => { await api(`/admin/users/${u.id}`, { method: 'PATCH', body: { isActive: !u.isActive } }); await refresh('/admin/users'); }} trigger={(o) => <Button size="sm" variant="secondary" onClick={o}>{u.isActive ? 'Kapat' : 'Aç'}</Button>} />}</td></tr>)}</Table> : <Empty title="Eşleşen hesap yok" />}<Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /></Card>}
    <Dialog open={open} onClose={() => setOpen(false)} title="Yeni hesap"><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void form.run(() => api('/admin/users', { body: { email: f.get('email'), fullName: f.get('fullName') } })).then((ok) => { if (ok) { toast('Hesap açıldı, etkinleştirme bağlantısı gönderildi'); setOpen(false); void refresh('/admin/users'); } }); }}><Input label="Ad soyad" name="fullName" required minLength={3} error={form.fields.fullName} /><Input label="E-posta" name="email" type="email" required error={form.fields.email} hint="Kişi parolasını kendisi belirler." /><FormError>{form.error}</FormError><Button type="submit" pending={form.pending}>Hesap aç</Button></form></Dialog></>;
}

export function AdminPage() {
  const me = useMe();
  const [tab, setTab] = useState<'events' | 'users' | 'audit'>('events');
  const demo = useApi<unknown[]>('/auth/demo');
  if (!me.isSystemAdmin) return <Card><Empty title="Bu sayfa sistem yöneticilerine açık" /></Card>;
  return <><PageHead title="Sistem yönetimi" actions={Boolean(demo.data?.length) && <Confirm title="Demo verisi başa dönsün mü?" text="Bütün değişiklikler silinir ve örnek veriler yeniden kurulur. Yaklaşık 15 saniye sürer, oturumun kapanır." action="Başa döndür" done="Sıfırlama başladı, birazdan yeniden giriş yap" tone="danger" onConfirm={() => api('/admin/demo/reset', { method: 'POST' })} trigger={(o) => <Button variant="secondary" onClick={o}>Demo verisini sıfırla</Button>} />} /><Tabs label="Bölüm" value={tab} onChange={setTab} items={[{ value: 'events', label: 'Etkinlikler' }, { value: 'users', label: 'Kullanıcılar' }, { value: 'audit', label: 'İşlem geçmişi' }]} />{tab === 'events' ? <Events /> : tab === 'users' ? <Users /> : <AuditTable path="/admin/audit" />}</>;
}
