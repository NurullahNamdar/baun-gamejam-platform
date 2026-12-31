'use client';
import { LABELS, type EventSettings, type PhaseType } from '@gj/shared';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { fromLocalInput, toLocalInput } from '@/lib/format';
import { useRefresh } from '@/lib/providers';
import type { EventDetail } from '@/lib/types';
import { Badge, Button, Card, Check, Confirm, FormError, Input, PageHead, Tabs, Textarea, toast, useSubmit } from '@/ui';
import { useEvent } from '../panel/context';
import { Load } from '../panel/query';
import { RowEditor } from './rows';

const PHASES: PhaseType[] = ['APPLICATION', 'TRAINING', 'JAM', 'RESULTS'];

function Info({ d, reload }: { d: EventDetail; reload: () => void }) {
  const event = useEvent(), info = useSubmit(), phases = useSubmit(), quotas = useSubmit();
  return (
    <>
      <Card title="Tanıtım bilgileri"><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void info.run(() => api(event.api, { method: 'PATCH', body: { name: f.get('name'), year: Number(f.get('year')), location: f.get('location'), contactEmail: f.get('contactEmail'), summary: f.get('summary'), descriptionMd: f.get('descriptionMd'), rulesMd: f.get('rulesMd') } })).then((ok) => { if (ok) { toast('Kaydedildi'); reload(); } }); }}><fieldset disabled={event.archived} className="space-y-4"><div className="grid gap-4 sm:grid-cols-[2fr_1fr]"><Input label="Etkinlik adı" name="name" required defaultValue={d.name} error={info.fields.name} /><Input label="Yıl" name="year" type="number" required defaultValue={d.year} /></div><div className="grid gap-4 sm:grid-cols-2"><Input label="Yer" name="location" defaultValue={d.location} /><Input label="İletişim e-postası" name="contactEmail" type="email" defaultValue={d.contactEmail} error={info.fields.contactEmail} /></div><Textarea label="Kısa tanıtım" name="summary" rows={2} maxLength={300} defaultValue={d.summary} hint="Ana sayfada büyük başlığın altında görünür." /><Textarea label="Açıklama" name="descriptionMd" rows={5} defaultValue={d.descriptionMd} /><Textarea label="Kurallar" name="rulesMd" rows={6} defaultValue={d.rulesMd} hint="Satır başına - koyarak liste yapabilirsin." /></fieldset><FormError>{info.error}</FormError>{!event.archived && <Button type="submit" pending={info.pending}>Kaydet</Button>}</form></Card>
      <div className="grid items-start gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Card title="Aşama tarihleri"><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void phases.run(() => api(`${event.api}/phases`, { method: 'PUT', body: { phases: PHASES.map((type) => ({ type, startsAt: fromLocalInput(String(f.get(`${type}.a`))), endsAt: fromLocalInput(String(f.get(`${type}.b`))) })) } })).then((ok) => { if (ok) { toast('Tarihler kaydedildi'); reload(); } }); }}><fieldset disabled={event.archived} className="space-y-4">{PHASES.map((type) => { const p = d.phases.find((x) => x.type === type); return <div key={type} className="grid items-end gap-3 sm:grid-cols-[130px_1fr_1fr]"><p className="font-semibold sm:pb-3">{LABELS.phase[type]}</p><Input label="Başlangıç" name={`${type}.a`} type="datetime-local" required defaultValue={p && toLocalInput(p.startsAt)} /><Input label="Bitiş" name={`${type}.b`} type="datetime-local" required defaultValue={p && toLocalInput(p.endsAt)} error={phases.fields[type]} /></div>; })}</fieldset><FormError>{phases.error}</FormError>{!event.archived && <Button type="submit" pending={phases.pending}>Tarihleri kaydet</Button>}</form></Card>
        <Card title="Kontenjan"><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void quotas.run(() => api(`${event.api}/quotas`, { method: 'PUT', body: { PROGRAMMER: Number(f.get('PROGRAMMER')), DESIGNER: Number(f.get('DESIGNER')) } })).then((ok) => { if (ok) { toast('Kontenjan kaydedildi'); reload(); } }); }}><fieldset disabled={event.archived} className="space-y-4">{(['PROGRAMMER', 'DESIGNER'] as const).map((c) => { const q = d.quotas.find((x) => x.category === c); return <Input key={c} label={LABELS.category[c]} name={c} type="number" min={q?.confirmedCount ?? 0} max={500} required defaultValue={q?.capacity ?? 0} hint={`${q?.confirmedCount ?? 0} kişi katılımını onayladı; bunun altına inilemez.`} />; })}</fieldset><FormError>{quotas.error}</FormError>{!event.archived && <Button type="submit" pending={quotas.pending}>Kaydet</Button>}</form></Card>
      </div>
      <RowEditor<{ question: string; answerMd: string }> title="Sık sorulanlar" initial={d.faq.length ? d.faq.map(({ question, answerMd }) => ({ question, answerMd })) : [{ question: '', answerMd: '' }]} blank={{ question: '', answerMd: '' }} save={(items) => api(`${event.api}/faq`, { method: 'PUT', body: { items } }).then(reload)} row={(r, set) => <><Input className="sm:col-span-2" label="Soru" required value={r.question} onChange={(e) => set({ question: e.target.value })} /><Textarea className="sm:col-span-3" label="Cevap" required rows={2} value={r.answerMd} onChange={(e) => set({ answerMd: e.target.value })} /></>} />
    </>
  );
}

