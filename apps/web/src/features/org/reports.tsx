'use client';
import { LABELS, type EventStatus } from '@gj/shared';
import { useState } from 'react';
import { money, number, shortDate } from '@/lib/format';
import { useApi } from '@/lib/providers';
import type { ApplicationStatus, Category } from '@/lib/types';
import { Badge, Bars, ButtonAnchor, Card, Failure, PageHead, Select, Skeleton, Stat, Table, Tabs } from '@/ui';
import { useEvent } from '../panel/context';
import { Load } from '../panel/query';

interface Bucket { label: string; n: number; accepted: number }
interface Apps { total: number; byStatus: Bucket[]; byCategory: Bucket[]; byFaculty: Bucket[]; byDepartment: Bucket[]; byClassYear: Bucket[]; byRepeat: Bucket[]; daily: { day: string; n: number }[] }
interface Ops { attendance: { average: number | null; below: number; people: number; sessions: { title: string; startsAt: string; attended: number }[] }; teams: { total: number; submitted: number; finalized: number; published: number }; staff: { fullName: string; role: 'INSTRUCTOR' | 'ASSISTANT'; sessions: number; minutes: number }[]; jury: { members: { fullName: string; done: number; total: number }[]; games: number }; budget: { incomeKurus: number; expenseKurus: number; balanceKurus: number } }
interface Row { id: string; name: string; year: number; status: EventStatus; applications: number; participants: number; teams: number; games: number; trainingMinutes: number; incomeKurus: number; expenseKurus: number }
const bars = (b: Bucket[], label = (x: string) => x) => { const decided = b.some((x) => x.accepted > 0); return b.map((x) => ({ label: label(x.label), value: x.n, ...(decided && { sub: x.accepted }) })); };

/** Günlük başvurular: tek seri, tek renk; değerler tabloda da okunabilir. */
function Daily({ data }: { data: Apps['daily'] }) {
  if (data.length < 2) return <p className="text-muted">Grafik için en az iki günlük başvuru gerekir.</p>;
  const top = Math.max(...data.map((d) => d.n));
  return <figure><div className="flex h-44 items-end gap-1" aria-hidden>{data.map((d) => <div key={d.day} className="group relative flex h-full flex-1 items-end"><div className="w-full rounded-t bg-progress transition-opacity group-hover:opacity-75" style={{ height: `${(d.n / top) * 100}%` }} /><span className="pointer-events-none absolute -top-1 left-1/2 z-10 hidden -translate-x-1/2 -translate-y-full rounded-lg bg-text px-2 py-1 text-xs whitespace-nowrap text-bg group-hover:block">{shortDate(d.day)}: {d.n}</span></div>)}</div><div className="mt-1.5 flex justify-between text-xs text-muted" aria-hidden><span>{shortDate(data[0]!.day)}</span><span>{shortDate(data.at(-1)!.day)}</span></div><figcaption className="sr-only">Günlere göre başvuru: {data.map((d) => `${shortDate(d.day)} ${d.n}`).join(', ')}</figcaption></figure>;
}

function Applications() {
  const event = useEvent();
  const [f, setF] = useState({ category: '', classYear: '' });
  const { data: d, error, refetch } = useApi<Apps>(`${event.api}/reports/applications?${new URLSearchParams(Object.entries(f).filter(([, v]) => v))}`);
  return <><div className="flex flex-wrap items-end gap-3"><Select label="Kategori" placeholder="Hepsi" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} options={[{ value: 'PROGRAMMER', label: 'Programcı' }, { value: 'DESIGNER', label: 'Tasarımcı' }]} /><Select label="Sınıf" placeholder="Hepsi" value={f.classYear} onChange={(e) => setF({ ...f, classYear: e.target.value })} options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: `${n}. sınıf` }))} /><ButtonAnchor href={`/api/v1${event.api}/reports/export/basvuru?format=xlsx`}>Excel</ButtonAnchor><ButtonAnchor href={`/api/v1${event.api}/reports/export/basvuru?format=csv`}>CSV</ButtonAnchor></div>
    {error ? <Failure error={error} onRetry={() => void refetch()} /> : !d ? <Skeleton rows={6} /> : <><div className="grid gap-5 lg:grid-cols-[1fr_2fr]"><Stat label="Toplam başvuru" value={d.total} note="Geri çekilenler hariç" /><Card title="Günlere göre başvuru"><Daily data={d.daily} /></Card></div>{d.byCategory.some((b) => b.accepted > 0) && <p className="text-[13px] text-muted">Açık çubuk bütün başvuruları, koyu bölüm kabul edilenleri gösterir.</p>}<div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3"><Card title="Durum"><Bars data={d.byStatus.map((b) => ({ label: LABELS.application[b.label as ApplicationStatus], value: b.n }))} /></Card><Card title="Kategori"><Bars data={bars(d.byCategory, (x) => LABELS.category[x as Category])} /></Card><Card title="Sınıf"><Bars data={bars(d.byClassYear)} /></Card><Card title="Fakülte"><Bars data={bars(d.byFaculty)} /></Card><Card title="Bölüm"><Bars data={bars(d.byDepartment)} /></Card><Card title="Tekrar başvuru"><Bars data={bars(d.byRepeat)} /></Card></div></>}</>;
}

