'use client';
import { Download, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { cx } from '@/lib/cx';
import { dateTime, number } from '@/lib/format';
import { useRefresh } from '@/lib/providers';
import { Badge, Bar, Button, ButtonAnchor, Card, Confirm, Empty, FormError, PageHead, Select, Table, Textarea, toast, useSubmit } from '@/ui';
import { Cover } from '../site/cards';
import { Player } from '../site/play';
import { useEvent } from '../panel/context';
import { Load } from '../panel/query';

interface Criterion { id: string; name: string; minScore: number; maxScore: number; weight: number }
interface JuryGame { id: string; title: string; team: string; coverFileId: string | null; buildId: string; playUrl: string | null; downloadUrl: string | null; evaluation: { status: 'DRAFT' | 'SUBMITTED'; feedback: string; submittedAt: string | null; scores: Record<string, number> } | null }

function Evaluate({ game, criteria }: { game: JuryGame; criteria: Criterion[] }) {
  const event = useEvent(), form = useSubmit(), refresh = useRefresh();
  const locked = game.evaluation?.status === 'SUBMITTED' || event.archived;
  const [scores, setScores] = useState<Record<string, number>>(game.evaluation?.scores ?? {}), [feedback, setFeedback] = useState(game.evaluation?.feedback ?? '');
  const total = criteria.reduce((n, c) => n + (((scores[c.id] ?? c.minScore) - c.minScore) / (c.maxScore - c.minScore)) * c.weight, 0);
  const send = (submit: boolean) => api(`${event.api}/jury/mine/${game.id}`, { method: 'PUT', body: { scores, feedback, submit } }).then(() => { toast(submit ? 'Değerlendirme gönderildi' : 'Taslak kaydedildi'); void refresh(`${event.api}/jury`); });
  const missing = criteria.some((c) => scores[c.id] === undefined);
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[1.5fr_1fr]">
      <div className="space-y-4">{game.playUrl ? <Player key={game.id} url={game.playUrl} title={game.title} coverId={game.coverFileId} /> : <Cover id={game.coverFileId} className="rounded-[20px] border" />}<div className="flex flex-wrap gap-2.5"><ButtonAnchor href={`/api/v1/builds/${game.buildId}/download`}><Download className="size-4" aria-hidden />Sürümü indir</ButtonAnchor>{game.downloadUrl && <ButtonAnchor href={game.downloadUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-4" aria-hidden />İndirme sayfası</ButtonAnchor>}</div></div>
      <Card title={game.title} actions={locked ? <Badge tone="solid">Gönderildi, kilitli</Badge> : <span className="text-xl font-bold tabular">{number(total)}</span>}>
        <div className="space-y-4"><p className="-mt-2 text-sm text-muted">{game.team}{locked && ` · ${number(total)} puan`}</p>
          {criteria.map((c) => <div key={c.id}><div className="mb-1 flex justify-between text-sm"><label htmlFor={`${game.id}${c.id}`}>{c.name} <span className="text-muted">%{c.weight}</span></label><output className="font-bold tabular">{scores[c.id] ?? '–'} / {c.maxScore}</output></div><input id={`${game.id}${c.id}`} type="range" min={c.minScore} max={c.maxScore} step={0.5} disabled={locked} value={scores[c.id] ?? c.minScore} onChange={(e) => setScores({ ...scores, [c.id]: Number(e.target.value) })} onClick={(e) => setScores((x) => ({ ...x, [c.id]: Number((e.target as HTMLInputElement).value) }))} className="h-8 w-full" />{form.fields[`scores.${c.id}`] && <p role="alert" className="text-[13px] text-danger">{form.fields[`scores.${c.id}`]}</p>}</div>)}
          <Textarea label="Yazılı geri bildirim" rows={5} disabled={locked} value={feedback} onChange={(e) => setFeedback(e.target.value)} hint="Sonuçlar açıklandıktan sonra yalnızca takım görür." /><FormError>{form.error}</FormError>
          {!locked && <div className="grid grid-cols-2 gap-2.5"><Button variant="secondary" pending={form.pending} onClick={() => void form.run(() => send(false))}>Taslak kaydet</Button><Confirm title="Değerlendirme gönderilsin mi?" text={`${game.title} için ${number(total)} puan veriyorsun. Gönderdikten sonra değiştirilemez.`} action="Gönder" onConfirm={() => send(true)} trigger={(o) => <Button disabled={missing} title={missing ? 'Önce bütün kriterlere puan ver' : undefined} onClick={o}>Gönder</Button>} /></div>}
        </div>
      </Card>
    </div>
  );
}

export function JuryPage() {
  const event = useEvent();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Load<{ criteria: Criterion[]; games: JuryGame[] }> path={`${event.api}/jury/mine`} rows={6}>{(d) => { const done = d.games.filter((g) => g.evaluation?.status === 'SUBMITTED').length, game = d.games.find((g) => g.id === open) ?? d.games.find((g) => g.evaluation?.status !== 'SUBMITTED') ?? d.games[0]; return (
      <>
        <PageHead title="Değerlendirmelerim" text="Puanların diğer jüri üyelerine görünmez. Gönderdiğin değerlendirme kilitlenir." />
        {!game ? <Card><Empty title="Değerlendirilecek oyun yok">Takımlar sürümünü kesinleştirdiğinde oyunlar burada görünür.</Empty></Card> : <>
          <div className="space-y-2"><div className="flex justify-between text-sm"><span>İlerleme</span><strong className="tabular">{done} / {d.games.length}</strong></div><Bar percent={(done / d.games.length) * 100} label="Değerlendirme ilerlemesi" /></div>
          <ul className="flex gap-3 overflow-x-auto pb-1">{d.games.map((g) => <li key={g.id}><button type="button" aria-pressed={g.id === game.id} onClick={() => setOpen(g.id)} className={cx('w-48 overflow-hidden rounded-xl border-2 bg-surface text-left', g.id === game.id ? 'border-link' : 'border-border')}><Cover id={g.coverFileId} /><span className="block p-3"><span className="block truncate font-bold">{g.title}</span><Badge tone={g.evaluation?.status === 'SUBMITTED' ? 'good' : g.evaluation ? 'care' : 'calm'}>{g.evaluation?.status === 'SUBMITTED' ? 'Gönderildi' : g.evaluation ? 'Taslak' : 'Bekliyor'}</Badge></span></button></li>)}</ul>
          <Evaluate key={game.id} game={game} criteria={d.criteria} /></>}
      </>
    ); }}</Load>
  );
}

interface Results { publishAt: string; published: boolean; criteria: Criterion[]; jury: { id: string; fullName: string; done: number; missing: string[] }[]; games: { id: string; title: string; team: string; place: number | null; score: number | null; note: string; votes: number; suspiciousVotes: number; evaluations: { jury: string; score: number; feedback: string }[] }[]; awards: { id: string; name: string; source: 'JURY' | 'PUBLIC_VOTE' | 'MANUAL'; places: number; winners: { id: string; place: number; score: number | null; note: string; title: string; team: string }[] }[] }
export function ResultsPage() {
  const event = useEvent(), manual = useSubmit(), refresh = useRefresh();
  const reload = () => { void refresh(`${event.api}/results`); };
  return (
    <Load<Results> path={`${event.api}/results`} rows={8}>{(d) => { const locked = d.published || event.archived; return (
      <>
        <PageHead title="Jüri ve sonuçlar" text={d.published ? `Sonuçlar ${dateTime(d.publishAt)} saatinde açıklandı.` : `Sonuçlar ${dateTime(d.publishAt)} saatinde kendiliğinden açıklanır; o zamana kadar yalnızca organizatörler görür.`} actions={<><ButtonAnchor href={`/api/v1${event.api}/reports/export/degerlendirme?format=pdf`}>PDF rapor</ButtonAnchor>{!locked && <Confirm title="Ödüller hesaplansın mı?" text="Jüri ve halk oylaması kategorileri güncel puanlarla yeniden hesaplanır. Elle atanan ödüllere dokunulmaz." action="Hesapla" done="Ödüller hesaplandı" onConfirm={async () => { await api(`${event.api}/results/compute`, { method: 'POST' }); reload(); }} trigger={(o) => <Button onClick={o}>Ödülleri hesapla</Button>} />}</>} />
        <div className="grid items-start gap-5 xl:grid-cols-[1.6fr_1fr]">
          <Card title="Sıralama" flush>{d.games.length ? <Table label="Sıralama" head={['Sıra', 'Oyun', 'Jüri puanı', 'Halk oyu', 'Değerlendirmeler']}>{[...d.games].sort((a, b) => (a.place ?? 99) - (b.place ?? 99)).map((g) => <tr key={g.id}><td className="font-pixel text-2xl">{g.place ?? '–'}</td><td><span className="font-semibold">{g.title}</span><span className="block text-xs text-muted">{g.team}{g.note && ` · ${g.note}`}</span></td><td className="font-bold tabular">{g.score === null ? '–' : number(g.score, 2)}</td><td className="tabular">{g.votes - g.suspiciousVotes}{g.suspiciousVotes > 0 && <span className="block text-xs text-muted">{g.suspiciousVotes} şüpheli oy sayılmadı</span>}</td><td><details><summary className="text-sm text-link">{g.evaluations.length} değerlendirme</summary><ul className="mt-2 max-w-md space-y-2 text-sm whitespace-normal">{g.evaluations.map((e, i) => <li key={i}><strong>{e.jury}: {number(e.score, 2)}</strong>{e.feedback && <span className="block text-muted">{e.feedback}</span>}</li>)}</ul></details></td></tr>)}</Table> : <Empty title="Kesinleşmiş oyun yok" />}</Card>
          <Card title="Jüri ilerlemesi"><ul className="space-y-4">{d.jury.map((j) => <li key={j.id}><div className="mb-1.5 flex justify-between text-sm"><strong>{j.fullName}</strong><span className="tabular">{j.done} / {d.games.length}</span></div><Bar percent={d.games.length ? (j.done / d.games.length) * 100 : 0} label={`${j.fullName} ilerlemesi`} />{j.missing.length > 0 && j.done > 0 && <p className="mt-1 text-xs text-muted">Kalan: {j.missing.join(', ')}</p>}</li>)}{!d.jury.length && <li className="text-muted">Jüri atanmadı.</li>}</ul></Card>
        </div>
        <Card title="Ödüller"><ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{d.awards.map((a) => <li key={a.id} className="rounded-xl border p-4"><p className="font-bold">{a.name}</p><p className="mb-3 text-[13px] text-muted">{{ JURY: 'Jüri puanı', PUBLIC_VOTE: 'Halk oylaması', MANUAL: 'Organizatör kararı' }[a.source]}</p><ol className="space-y-1.5 text-sm">{a.winners.map((w) => <li key={w.id}><strong>{a.places > 1 && `${w.place}. `}{w.title}</strong> · {w.team}{w.score !== null && <span className="text-muted"> · {number(w.score, 2)}{a.source === 'PUBLIC_VOTE' && ' oy'}</span>}</li>)}{!a.winners.length && <li className="text-muted">Henüz belirlenmedi.</li>}</ol>
          {a.source === 'MANUAL' && !locked && d.games.length > 0 && <form className="mt-4 space-y-3 border-t pt-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void manual.run(() => api(`${event.api}/award-categories/${a.id}/manual`, { method: 'PUT', body: { gameId: f.get('gameId'), place: Number(f.get('place') ?? 1), note: '' } })).then((ok) => { if (ok) { toast('Ödül atandı'); reload(); } }); }}><Select label="Kazanan" name="gameId" options={d.games.map((g) => ({ value: g.id, label: g.title }))} />{a.places > 1 && <Select label="Derece" name="place" options={Array.from({ length: a.places }, (_, i) => ({ value: String(i + 1), label: `${i + 1}.` }))} />}<FormError>{manual.error}</FormError><Button size="sm" type="submit" variant="secondary" pending={manual.pending}>Ata</Button></form>}</li>)}</ul></Card>
      </>
    ); }}</Load>
  );
}