/** Eşik ve kuralların tamamı: her alan EventSettings şemasından gelir, sunucu aynı şemayla doğrular. */
function Rules({ d, reload }: { d: EventDetail; reload: () => void }) {
  const event = useEvent(), form = useSubmit();
  const [s, setS] = useState<EventSettings>(d.settings);
  const set = <K extends keyof Omit<EventSettings, 'schemaVersion'>>(key: K, patch: Partial<EventSettings[K]>) => setS({ ...s, [key]: { ...(s[key] as object), ...patch } });
  const num = (label: string, value: number, on: (n: number) => void, extra: { min?: number; max?: number; step?: number; hint?: string } = {}) => <Input label={label} type="number" required min={0} {...extra} value={Number.isNaN(value) ? '' : value} onChange={(e) => on(e.target.value === '' ? NaN : Number(e.target.value))} />;
  const at = (label: string, value: string, on: (v: string) => void, hint?: string) => <Input label={label} type="datetime-local" required hint={hint} value={value ? toLocalInput(value) : ''} onChange={(e) => on(fromLocalInput(e.target.value))} />;
  const list = (values: (string | number)[]) => values.join(', ');
  const group = (title: string, children: ReactNode) => <Card title={title}><div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">{children}</div></Card>;
  const { application: a, selection: sel, attendance: att, teams: t, jam: j, results: r, voting: v, storage: st, retention: ret } = s;
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void form.run(() => api(`${event.api}/settings`, { method: 'PUT', body: s })).then((ok) => { if (ok) { toast('Kurallar kaydedildi'); reload(); } }); }}>
      <fieldset disabled={event.archived} className="space-y-5">
        {group('Başvuru', <><Input label="İzinli e-posta alan adları" required defaultValue={list(a.allowedEmailDomains)} onBlur={(e) => set('application', { allowedEmailDomains: e.target.value.split(/[,\s]+/).filter(Boolean) })} hint="Virgülle ayır." />{num('Transkript en fazla (MB)', a.transcriptMaxMb, (n) => set('application', { transcriptMaxMb: n }), { min: 1, max: 10 })}<Check label="E-posta öğrenci numarasıyla eşleşmeli" checked={a.emailMustMatchStudentNo} onChange={(e) => set('application', { emailMustMatchStudentNo: e.target.checked })} /></>)}
        {group('Seçim ve davet', <><Input label="Öncelikli sınıflar" defaultValue={list(sel.priorityClassYears)} onBlur={(e) => set('selection', { priorityClassYears: e.target.value.split(/[,\s]+/).filter(Boolean).map(Number) })} hint="Örneğin 2, 3" />{num('Öncelikli sınıf ek puanı', sel.priorityClassBonus, (n) => set('selection', { priorityClassBonus: n }), { max: 50, step: 0.5 })}{num('Önceki ret ek puanı', sel.priorRejectionBonus, (n) => set('selection', { priorRejectionBonus: n }), { max: 50, step: 0.5 })}{num('Davet yanıt süresi (saat)', sel.invitationResponseHours, (n) => set('selection', { invitationResponseHours: n }), { min: 1, max: 720 })}<Check label="Boşalan yere sıradaki yedeği kendiliğinden davet et" checked={sel.autoInviteWaitlist} onChange={(e) => set('selection', { autoInviteWaitlist: e.target.checked })} /></>)}
        {group('Yoklama', <>{num('Belge için en az devam (%)', att.requiredPercent, (n) => set('attendance', { requiredPercent: n }), { max: 100 })}{num('Uyarı sınırı (%)', att.warnBelowPercent, (n) => set('attendance', { warnBelowPercent: n }), { max: 100 })}{num('Geç sayılma (dakika)', att.lateAfterMinutes, (n) => set('attendance', { lateAfterMinutes: n }), { max: 240 })}{num('QR kod ömrü (saniye)', att.qrRotateSeconds, (n) => set('attendance', { qrRotateSeconds: n }), { min: 10, max: 300 })}<Check label="Mazeretli oturum katılım sayılsın" checked={att.excusedCountsAsPresent} onChange={(e) => set('attendance', { excusedCountsAsPresent: e.target.checked })} /></>)}
        {group('Takım kuralları', <>{num('Takım sayısı', t.teamCount, (n) => set('teams', { teamCount: n }), { min: 1, max: 100 })}{num('Takım başına programcı', t.composition.PROGRAMMER, (n) => set('teams', { composition: { ...t.composition, PROGRAMMER: n } }), { max: 20 })}{num('Takım başına tasarımcı', t.composition.DESIGNER, (n) => set('teams', { composition: { ...t.composition, DESIGNER: n } }), { max: 20 })}<Check label="Takımları seçim puanına göre dengele" checked={t.balanceByScore} onChange={(e) => set('teams', { balanceByScore: e.target.checked })} /></>)}
        {group('Jam ve teslim', <>{at('Oyun teslimi son tarihi', j.submissionDeadline, (x) => set('jam', { submissionDeadline: x }))}{at('Yaratıcı girdi son tarihi', j.creativeDeadline, (x) => set('jam', { creativeDeadline: x }))}{num('Oyun paketi en fazla (MB)', j.buildMaxMb, (n) => set('jam', { buildMaxMb: n }), { min: 1, max: 200 })}</>)}
        {group('Sonuç ve halk oylaması', <>{at('Sonuçların açıklanması', r.publishAt, (x) => set('results', { publishAt: x }), 'Bu saatte kendiliğinden yayınlanır.')}{at('Oylama başlangıcı', v.opensAt, (x) => set('voting', { opensAt: x }))}{at('Oylama bitişi', v.closesAt, (x) => set('voting', { closesAt: x }))}<Check label="Halk oylaması açık" checked={v.enabled} onChange={(e) => set('voting', { enabled: e.target.checked })} /><Check label="Eşitlikte en ağırlıklı kriter belirleyici" checked={r.tieBreakers.includes('TOP_CRITERION')} onChange={(e) => set('results', { tieBreakers: [...(e.target.checked ? ['TOP_CRITERION' as const] : []), ...r.tieBreakers.filter((x) => x !== 'TOP_CRITERION')] })} /><Check label="Hâlâ eşitse erken teslim öne geçer" checked={r.tieBreakers.includes('EARLIER_SUBMISSION')} onChange={(e) => set('results', { tieBreakers: [...r.tieBreakers.filter((x) => x !== 'EARLIER_SUBMISSION'), ...(e.target.checked ? ['EARLIER_SUBMISSION' as const] : [])] })} /></>)}
        {group('Depolama ve saklama', <>{num('Kişi başına kota (MB)', st.userQuotaMb, (n) => set('storage', { userQuotaMb: n }), { min: 1 })}{num('Takım oyun kotası (MB)', st.teamQuotaMb, (n) => set('storage', { teamQuotaMb: n }), { min: 1 })}{num('Transkript saklama (gün)', ret.transcriptDays, (n) => set('retention', { transcriptDays: n }), { hint: 'Sonuçlardan sonra bu kadar gün geçince silinir.' })}</>)}
      </fieldset>
      <FormError>{form.error && [form.error, ...Object.values(form.fields)].join(' ')}</FormError>{!event.archived && <Button type="submit" size="lg" pending={form.pending}>Kuralları kaydet</Button>}
    </form>
  );
}