function Operations() {
  const event = useEvent();
  return <Load<Ops> path={`${event.api}/reports/operations`} rows={7}>{(d) => <><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat label="Ortalama devam" value={d.attendance.average === null ? '–' : `%${number(d.attendance.average)}`} note={d.attendance.average === null ? undefined : `${d.attendance.below} kişi eşiğin altında`} /><Stat label="Onaylı eğitim saati" value={number(d.staff.reduce((n, s) => n + s.minutes, 0) / 60)} /><Stat label="Teslim eden takım" value={`${d.teams.submitted} / ${d.teams.total}`} bar={d.teams.total ? (d.teams.submitted / d.teams.total) * 100 : 0} /><Stat label="Bütçe bakiyesi" value={money(d.budget.balanceKurus)} /></div><div className="grid items-start gap-5 xl:grid-cols-2"><Card title="Oturumlara katılım"><Bars data={d.attendance.sessions.map((s) => ({ label: `${shortDate(s.startsAt)} · ${s.title}`, value: s.attended }))} /></Card><div className="space-y-5"><Card title="Eğitmen saatleri" flush><Table label="Eğitmen saatleri" head={['Kişi', 'Rol', 'Oturum', 'Onaylı saat']}>{d.staff.map((s) => <tr key={s.fullName + s.role}><td className="font-semibold">{s.fullName}</td><td>{LABELS.role[s.role]}</td><td>{s.sessions}</td><td className="tabular">{number(s.minutes / 60)}</td></tr>)}</Table></Card><Card title="Jüri ilerlemesi"><Bars data={d.jury.members.map((m) => ({ label: m.fullName, value: m.done }))} unit={` / ${d.jury.games}`} /></Card></div></div></>}</Load>;
}

function Compare() {
  const event = useEvent();
  return <Load<Row[]> path={`${event.api}/reports/compare`}>{(rows) => <><div className="grid gap-5 md:grid-cols-3">{([['Başvuru', 'applications'], ['Katılımcı', 'participants'], ['Yayınlanan oyun', 'games']] as const).map(([title, key]) => <Card key={key} title={title}><Bars data={rows.map((r) => ({ label: r.name, value: r[key] }))} /></Card>)}</div><Card title="Yıllar arası karşılaştırma" flush><Table label="Karşılaştırma" head={['Etkinlik', 'Durum', 'Başvuru', 'Katılımcı', 'Takım', 'Oyun', 'Eğitim saati', 'Gelir', 'Gider']}>{rows.map((r) => <tr key={r.id} className="tabular"><td className="font-semibold">{r.name}</td><td><Badge tone={r.status === 'ARCHIVED' ? 'corp' : 'good'}>{LABELS.eventStatus[r.status]}</Badge></td><td>{r.applications}</td><td>{r.participants}</td><td>{r.teams}</td><td>{r.games}</td><td>{number(r.trainingMinutes / 60)}</td><td>{money(r.incomeKurus)}</td><td>{money(r.expenseKurus)}</td></tr>)}</Table></Card></>}</Load>;
}

export function ReportsPage() {
  const [tab, setTab] = useState<'apps' | 'ops' | 'years'>('apps');
  return <><PageHead title="Raporlar" /><Tabs label="Rapor" value={tab} onChange={setTab} items={[{ value: 'apps', label: 'Başvuru' }, { value: 'ops', label: 'Kamp ve Jam' }, { value: 'years', label: 'Yıllar arası' }]} />{tab === 'apps' ? <Applications /> : tab === 'ops' ? <Operations /> : <Compare />}</>;
}
