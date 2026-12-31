'use client';
import { LABELS } from '@gj/shared';
import { ExternalLink, FileText, Search, Star, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { cx } from '@/lib/cx';
import { dateTime, fileSize, number } from '@/lib/format';
import { useApi, useRefresh } from '@/lib/providers';
import type { ApplicationStatus, Category, Paged } from '@/lib/types';
import { Badge, Button, ButtonAnchor, ButtonLink, Card, Empty, Failure, FormError, PageHead, Pager, Select, Skeleton, Stat, Table, Textarea, toast, useSubmit } from '@/ui';
import { useEvent } from '../panel/context';
import { Load } from '../panel/query';
import { ApplicationBadge } from '../panel/status';

interface Row { id: string; fullName: string; studentNo: string; category: Category; classYear: number; gpa: number; department: string; status: ApplicationStatus; priorRejections: number; score: number | null; reviewedByMe: boolean; isPriority: boolean; bonus: number }
interface Review { id: string; reviewer: string; isMine: boolean; status: 'DRAFT' | 'SUBMITTED'; privateNote: string; scores: Record<string, number> }
interface Detail extends Row {
  email: string; phone: string; faculty: string; submittedAt: string; githubUsername: string | null; portfolioUrl: string | null; criteria: { id: string; name: string; weight: number; maxScore: number }[]; answers: { label: string; value: string | string[] | number }[];
  transcript: { name: string; sizeBytes: number } | null; history: { event: string; year: number; status: ApplicationStatus }[]; myReview: Review | null; otherReviews: Review[]; otherReviewCount: number;
}
type Github = { status: 'fresh' | 'stale' | 'unavailable' | 'not_found'; data?: { publicRepos: number; followers: number; repos: { name: string; description: string | null; language: string | null; stars: number; url: string }[] } };

function GithubBox({ id }: { id: string }) {
  const { api: base } = useEvent();
  const { data, isPending } = useApi<Github>(`${base}/applications/${id}/github`);
  if (isPending) return <div className="skeleton h-20" />;
  if (!data || data.status === 'unavailable' || data.status === 'stale') return <><p className="flex gap-2 rounded-[10px] bg-[var(--care-bg)] p-3 text-[13px] text-[var(--care-fg)]"><TriangleAlert className="size-4 shrink-0" aria-hidden />{data?.data ? 'GitHub şu an yanıt vermiyor; son başarılı çekimden kalan bilgiler gösteriliyor.' : 'GitHub şu an yanıt vermiyor. Değerlendirmeye devam edebilirsin, bilgi sonra tamamlanır.'}</p>{data?.data && <Repos data={data.data} />}</>;
  return data.data ? <Repos data={data.data} /> : <p className="text-sm text-muted">Bu kullanıcı adıyla GitHub profili bulunamadı.</p>;
}
const Repos = ({ data }: { data: NonNullable<Github['data']> }) => <div className="text-sm"><p className="mb-2 text-muted">{data.publicRepos} açık depo · {data.followers} takipçi</p><ul className="space-y-1.5">{data.repos.slice(0, 5).map((r) => <li key={r.name}><a href={r.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-link underline-offset-4 hover:underline">{r.name}</a>{r.language && <span className="text-muted"> · {r.language}</span>}{r.stars > 0 && <span className="text-muted"> · <Star className="inline size-3" aria-label="yıldız" /> {r.stars}</span>}{r.description && <span className="block text-[13px] text-muted">{r.description}</span>}</li>)}</ul></div>;

function ReviewForm({ d }: { d: Detail }) {
  const event = useEvent();
  const [scores, setScores] = useState<Record<string, number>>(d.myReview?.scores ?? {});
  const [note, setNote] = useState(d.myReview?.privateNote ?? '');
  const form = useSubmit();
  const refresh = useRefresh();
  const total = d.criteria.reduce((n, c) => n + ((scores[c.id] ?? 0) / c.maxScore) * c.weight, 0);
  const save = (submit: boolean) => form.run(() => api(`${event.api}/applications/${d.id}/review`, { method: 'PUT', body: { scores, privateNote: note, submit } })).then((ok) => { if (ok) { toast(submit ? 'Puan onaylandı' : 'Taslak kaydedildi'); void refresh(`${event.api}/applications`, `${event.api}/selection`); } });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(true); }}>
      <div className="flex items-baseline justify-between"><h3 className="font-bold">Puanım</h3><span className="text-xl font-bold tabular">{number(total)}<span className="text-sm font-normal text-muted"> / 100</span></span></div>
      {d.criteria.map((c) => <div key={c.id}><div className="mb-1 flex justify-between text-sm"><label htmlFor={c.id}>{c.name} <span className="text-muted">%{c.weight}</span></label><output className="font-bold tabular">{scores[c.id] ?? '–'} / {c.maxScore}</output></div><input id={c.id} type="range" min={0} max={c.maxScore} step={1} value={scores[c.id] ?? 0} aria-valuetext={scores[c.id] === undefined ? 'Puan verilmedi' : String(scores[c.id])} onChange={(e) => setScores({ ...scores, [c.id]: Number(e.target.value) })} onClick={(e) => setScores((x) => ({ ...x, [c.id]: Number((e.target as HTMLInputElement).value) }))} className="h-8 w-full" />{form.fields[`scores.${c.id}`] && <p role="alert" className="text-[13px] font-medium text-danger">{form.fields[`scores.${c.id}`]}</p>}</div>)}
      <Textarea label="Özel not" hint="Yalnızca organizatörler görür." rows={3} maxLength={3000} value={note} onChange={(e) => setNote(e.target.value)} />
      <FormError>{form.error}</FormError><div className="grid grid-cols-2 gap-2.5"><Button variant="secondary" pending={form.pending} onClick={() => void save(false)}>Taslak kaydet</Button><Button type="submit" pending={form.pending}>Puanı onayla</Button></div>
    </form>
  );
}

function Panel({ id }: { id: string }) {
  const event = useEvent();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (matchMedia('(max-width: 1279px)').matches) box.current?.scrollIntoView({ block: 'start' }); }, [id]);
  return (
    <div ref={box} className="scroll-mt-20 rounded-2xl border bg-surface p-5 xl:sticky xl:top-20 xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto">
      <Load<Detail> path={`${event.api}/applications/${id}`} rows={6}>{(d) => (
        <div className="space-y-6">
          <div className="flex items-start justify-between gap-3"><div><h2 className="text-xl font-bold">{d.fullName}</h2><p className="text-sm text-muted">{d.department} · {d.classYear}. sınıf · GNO {number(d.gpa, 2)}</p><p className="mt-1 text-[13px] text-muted">{d.email} · {d.phone}</p></div><ApplicationBadge status={d.status} /></div>
          <div className="flex flex-wrap gap-2">{d.transcript ? <ButtonAnchor size="sm" href={`/api/v1${event.api}/applications/${d.id}/transcript`} target="_blank"><FileText className="size-4" aria-hidden />Transkript <span className="font-normal text-muted">{fileSize(d.transcript.sizeBytes)}</span></ButtonAnchor> : <Badge>Transkript saklama süresi doldu</Badge>}{d.portfolioUrl && <ButtonAnchor size="sm" href={d.portfolioUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-4" aria-hidden />Portfolyo</ButtonAnchor>}</div>
          {d.history.length > 0 && <p className="rounded-[10px] bg-[var(--care-bg)] p-3 text-[13px] text-[var(--care-fg)]">Önceki başvuruları: {d.history.map((h) => `${h.event} (${LABELS.application[h.status].toLocaleLowerCase('tr')})`).join(', ')}. Öncelik puanı: +{d.bonus}</p>}
          {d.answers.length > 0 && <dl className="space-y-3 text-sm">{d.answers.map((a) => <div key={a.label}><dt className="text-muted">{a.label}</dt><dd>{Array.isArray(a.value) ? a.value.join(', ') : a.value}</dd></div>)}</dl>}
          {d.githubUsername && <section><h3 className="mb-2 font-bold">GitHub · {d.githubUsername}</h3><GithubBox id={d.id} /></section>}
          {['SUBMITTED', 'SELECTED', 'WAITLISTED', 'REJECTED'].includes(d.status) && !event.archived && <ReviewForm key={d.id} d={d} />}
          {d.otherReviewCount > 0 && <section><h3 className="mb-2 font-bold">Diğer organizatörler</h3>{d.otherReviews.length ? <ul className="space-y-2 text-sm">{d.otherReviews.map((r) => <li key={r.id} className="rounded-[10px] border p-3"><div className="flex justify-between font-semibold"><span>{r.reviewer}</span><span className="tabular">{number(d.criteria.reduce((n, c) => n + ((r.scores[c.id] ?? 0) / c.maxScore) * c.weight, 0))}</span></div>{r.privateNote && <p className="mt-1 text-muted">{r.privateNote}</p>}</li>)}</ul> : <p className="text-sm text-muted">{d.otherReviewCount} değerlendirme var. Etkilenmemen için puanını onayladıktan sonra görünür.</p>}</section>}
          <p className="text-xs text-muted">Başvuru: {dateTime(d.submittedAt)}</p>
        </div>
      )}</Load>
    </div>
  );
}

export function ApplicationsPage() {
  const event = useEvent();
  const [filter, setFilter] = useState({ q: '', category: '', classYear: '', status: '', sort: 'score', priority: false, priorRejected: false, unreviewedByMe: false, page: 1 });
  const [text, setText] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const patch = (p: Partial<typeof filter>) => setFilter((f) => ({ ...f, page: 1, ...p }));
  useEffect(() => { const t = setTimeout(() => setFilter((f) => (f.q === text ? f : { ...f, page: 1, q: text })), 300); return () => clearTimeout(t); }, [text]);
  const query = new URLSearchParams(Object.entries(filter).filter(([, v]) => v !== '' && v !== false).map(([k, v]) => [k, String(v)]));
  const list = useApi<Paged<Row> & { progress: { reviewed: number; total: number } }>(`${event.api}/applications?${query}`);
  const selection = useApi<{ quotas: { category: Category; capacity: number }[]; rows: { category: Category; list: string }[] }>(`${event.api}/selection`);
  const [last, setLast] = useState(list.data);
  useEffect(() => { if (list.data) setLast(list.data); }, [list.data]);
  const data = list.data ?? last; // süzgeç değişirken tablo kaybolmaz
  const toggle = (key: 'priority' | 'priorRejected' | 'unreviewedByMe', label: string) => <Button variant={filter[key] ? 'primary' : 'secondary'} aria-pressed={filter[key]} onClick={() => patch({ [key]: !filter[key] })}>{label}</Button>;
  return (
    <>
      <PageHead title="Başvurular" text="Her aday bağımsız puanlanır; liste ortalama ağırlıklı puana göre sıralanır." actions={<><ButtonAnchor href={`/api/v1${event.api}/reports/export/basvuru?format=xlsx`}>Excel’e aktar</ButtonAnchor><ButtonLink href={`${event.base}/secim`}>Seçim listesi</ButtonLink></>} />
      <div className="grid gap-4 sm:grid-cols-3">{(!selection.data || !data) ? [0, 1, 2].map((i) => <Stat key={i} label="Yükleniyor" value="…" bar={0} />) : <>{selection.data.quotas.map((q) => { const n = selection.data!.rows.filter((r) => r.category === q.category && r.list === 'PRIMARY').length; return <Stat key={q.category} label={`${LABELS.category[q.category]} · asil`} value={`${n} / ${q.capacity}`} bar={(n / q.capacity) * 100} />; })}<Stat label="Puanlamam" value={`${data.progress.reviewed} / ${data.progress.total}`} bar={(data.progress.reviewed / Math.max(1, data.progress.total)) * 100} /></>}</div>
      <div className="flex flex-wrap items-end gap-2.5">
        <label className="relative min-w-60 flex-1"><span className="sr-only">Ad veya öğrenci numarası ara</span><Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden /><input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ad veya öğrenci numarası ara" className="min-h-11 w-full rounded-[10px] border border-input bg-surface pr-3 pl-10 text-sm" /></label>
        <Select label="Kategori" placeholder="Tümü" value={filter.category} onChange={(e) => patch({ category: e.target.value })} options={[{ value: 'PROGRAMMER', label: 'Programcı' }, { value: 'DESIGNER', label: 'Tasarımcı' }]} /><Select label="Sınıf" placeholder="Tümü" value={filter.classYear} onChange={(e) => patch({ classYear: e.target.value })} options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: `${n}. sınıf` }))} />
        <Select label="Durum" placeholder="Tümü" value={filter.status} onChange={(e) => patch({ status: e.target.value })} options={Object.entries(LABELS.application).map(([value, label]) => ({ value, label }))} /><Select label="Sıralama" value={filter.sort} onChange={(e) => patch({ sort: e.target.value })} options={[{ value: 'score', label: 'Puan' }, { value: 'gpa', label: 'Not ortalaması' }, { value: 'name', label: 'Ad' }, { value: 'submitted', label: 'Başvuru tarihi' }]} />
        {toggle('unreviewedByMe', 'Puanlamadıklarım')}{toggle('priority', 'Öncelikli sınıflar')}{toggle('priorRejected', 'Önceki yıl reddedilenler')}
      </div>
      <div className={cx('grid items-start gap-5', open && 'xl:grid-cols-[1fr_400px]')}>
        <div className="min-w-0">{list.error ? <Failure error={list.error} onRetry={() => void list.refetch()} /> : !data ? <Skeleton rows={8} /> : (
          <Card flush>
            {data.items.length ? <Table label="Adaylar" head={['Aday', 'Kategori', 'Bölüm ve sınıf', 'GNO', 'Puan', 'İşaretler', 'Durum']}>{data.items.map((r) => (
              <tr key={r.id} className={cx('cursor-pointer hover:bg-surface-2', open === r.id && 'bg-surface-2')} onClick={() => setOpen(r.id)}>
                <td><button type="button" aria-expanded={open === r.id} className="text-left font-semibold underline-offset-4 hover:underline">{r.fullName}</button><span className="block text-xs text-muted tabular">{r.studentNo}</span></td><td>{LABELS.category[r.category]}</td><td>{r.department} · {r.classYear}</td><td className="tabular">{number(r.gpa, 2)}</td><td className="font-bold tabular">{r.score === null ? <span className="font-normal text-muted">Yok</span> : number(r.score)}</td>
                <td><span className="flex flex-wrap gap-1.5">{r.isPriority && <Badge tone="good">Öncelikli sınıf</Badge>}{r.priorRejections > 0 && <Badge tone="care">Yeniden başvuru</Badge>}{r.reviewedByMe && <Badge>Puanladım</Badge>}</span></td><td><ApplicationBadge status={r.status} /></td>
              </tr>))}</Table> : <Empty title="Bu süzgece uyan aday yok">Süzgeçleri azaltmayı dene.</Empty>}
            <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={(page) => patch({ page })} />
          </Card>)}</div>
        {open && <Panel id={open} />}
      </div>
    </>
  );
}