export function SettingsPage() {
  const event = useEvent(), refresh = useRefresh(), router = useRouter();
  const [tab, setTab] = useState<'info' | 'rules'>('info');
  const reload = () => { void refresh(event.api); };
  return (
    <Load<EventDetail> path={event.api} rows={8}>{(d) => (
      <>
        <PageHead title="Etkinlik ayarları" text="Hiçbir kural kodda sabit değildir; buradan değişir ve yalnızca bu etkinliği etkiler." actions={<><Badge tone={d.status === 'PUBLISHED' ? 'good' : d.status === 'ARCHIVED' ? 'corp' : 'calm'}>{LABELS.eventStatus[d.status]}</Badge>
          {d.status === 'DRAFT' && <Confirm title="Etkinlik yayınlansın mı?" text="Etkinlik sayfası herkese açılır ve taslak tema yayına girer." action="Yayınla" done="Etkinlik yayında" onConfirm={async () => { await api(`${event.api}/publish`, { method: 'POST' }); reload(); router.refresh(); }} trigger={(o) => <Button onClick={o}>Yayınla</Button>} />}
          {d.status === 'PUBLISHED' && <Confirm title="Etkinlik arşivlensin mi?" text="Bütün kayıtlar salt okunur olur ve görsel tema dondurulur. Arşivleme geri alınamaz." action="Arşivle" done="Etkinlik arşivlendi" onConfirm={async () => { await api(`${event.api}/archive`, { method: 'POST' }); reload(); router.refresh(); }} trigger={(o) => <Button variant="secondary" onClick={o}>Arşivle</Button>} />}</>} />
        <Tabs label="Bölüm" value={tab} onChange={setTab} items={[{ value: 'info', label: 'Bilgi ve tarihler' }, { value: 'rules', label: 'Kurallar ve eşikler' }]} />{tab === 'info' ? <Info key={d.id} d={d} reload={reload} /> : <Rules key={d.id} d={d} reload={reload} />}
      </>
    )}</Load>
  );
}
