'use client';
import { LABELS } from '@gj/shared';
import { ArrowRight, CircleCheck, Download } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { date, dateTime, money, range, time } from '@/lib/format';
import { useApi } from '@/lib/providers';
import type { ApplicationStatus, Category, HomePage } from '@/lib/types';
import { Badge, ButtonAnchor, ButtonLink, Card, Empty, PageHead, Skeleton, Stat } from '@/ui';
import { Countdown } from '../site/countdown';
import { useEvent, useMe } from './context';
import { Load } from './query';
import { ApplicationBadge, AttendanceBadge } from './status';

interface MyApplication { id: string; status: ApplicationStatus; category: Category; submittedAt: string; event: string; slug: string; year: number }

export function PanelHome() {
  const me = useMe();
  const apps = useApi<MyApplication[]>('/me/applications');
  const home = useApi<HomePage>(me.events.length ? null : '/public/home');
  const open = home.data?.featured;
  return (
    <>
      <PageHead title={`Merhaba, ${me.fullName.split(' ')[0]}`} text="Görev aldığın etkinlikler ve başvuruların." />
      {me.events.length > 0 && <section aria-labelledby="etk"><h2 id="etk" className="mb-3 text-lg font-semibold">Etkinliklerim</h2><ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{me.events.map((e) => <li key={e.slug} className="grid"><Link href={`/panel/${e.slug}`} className="group flex flex-col gap-3 rounded-2xl border bg-surface p-5 no-underline transition-colors hover:border-link"><div className="flex items-center justify-between gap-3 text-[13px] text-muted">{e.year}<Badge tone={e.status === 'PUBLISHED' ? 'good' : e.status === 'ARCHIVED' ? 'corp' : 'calm'}>{LABELS.eventStatus[e.status]}</Badge></div><p className="font-heading text-xl font-bold">{e.name}</p><p className="mt-auto flex items-center justify-between text-sm text-muted">{e.roles.map((r) => LABELS.role[r]).join(', ')}<ArrowRight className="size-4 text-link transition-transform group-hover:translate-x-1" aria-hidden /></p></Link></li>)}</ul></section>}
      <Card title="Başvurularım" flush>
        {apps.isPending ? <div className="p-5"><Skeleton rows={2} /></div> : apps.data?.length ? <ul className="divide-y border-t">{apps.data.map((a) => <li key={a.id}><Link href={`/panel/basvurularim/${a.id}`} className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 no-underline hover:bg-surface-2"><span><span className="block font-semibold">{a.event}</span><span className="text-[13px] text-muted">{LABELS.category[a.category]} · {date(a.submittedAt)}</span></span><ApplicationBadge status={a.status} /></Link></li>)}</ul>
          : <Empty title="Henüz başvurun yok">{open ? <ButtonLink href={`/etkinlik/${open.event.slug}/basvuru`} className="mt-2">{open.event.name} için başvur</ButtonLink> : 'Başvurusu açık etkinlikler ana sayfada yayınlanır.'}</Empty>}
      </Card>
    </>
  );
}

interface Cert { id: string; serialNo: string; type: keyof typeof LABELS.certificate; status: 'VALID' | 'REVOKED'; event: string; issuedAt: string; verifyCode: string; snapshot: { title: string } }
export function MyCertificates() {
  return (
    <>
      <PageHead title="Belgelerim" text="Koşullarını sağladığın etkinliklerin belgeleri. QR kodu okutan herkes geçerliliğini doğrulayabilir." />
      <Load<Cert[]> path="/me/certificates" rows={3}>{(list) => (list.length ? <ul className="grid gap-4 md:grid-cols-2">{list.map((c) => <li key={c.id} className="flex flex-col gap-3 rounded-2xl border bg-surface p-5"><div className="flex items-start justify-between gap-3"><div><p className="font-heading text-xl font-bold">{LABELS.certificate[c.type]}</p><p className="text-sm text-muted">{c.event} · {date(c.issuedAt)}</p></div><Badge tone={c.status === 'VALID' ? 'good' : 'bad'}>{c.status === 'VALID' ? 'Geçerli' : 'İptal edildi'}</Badge></div><p className="text-[13px] text-muted tabular">{c.serialNo}</p>{c.status === 'VALID' && <div className="flex flex-wrap gap-2.5"><ButtonAnchor href={`/api/v1/certificates/${c.id}/pdf`} variant="primary"><Download className="size-4" aria-hidden />PDF indir</ButtonAnchor><ButtonLink variant="secondary" href={`/dogrula/${c.verifyCode}`}>Doğrulama sayfası</ButtonLink></div>}</li>)}</ul> : <Card><Empty title="Henüz belgen yok">Belgeler, etkinlik tamamlandığında ve devam koşulu sağlandığında tanımlanır.</Empty></Card>)}</Load>
    </>
  );
}

// ── Etkinlik genel bakışı ───────────────────────────────────────────────────
function Todo({ items }: { items: { href: string; text: ReactNode; show: boolean }[] }) {
  const open = items.filter((i) => i.show);
  return <Card title="Bekleyen işler" flush>{open.length ? <ul className="divide-y border-t">{open.map((i) => <li key={i.href}><Link href={i.href} className="flex min-h-14 items-center justify-between gap-4 px-5 py-3 no-underline hover:bg-surface-2"><span>{i.text}</span><ArrowRight className="size-4 shrink-0 text-link" aria-hidden /></Link></li>)}</ul> : <p className="flex items-center gap-2.5 px-5 pb-5 text-muted"><CircleCheck className="size-5 text-link" aria-hidden />Bekleyen iş yok.</p>}</Card>;
}

interface Session { id: string; title: string; startsAt: string; endsAt: string; location: string; status: string; isStaff: boolean; myAttendance: null | 'PRESENT' | 'LATE' | 'EXCUSED' | 'ABSENT'; staff: { userId: string }[] }
function NextSessions({ only }: { only?: (s: Session) => boolean }) {
  const { api, base } = useEvent();
  return <Load<Session[]> path={`${api}/trainings`} rows={3}>{(all) => { const next = all.filter((s) => s.status !== 'CANCELLED' && Date.parse(s.endsAt) > Date.now() && (!only || only(s))).slice(0, 4); return <Card title="Sıradaki oturumlar" flush>{next.length ? <ul className="divide-y border-t">{next.map((s) => { const live = Date.parse(s.startsAt) <= Date.now(); return <li key={s.id}><Link href={`${base}/egitimler/${s.id}`} className="flex min-h-16 items-center justify-between gap-4 px-5 py-3 no-underline hover:bg-surface-2"><span><span className="block font-semibold">{s.title}</span><span className="text-[13px] text-muted">{dateTime(s.startsAt)}–{time(s.endsAt)} · {s.location}</span></span>{s.myAttendance ? <AttendanceBadge status={s.myAttendance} /> : live && <Badge tone="solid">Şu anda</Badge>}</Link></li>; })}</ul> : <p className="px-5 pb-5 text-muted">Planlanmış oturum yok.</p>}</Card>; }}</Load>;
}

function OrganizerOverview() {
  const { api, base } = useEvent();
  const apps = useApi<{ total: number; progress: { reviewed: number; total: number } }>(`${api}/applications?pageSize=1`);
  const selection = useApi<{ quotas: { category: Category; capacity: number; confirmedCount: number }[]; announced: boolean }>(`${api}/selection`);
  const pay = useApi<{ rows: { durationStatus: string; status: string | null }[] }>(`${api}/payouts`);
  const jam = useApi<{ teams: { finalized: boolean; status: string | null; openTickets: number }[]; deadline: string }>(`${api}/jam`);
  const reports = useApi<{ status: string }[]>(`${api}/media-reports`);
  const budget = useApi<{ balanceKurus: number }>(`${api}/budget`);
  const p = apps.data?.progress;
  const waiting = pay.data?.rows.filter((r) => r.durationStatus === 'SUBMITTED').length ?? 0, unpaid = pay.data?.rows.filter((r) => r.status === 'PENDING_PAYMENT').length ?? 0;
  const toPublish = jam.data?.teams.filter((t) => t.status === 'PENDING_APPROVAL').length ?? 0, tickets = jam.data?.teams.reduce((n, t) => n + t.openTickets, 0) ?? 0, flagged = reports.data?.filter((r) => r.status === 'OPEN').length ?? 0;
  if (apps.isPending || selection.isPending) return <Skeleton rows={5} />;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Başvuru" value={p?.total ?? 0} note={p && !selection.data?.announced ? `${p.reviewed} adayı sen puanladın` : undefined} bar={p?.total && !selection.data?.announced ? (p.reviewed / p.total) * 100 : undefined} />
        {selection.data?.quotas.map((q) => <Stat key={q.category} label={`${LABELS.category[q.category]} kontenjanı`} value={`${q.confirmedCount} / ${q.capacity}`} bar={(q.confirmedCount / q.capacity) * 100} />)}
        {budget.data && <Stat label="Bütçe bakiyesi" value={money(budget.data.balanceKurus)} />}
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Todo items={[
          { href: `${base}/basvurular`, show: Boolean(p && p.total > p.reviewed && !selection.data?.announced), text: <><strong>{p && p.total - p.reviewed} aday</strong> senin puanını bekliyor</> }, { href: `${base}/hakedisler`, show: waiting > 0, text: <><strong>{waiting} eğitim süresi</strong> onay bekliyor</> }, { href: `${base}/hakedisler?durum=odeme`, show: unpaid > 0, text: <><strong>{unpaid} hakediş</strong> ödeme onayı bekliyor</> },
          { href: `${base}/oyunlar`, show: toPublish > 0, text: <><strong>{toPublish} oyun</strong> yayın onayı bekliyor</> }, { href: `${base}/destek`, show: tickets > 0, text: <><strong>{tickets} destek talebi</strong> açık</> }, { href: `${base}/medya`, show: flagged > 0, text: <><strong>{flagged} içerik</strong> bildirildi</> },
        ]} />
        <NextSessions />
      </div>
    </>
  );
}

function ParticipantOverview() {
  const { api, base } = useEvent();
  const team = useApi<{ team: { name: string } | null; deadline?: string; theme?: { revealed: boolean; title: string | null } | null; game?: { status: string; builds: { isFinal: boolean }[] } | null; tasks?: { status: string }[] }>(`${api}/team`);
  const mine = useApi<{ requiredPercent: number; rate: { percent: number | null; attended: number; total: number } | null }>(`${api}/attendance/mine`);
  const creative = useApi<{ deadline: string; defs: { values: string[] }[] }>(`${api}/creative/mine`);
  const missing = creative.data?.defs.reduce((n, d) => n + d.values.filter((v) => !v).length, 0) ?? 0;
  const t = team.data, final = t?.game?.builds.some((b) => b.isFinal), rate = mine.data?.rate;
  if (team.isPending || mine.isPending) return <Skeleton rows={5} />;
  return (
    <>
      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        {t?.team ? <Card title={t.team.name}><div className="space-y-4">{t.theme?.title && <p>Yarışma teması: <strong className="text-link">{t.theme.title}</strong></p>}{final ? <p className="flex items-center gap-2 font-semibold"><CircleCheck className="size-5 text-link" aria-hidden />Oyununuz jüriye kesinleşti.</p> : t.deadline && Date.parse(t.deadline) > Date.now() ? <><p className="text-sm text-muted">Teslim için kalan süre</p><Countdown small to={t.deadline} label="Teslim için kalan süre" /></> : null}<ButtonLink href={`${base}/takimim`}>Takım alanına git</ButtonLink></div></Card>
          : <Card title="Takımın"><p className="text-muted">Takımlar kampın sonunda sistem tarafından oluşturulur. Belli olunca bildirim alırsın.</p></Card>}
        <Card title="Devam durumum"><p className="text-4xl font-bold tabular">{rate?.percent === null || !rate ? '–' : `%${rate.percent.toLocaleString('tr-TR')}`}</p><p className="mt-1 mb-4 text-sm text-muted">{rate?.total ? `${rate.total} oturumun ${rate.attended} tanesine katıldın. Belge için en az %${mine.data!.requiredPercent} gerekiyor.` : 'Henüz tamamlanan oturum yok.'}</p><ButtonLink variant="secondary" href={`${base}/devamim`}>Ayrıntıları gör</ButtonLink></Card>
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Todo items={[{ href: `${base}/yaratici`, show: missing > 0 && Date.parse(creative.data!.deadline) > Date.now(), text: <><strong>{missing} yaratıcı girdi</strong> eksik, son tarih {creative.data && dateTime(creative.data.deadline)}</> }, { href: `${base}/takimim`, show: Boolean(t?.team && !final && t.deadline && Date.parse(t.deadline) > Date.now()), text: 'Jüriye gidecek sürümü kesinleştir' }]} />
        <NextSessions />
      </div>
    </>
  );
}

function JuryOverview() {
  const { api, base } = useEvent();
  return <Load<{ games: { evaluation: { status: string } | null }[] }> path={`${api}/jury/mine`} rows={2}>{({ games }) => { const done = games.filter((g) => g.evaluation?.status === 'SUBMITTED').length; return <Card title="Değerlendirmelerim"><p className="mb-1 text-4xl font-bold tabular">{done} / {games.length}</p><p className="mb-4 text-muted">{games.length === 0 ? 'Jüriye gönderilmiş oyun henüz yok.' : done === games.length ? 'Bütün oyunları değerlendirdin.' : 'Puanların diğer jüri üyelerine görünmez, gönderince kilitlenir.'}</p>{games.length > 0 && <ButtonLink href={`${base}/juri`}>{done === games.length ? 'Değerlendirmelerimi gör' : 'Değerlendirmeye başla'}</ButtonLink>}</Card>; }}</Load>;
}

export function EventOverview() {
  const event = useEvent();
  const isTrainer = event.can('duration.submit');
  return (
    <>
      <PageHead title={event.name} text={event.roles.map((r) => LABELS.role[r]).join(', ')} />
      {event.can('event.manage') && <OrganizerOverview />}{event.can('team.workspace') && <ParticipantOverview />}{event.can('jury.evaluate') && <JuryOverview />}{isTrainer && <TrainerOverview />}
    </>
  );
}
function TrainerOverview() {
  const { api, base } = useEvent();
  const me = useMe();
  return <Load<{ rows: { trainingId: string; training: string; startsAt: string; plannedMinutes: number; durationStatus: string }[]; totals: { totalKurus: number; paidKurus: number } }> path={`${api}/payouts/mine`}>{({ rows, totals }) => { const todo = rows.filter((r) => r.durationStatus === 'NOT_SUBMITTED' && Date.parse(r.startsAt) + r.plannedMinutes * 60_000 < Date.now()); return <><div className="grid gap-4 sm:grid-cols-3"><Stat label="Oturumlarım" value={rows.length} /><Stat label="Toplam hakediş" value={money(totals.totalKurus)} /><Stat label="Ödenen" value={money(totals.paidKurus)} /></div><div className="grid items-start gap-5 xl:grid-cols-2"><Todo items={todo.map((r) => ({ href: `${base}/hakedisim#${r.trainingId}`, show: true, text: <><strong>{r.training}</strong> için süre bildir</> }))} /><NextSessions only={(s) => s.staff.some((x) => x.userId === me.id)} /></div></>; }}</Load>;
}
