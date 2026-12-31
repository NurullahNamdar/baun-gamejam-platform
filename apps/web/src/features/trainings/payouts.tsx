'use client';
import { LABELS } from '@gj/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { date, dateTime, money, today } from '@/lib/format';
import { useApi, useRefresh } from '@/lib/providers';
import { Badge, Button, ButtonAnchor, Card, Dialog, Empty, FormError, Input, PageHead, Select, Stat, Table, Tabs, Textarea, toast, useSubmit } from '@/ui';
import { useEvent } from '../panel/context';
import { Load } from '../panel/query';
import { PayoutBadge } from '../panel/status';

interface Row { staffId: string; userId: string; fullName: string; role: 'INSTRUCTOR' | 'ASSISTANT'; trainingId: string; training: string; startsAt: string; plannedMinutes: number; actualMinutes: number | null; durationStatus: 'NOT_SUBMITTED' | 'SUBMITTED' | 'APPROVED'; payoutId: string | null; approvedMinutes: number | null; hourlyRateKurus: number | null; amountKurus: number | null; adjustedMinutes: number; adjustedKurus: number; status: keyof typeof LABELS.payout | null; paidOn: string | null; paymentNote: string | null }
interface Totals { minutes: number; totalKurus: number; paidKurus: number }
const hours = (m: number) => `${Math.floor(m / 60)} sa${m % 60 ? ` ${m % 60} dk` : ''}`;
const Duration = ({ r }: { r: Row }) => <Badge tone={r.durationStatus === 'APPROVED' ? 'good' : r.durationStatus === 'SUBMITTED' ? 'care' : 'calm'}>{{ APPROVED: 'Süre onaylı', SUBMITTED: 'Onay bekliyor', NOT_SUBMITTED: 'Süre bildirilmedi' }[r.durationStatus]}</Badge>;
const Amount = ({ r }: { r: Row }) => (r.amountKurus === null ? <>–</> : <><span className="font-bold">{money(r.amountKurus + r.adjustedKurus)}</span>{r.adjustedKurus !== 0 && <span className="block text-xs text-muted">{money(r.amountKurus)} {r.adjustedKurus > 0 ? '+' : '−'} {money(Math.abs(r.adjustedKurus))}</span>}</>);

export function MyPayouts() {
  const event = useEvent(), form = useSubmit(), refresh = useRefresh();
  const [open, setOpen] = useState<Row | null>(null);
  const path = `${event.api}/payouts/mine`;
  return (
    <>
      <PageHead title="Hakedişim" text="Eğitim bitince gerçekleşen süreyi bildir; organizatör onaylayınca tutar hesaplanır." />
      <Load<{ rows: Row[]; totals: Totals }> path={path}>{({ rows, totals }) => <><div className="grid gap-4 sm:grid-cols-3"><Stat label="Onaylanan süre" value={hours(totals.minutes)} /><Stat label="Toplam tutar" value={money(totals.totalKurus)} /><Stat label="Ödenen" value={money(totals.paidKurus)} /></div>
        <Card flush>{rows.length ? <Table label="Hakedişlerim" head={['Eğitim', 'Planlanan', 'Bildirdiğin', 'Saat ücreti', 'Tutar', 'Durum', '']}>{rows.map((r) => { const ended = Date.parse(r.startsAt) + r.plannedMinutes * 60_000 < Date.now(); return <tr key={r.staffId} id={r.trainingId}><td><span className="font-semibold">{r.training}</span><span className="block text-xs text-muted">{dateTime(r.startsAt)} · {LABELS.role[r.role]}</span></td><td>{hours(r.plannedMinutes)}</td><td>{r.actualMinutes ? hours(r.actualMinutes) : '–'}</td><td>{r.hourlyRateKurus === null ? '–' : money(r.hourlyRateKurus)}</td><td><Amount r={r} /></td><td>{r.status ? <PayoutBadge status={r.status} /> : <Duration r={r} />}{r.paidOn && <span className="block text-xs text-muted">{date(r.paidOn)}</span>}</td><td>{ended && r.durationStatus !== 'APPROVED' && !event.archived && <Button size="sm" onClick={() => setOpen(r)}>{r.actualMinutes ? 'Süreyi düzelt' : 'Süre bildir'}</Button>}</td></tr>; })}</Table> : <Empty title="Görevli olduğun oturum yok" />}</Card></>}</Load>
      <Dialog open={open !== null} onClose={() => setOpen(null)} title="Gerçekleşen süre">{open && <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const minutes = Number(new FormData(e.currentTarget).get('minutes')); void form.run(() => api(`${event.api}/trainings/${open.trainingId}/duration`, { body: { minutes } })).then((ok) => { if (ok) { toast('Süre onaya gönderildi'); setOpen(null); void refresh(path); } }); }}><p className="text-muted">{open.training}</p><Input label="Süre (dakika)" name="minutes" type="number" min={1} max={1440} required defaultValue={open.actualMinutes ?? open.plannedMinutes} hint={`Planlanan: ${open.plannedMinutes} dakika`} error={form.fields.minutes} /><FormError>{form.error}</FormError><Button type="submit" pending={form.pending}>Onaya gönder</Button></form>}</Dialog>
    </>
  );
}

function Tariffs() {
  const event = useEvent(), form = useSubmit(), refresh = useRefresh();
  const path = `${event.api}/tariffs`;
  const members = useApi<{ userId: string; fullName: string; role: string }[]>(`${event.api}/members`), sessions = useApi<{ id: string; title: string }[]>(`${event.api}/trainings`);
  const [role, setRole] = useState('INSTRUCTOR');
  return (
    <Card title="Ücret tarifesi"><p className="mb-4 max-w-2xl text-sm text-muted">En özel kural geçerlidir: kişi ve eğitim, sonra kişi, sonra eğitim, sonra rol. Tarife değişikliği daha önce onaylanmış hakedişleri etkilemez.</p>
      <Load<{ id: string; role: 'INSTRUCTOR' | 'ASSISTANT'; hourlyRateKurus: number; user: string | null; training: string | null }[]> path={path} rows={2}>{(rows) => <ul className="mb-5 divide-y border-y">{rows.map((t) => <li key={t.id} className="flex min-h-12 items-center justify-between gap-3 py-1.5 text-sm"><span><strong>{t.user ?? LABELS.role[t.role]}</strong>{t.user && ` · ${LABELS.role[t.role]}`}{t.training && ` · ${t.training}`}</span><span className="flex items-center gap-2"><strong className="tabular">{money(t.hourlyRateKurus)}/saat</strong>{(t.user || t.training) && !event.archived && <Button size="sm" variant="ghost" aria-label="Kuralı sil" onClick={() => void api(`${path}/${t.id}`, { method: 'DELETE' }).then(() => refresh(path))}><Trash2 className="size-4" /></Button>}</span></li>)}</ul>}</Load>
      {!event.archived && <form className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-5" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); void form.run(() => api(path, { method: 'PUT', body: { role, userId: d.get('userId') || null, trainingId: d.get('trainingId') || null, hourlyRate: Number(d.get('rate')) } })).then((ok) => { if (ok) { toast('Tarife kaydedildi'); void refresh(path); } }); }}><Select label="Rol" value={role} onChange={(e) => setRole(e.target.value)} options={[{ value: 'INSTRUCTOR', label: 'Eğitmen' }, { value: 'ASSISTANT', label: 'Yardımcı eğitmen' }]} /><Select label="Kişi" name="userId" placeholder="Bütün kişiler" options={(members.data ?? []).filter((m) => m.role === role).map((m) => ({ value: m.userId, label: m.fullName }))} /><Select label="Eğitim" name="trainingId" placeholder="Bütün eğitimler" options={(sessions.data ?? []).map((s) => ({ value: s.id, label: s.title }))} /><Input label="Saat ücreti (TL)" name="rate" type="number" min={0} step={0.01} required /><Button type="submit" pending={form.pending}><Plus className="size-4" aria-hidden />Kaydet</Button></form>}<div className="mt-3"><FormError>{form.error}</FormError></div></Card>
  );
}

type Action = { kind: 'duration' | 'approve' | 'pay' | 'adjust'; row: Row };
export function PayoutsPage({ initial }: { initial: string }) {
  const event = useEvent(), form = useSubmit(), refresh = useRefresh();
  const [tab, setTab] = useState(initial), [action, setAction] = useState<Action | null>(null);
  const done = (message: string) => { toast(message); setAction(null); void refresh(`${event.api}/payouts`, `${event.api}/budget`); };
  return (
    <>
      <PageHead title="Hakedişler" text="Süre onayı, o anki tarifenin görüntüsünü alır. Onaylı kayıt değişmez; düzeltme ayrı satır olarak eklenir." actions={<><ButtonAnchor href={`/api/v1${event.api}/payouts/export?format=xlsx`}>Excel</ButtonAnchor><ButtonAnchor href={`/api/v1${event.api}/payouts/export?format=csv`}>CSV</ButtonAnchor></>} />
      <Load<{ rows: Row[]; people: ({ userId: string; fullName: string; sessions: number } & Totals)[]; totals: Totals; adjustments: { id: string; payoutId: string; deltaMinutes: number; deltaKurus: number; reason: string; createdAt: string; by: string | null }[] }> path={`${event.api}/payouts`} rows={8}>{(d) => { const lists: Record<string, Row[]> = { sure: d.rows.filter((r) => r.durationStatus === 'SUBMITTED'), odeme: d.rows.filter((r) => r.status === 'PENDING_PAYMENT' || r.status === 'APPROVED'), hepsi: d.rows }; const rows = lists[tab] ?? d.rows; return <>
        <div className="grid gap-4 sm:grid-cols-3"><Stat label="Onaylanan süre" value={hours(d.totals.minutes)} /><Stat label="Toplam hakediş" value={money(d.totals.totalKurus)} /><Stat label="Ödenen" value={money(d.totals.paidKurus)} bar={d.totals.totalKurus ? (d.totals.paidKurus / d.totals.totalKurus) * 100 : 0} /></div>
        <Tabs label="Görünüm" value={tab} onChange={setTab} items={[{ value: 'sure', label: `Süre onayı (${lists.sure!.length})` }, { value: 'odeme', label: `Ödeme (${lists.odeme!.length})` }, { value: 'hepsi', label: 'Hepsi' }, { value: 'kisi', label: 'Kişiye göre' }, { value: 'tarife', label: 'Tarife' }]} />
        {tab === 'tarife' ? <Tariffs /> : tab === 'kisi' ? <Card flush><Table label="Kişi bazlı rapor" head={['Kişi', 'Oturum', 'Süre', 'Toplam', 'Ödenen', 'Kalan']}>{d.people.map((p) => <tr key={p.userId} className="tabular"><td className="font-semibold">{p.fullName}</td><td>{p.sessions}</td><td>{hours(p.minutes)}</td><td className="font-bold">{money(p.totalKurus)}</td><td>{money(p.paidKurus)}</td><td>{money(p.totalKurus - p.paidKurus)}</td></tr>)}</Table></Card>
          : <Card flush>{rows.length ? <Table label="Hakedişler" head={['Kişi', 'Eğitim', 'Süre', 'Saat ücreti', 'Tutar', 'Durum', '']}>{rows.map((r) => <tr key={r.staffId}><td><span className="font-semibold">{r.fullName}</span><span className="block text-xs text-muted">{LABELS.role[r.role]}</span></td><td>{r.training}<span className="block text-xs text-muted">{dateTime(r.startsAt)}</span></td><td>{r.approvedMinutes !== null ? hours(r.approvedMinutes + r.adjustedMinutes) : r.actualMinutes ? hours(r.actualMinutes) : `Plan: ${hours(r.plannedMinutes)}`}</td><td>{r.hourlyRateKurus === null ? '–' : money(r.hourlyRateKurus)}</td><td><Amount r={r} /></td><td>{r.status ? <PayoutBadge status={r.status} /> : <Duration r={r} />}{r.paidOn && <span className="block text-xs text-muted">{date(r.paidOn)}{r.paymentNote && ` · ${r.paymentNote}`}</span>}</td>
            <td><span className="flex justify-end gap-2">{!event.archived && <>{r.durationStatus === 'SUBMITTED' && <Button size="sm" onClick={() => setAction({ kind: 'duration', row: r })}>Süreyi onayla</Button>}{r.status === 'PENDING_PAYMENT' && <Button size="sm" onClick={() => setAction({ kind: 'approve', row: r })}>Onayla</Button>}{r.status === 'APPROVED' && <Button size="sm" onClick={() => setAction({ kind: 'pay', row: r })}>Ödendi işaretle</Button>}{r.payoutId && <Button size="sm" variant="secondary" onClick={() => setAction({ kind: 'adjust', row: r })}>Düzeltme</Button>}</>}</span></td></tr>)}</Table> : <Empty title="Bu görünümde kayıt yok" />}</Card>}
        {d.adjustments.length > 0 && ['hepsi', 'odeme'].includes(tab) && <Card title="Düzeltme kayıtları"><ul className="space-y-2.5 text-sm">{d.adjustments.map((a) => { const r = d.rows.find((x) => x.payoutId === a.payoutId); return <li key={a.id}><strong>{r?.fullName}</strong> · {r?.training}: {a.deltaMinutes > 0 ? '+' : ''}{a.deltaMinutes} dk, {money(a.deltaKurus)}<span className="block text-[13px] text-muted">{a.by} · {dateTime(a.createdAt)} · {a.reason}</span></li>; })}</ul></Card>}
      </>; }}</Load>
      <Dialog open={action !== null} onClose={() => setAction(null)} title={action ? { duration: 'Süreyi onayla', approve: 'Hakedişi onayla', pay: 'Ödemeyi kaydet', adjust: 'Düzeltme ekle' }[action.kind] : ''}>{action && <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget), { row, kind } = action; const [path, body, message] = kind === 'duration' ? [`/staff/${row.staffId}/approve-duration`, { minutes: Number(f.get('minutes')) }, 'Süre onaylandı, tutar hesaplandı'] : kind === 'adjust' ? [`/payouts/${row.payoutId}/adjustments`, { deltaMinutes: Number(f.get('delta')), reason: f.get('reason') }, 'Düzeltme kaydedildi'] : [`/payouts/${row.payoutId}/status`, kind === 'approve' ? { status: 'APPROVED' } : { status: 'PAID', paidOn: f.get('paidOn'), paymentNote: f.get('note') }, kind === 'approve' ? 'Hakediş onaylandı' : 'Ödeme kaydedildi']; void form.run(() => api(`${event.api}${path}`, { body })).then((ok) => { if (ok) done(message as string); }); }}>
        <p className="text-muted">{action.row.fullName} · {action.row.training}</p>
        {action.kind === 'duration' && <Input label="Onaylanan süre (dakika)" name="minutes" type="number" min={1} max={1440} required defaultValue={action.row.actualMinutes ?? ''} hint={`Bildirilen ${action.row.actualMinutes} dk, planlanan ${action.row.plannedMinutes} dk. Onaydan sonra süre ve ücret kilitlenir.`} />}
        {action.kind === 'approve' && <p>Tutar <strong>{money(action.row.amountKurus! + action.row.adjustedKurus)}</strong>. Onaylanan kayıt değiştirilemez; hata olursa düzeltme eklenir.</p>}
        {action.kind === 'pay' && <><Input label="Ödeme tarihi" name="paidOn" type="date" required defaultValue={today()} error={form.fields.paidOn} /><Input label="Açıklama" name="note" placeholder="Banka havalesi" /></>}
        {action.kind === 'adjust' && <><Input label="Fark (dakika)" name="delta" type="number" min={-1440} max={1440} required hint="Eksiltmek için başına eksi koy. Tutar, onay anındaki saat ücretiyle hesaplanır." error={form.fields.deltaMinutes} /><Textarea label="Gerekçe" name="reason" required minLength={5} rows={2} error={form.fields.reason} /></>}
        <FormError>{form.error}</FormError><Button type="submit" pending={form.pending}>{action.kind === 'adjust' ? 'Düzeltmeyi ekle' : 'Onayla'}</Button></form>}</Dialog>
    </>
  );
}
