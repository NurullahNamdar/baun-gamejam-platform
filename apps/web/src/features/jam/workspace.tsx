'use client';
import { LABELS } from '@gj/shared';
import { CircleCheck, Lock, Plus, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { api, upload } from '@/lib/api';
import { cx } from '@/lib/cx';
import { ago, dateTime, fileSize } from '@/lib/format';
import { Markdown } from '@/lib/markdown';
import { useRefresh } from '@/lib/providers';
import { fileUrl } from '@/lib/theme';
import type { Category } from '@/lib/types';
import { Badge, Button, ButtonAnchor, Card, Confirm, Dialog, Empty, FileInput, FormError, Input, PageHead, Select, Tabs, Textarea, toast, useSubmit } from '@/ui';
import { Countdown } from '../site/countdown';
import { useEvent } from '../panel/context';
import { Load } from '../panel/query';
import { GameBadge } from '../panel/status';
import { TicketThread, type Ticket } from './tickets';

interface Member { userId: string; fullName: string; role: Category }
interface Task { id: string; title: string; status: 'TODO' | 'DOING' | 'DONE'; assigneeId: string | null }
interface Build { id: string; versionNo: number; notes: string; html5Path: string | null; downloadUrl: string | null; createdAt: string; isFinal: boolean; createdBy: string | null; fileName: string | null; sizeBytes: number | null }
interface Game { id: string; title: string; descriptionMd: string; genre: string; engine: string; technologies: string[]; howToPlay: string; videoUrl: string | null; githubUrl: string | null; coverFileId: string | null; screenshotIds: string[]; credits: { userId: string; role: string }[]; status: 'DRAFT' | 'PENDING_APPROVAL' | 'PUBLISHED'; builds: Build[] }
interface CreativeInput { label: string; type: string; value: string }
interface Space { team: { id: string; name: string; bio: string; githubUrl: string | null; logoFileId: string | null }; members: Member[]; creative: { userId: string; fullName: string; inputs: CreativeInput[] }[]; tasks: Task[]; devlogs: { id: string; title: string; bodyMd: string; createdAt: string; author: string }[]; tickets: Ticket[]; game: Game | null; theme: { revealAt: string; revealed: boolean; title: string | null; descriptionMd: string | null } | null; deadline: string }

export const InputChip = ({ i }: { i: CreativeInput }) => (i.type === 'COLOR' ? <span className="inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[13px]"><span aria-hidden className="size-4 rounded-full border" style={{ backgroundColor: i.value }} />{i.value.toUpperCase()}</span> : <span className={cx('text-[13px]', i.type === 'CONCEPT' ? 'rounded-full bg-surface-2 px-2.5 py-1 font-semibold' : 'italic')}>{i.type === 'CONCEPT' ? i.value : `“${i.value}”`}</span>);

function Board({ s, reload }: { s: Space; reload: () => void }) {
  const event = useEvent(), form = useSubmit();
  const patch = (id: string, body: Partial<Task>) => api(`${event.api}/team/tasks/${id}`, { method: 'PATCH', body }).then(reload, () => toast('Görev güncellenemedi', 'bad'));
  const columns = [['TODO', 'Yapılacak'], ['DOING', 'Yapılıyor'], ['DONE', 'Bitti']] as const;
  return (
    <div className="space-y-5">
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); const t = e.currentTarget, d = new FormData(t); void form.run(() => api(`${event.api}/team/tasks`, { body: { title: d.get('title'), assigneeId: d.get('assigneeId') || null } })).then((ok) => { if (ok) { t.reset(); reload(); } }); }}><Input className="flex-1 basis-60" label="Yeni görev" name="title" required maxLength={160} /><Select label="Kim yapacak?" name="assigneeId" placeholder="Atanmadı" options={s.members.map((m) => ({ value: m.userId, label: m.fullName }))} /><Button type="submit" pending={form.pending}><Plus className="size-4" aria-hidden />Ekle</Button></form><FormError>{form.error}</FormError>
      <div className="grid gap-4 md:grid-cols-3">{columns.map(([status, title], i) => { const tasks = s.tasks.filter((t) => t.status === status); return <section key={status} aria-label={title} className="rounded-2xl border bg-surface-2 p-3"><h3 className="px-1.5 pb-2 text-sm font-bold">{title} <span className="font-normal text-muted">{tasks.length}</span></h3><ul className="space-y-2.5">{tasks.map((t) => <li key={t.id} className="rounded-xl border bg-surface p-3"><p className={cx('text-sm font-medium', status === 'DONE' && 'text-muted line-through')}>{t.title}</p><div className="mt-2 flex items-center justify-between gap-2"><span className="truncate text-xs text-muted">{s.members.find((m) => m.userId === t.assigneeId)?.fullName ?? 'Atanmadı'}</span><span className="flex shrink-0">{i > 0 && <Button size="sm" variant="ghost" aria-label={`${t.title}: geri al`} onClick={() => void patch(t.id, { status: columns[i - 1]![0] })}>←</Button>}{i < 2 && <Button size="sm" variant="ghost" aria-label={`${t.title}: ${columns[i + 1]![1]}`} onClick={() => void patch(t.id, { status: columns[i + 1]![0] })}>→</Button>}<Button size="sm" variant="ghost" aria-label={`${t.title} sil`} onClick={() => void api(`${event.api}/team/tasks/${t.id}`, { method: 'DELETE' }).then(reload)}><Trash2 className="size-3.5" /></Button></span></div></li>)}</ul></section>; })}</div>
    </div>
  );
}

function GameForm({ s, reload, locked }: { s: Space; reload: () => void; locked: boolean }) {
  const event = useEvent(), form = useSubmit(), image = useSubmit();
  const g = s.game;
  const [credits, setCredits] = useState<Record<string, string>>(Object.fromEntries(s.members.map((m) => [m.userId, g?.credits.find((c) => c.userId === m.userId)?.role ?? ''])));
  const addImage = (slot: 'cover' | 'screenshot', file: File | undefined) => { if (!file) return; const body = new FormData(); body.set('file', file); void image.run(() => api(`${event.api}/team/game/images/${slot}`, { body })).then((ok) => { if (ok) { toast('Görsel eklendi'); reload(); } }); };
  return (
    <Card title="Oyun sayfası" actions={g && <GameBadge status={g.status} />}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); void form.run(() => api(`${event.api}/team/game`, { method: 'PUT', body: { title: d.get('title'), descriptionMd: d.get('descriptionMd'), genre: d.get('genre'), engine: d.get('engine'), howToPlay: d.get('howToPlay'), videoUrl: d.get('videoUrl'), githubUrl: d.get('githubUrl'), technologies: String(d.get('technologies')).split(',').map((t) => t.trim()).filter(Boolean), credits: Object.entries(credits).filter(([, role]) => role.trim()).map(([userId, role]) => ({ userId, role })) } })).then((ok) => { if (ok) { toast('Oyun bilgileri kaydedildi'); reload(); } }); }}>
        <fieldset disabled={locked} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3"><Input label="Oyunun adı" name="title" required minLength={2} defaultValue={g?.title} error={form.fields.title} /><Input label="Tür" name="genre" placeholder="Platform, bulmaca…" defaultValue={g?.genre} /><Input label="Oyun motoru" name="engine" placeholder="Unity, Godot…" defaultValue={g?.engine} /></div>
          <Textarea label="Açıklama" name="descriptionMd" rows={5} defaultValue={g?.descriptionMd} hint="Paragraf, **kalın** ve - liste kullanabilirsin." /><Textarea label="Nasıl oynanır?" name="howToPlay" rows={2} defaultValue={g?.howToPlay} />
          <div className="grid gap-4 sm:grid-cols-3"><Input label="Teknolojiler" name="technologies" defaultValue={g?.technologies.join(', ')} hint="Virgülle ayır." /><Input label="Tanıtım videosu" name="videoUrl" type="url" placeholder="https://" defaultValue={g?.videoUrl ?? ''} error={form.fields.videoUrl} /><Input label="Kaynak kodu" name="githubUrl" type="url" placeholder="https://github.com/…" defaultValue={g?.githubUrl ?? ''} error={form.fields.githubUrl} /></div>
          <div className="grid gap-4 sm:grid-cols-3">{s.members.map((m) => <Input key={m.userId} label={`${m.fullName} ne yaptı?`} value={credits[m.userId]} onChange={(e) => setCredits({ ...credits, [m.userId]: e.target.value })} />)}</div>
        </fieldset>
        <FormError>{form.error}</FormError>{!locked && <Button type="submit" pending={form.pending}>Bilgileri kaydet</Button>}
      </form>
      {g && <div className="mt-6 border-t pt-5"><h3 className="mb-3 font-bold">Görseller</h3><div className="flex flex-wrap gap-3">{g.coverFileId && <figure className="w-44"><img src={fileUrl(g.coverFileId, true)} alt="Kapak" className="pixelated aspect-video w-full rounded-lg border object-cover" /><figcaption className="mt-1 text-xs text-muted">Kapak</figcaption></figure>}{g.screenshotIds.map((id, i) => <figure key={id} className="w-44"><img src={fileUrl(id, true)} alt={`Ekran görüntüsü ${i + 1}`} className="pixelated aspect-video w-full rounded-lg border object-cover" /></figure>)}</div>{!locked && <div className="mt-3 flex flex-wrap gap-2.5">{(['cover', 'screenshot'] as const).map((slot) => <label key={slot} className="relative inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-input px-4 text-sm font-semibold hover:bg-surface-2 has-focus-visible:outline-2"><Upload className="size-4" aria-hidden />{slot === 'cover' ? 'Kapak yükle' : 'Ekran görüntüsü ekle'}<input type="file" accept="image/png,image/jpeg,image/webp" className="absolute inset-0 cursor-pointer opacity-0" onChange={(e) => { addImage(slot, e.target.files?.[0]); e.target.value = ''; }} /></label>)}</div>}<div className="mt-3"><FormError>{image.error}</FormError></div></div>}
    </Card>
  );
}

function Builds({ s, reload, locked }: { s: Space; reload: () => void; locked: boolean }) {
  const event = useEvent(), form = useSubmit();
  const [file, setFile] = useState<File | null>(null), [percent, setPercent] = useState<number | null>(null);
  const g = s.game!;
  return (
    <Card title="Sürümler">
      {!locked && <form className="mb-5 space-y-4" onSubmit={(e) => { e.preventDefault(); const target = e.currentTarget, body = new FormData(target); body.delete('file'); if (file) body.set('file', file); let result: { versionNo: number; playable: boolean } | undefined; void form.run(async () => { result = await upload(`${event.api}/team/game/builds`, body, setPercent); }).then((ok) => { setPercent(null); if (ok) { toast(result!.playable ? `Sürüm ${result!.versionNo} yüklendi, tarayıcıda oynanabilir` : `Sürüm ${result!.versionNo} yüklendi`); setFile(null); target.reset(); reload(); } }); }}>
        <FileInput label="Oyun paketi (ZIP)" accept=".zip,application/zip" file={file} onFile={setFile} percent={percent} error={form.fields.file} hint="İçinde index.html varsa tarayıcıda oynanır. Paket ayrı bir adreste, güvenli alanda açılır." /><div className="grid gap-4 sm:grid-cols-2"><Input label="Sürüm notu" name="notes" placeholder="Ses eklendi, zorluk ayarı…" /><Input label="veya indirme bağlantısı" name="downloadUrl" type="url" placeholder="https://" error={form.fields.downloadUrl} /></div><FormError>{form.error}</FormError><Button type="submit" pending={form.pending}>{form.pending && percent === 100 ? 'Paket denetleniyor…' : 'Yeni sürüm yükle'}</Button></form>}
      {g.builds.length ? <ol className="divide-y border-y">{g.builds.map((b) => <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"><span className="font-pixel text-2xl leading-none">v{b.versionNo}</span><div className="min-w-0 flex-1 basis-52"><p className="font-semibold">{b.notes || 'Not eklenmedi'}</p><p className="text-[13px] text-muted">{dateTime(b.createdAt)} · {b.createdBy}{b.sizeBytes && ` · ${fileSize(b.sizeBytes)}`}</p></div>{b.html5Path && <Badge tone="good">Tarayıcıda oynanır</Badge>}{b.isFinal ? <Badge tone="solid">Jüriye kesinleşti</Badge> : !locked && <Confirm title={`Sürüm ${b.versionNo} kesinleşsin mi?`} text="Jüri bu sürümü değerlendirir. Kesinleştirdikten sonra yeni sürüm yüklenemez ve bu işlem geri alınamaz." action="Kesinleştir" done="Sürüm jüriye gönderildi" onConfirm={async () => { await api(`${event.api}/team/game/builds/${b.id}/finalize`, { method: 'POST' }); reload(); }} trigger={(open) => <Button size="sm" variant="secondary" onClick={open}>Jüriye kesinleştir</Button>} />}{b.sizeBytes ? <ButtonAnchor size="sm" variant="ghost" href={`/api/v1/builds/${b.id}/download`}>İndir</ButtonAnchor> : b.downloadUrl && <ButtonAnchor size="sm" variant="ghost" href={b.downloadUrl} target="_blank" rel="noopener noreferrer">Aç</ButtonAnchor>}</li>)}</ol> : <Empty title="Henüz sürüm yok">Yarım da olsa erken yükle; süre dolarsa son sürüm kendiliğinden jüriye gider.</Empty>}
    </Card>
  );
}

function TeamProfile({ s, reload }: { s: Space; reload: () => void }) {
  const event = useEvent(), form = useSubmit();
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget), logo = d.get('logo') as File; void form.run(async () => { await api(`${event.api}/team`, { method: 'PATCH', body: { name: d.get('name'), bio: d.get('bio'), githubUrl: d.get('githubUrl') } }); if (logo.size) { const body = new FormData(); body.set('file', logo); await api(`${event.api}/team/logo`, { body }); } }).then((ok) => { if (ok) { toast('Takım bilgileri kaydedildi'); reload(); } }); }}><Input label="Takım adı" name="name" required minLength={2} defaultValue={s.team.name} error={form.fields.name} /><Textarea label="Tanıtım" name="bio" rows={3} maxLength={600} defaultValue={s.team.bio} /><Input label="GitHub deposu" name="githubUrl" type="url" defaultValue={s.team.githubUrl ?? ''} error={form.fields.githubUrl} /><Input label="Logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp" hint="PNG, JPG veya WebP, en fazla 5 MB." /><FormError>{form.error}</FormError><Button type="submit" pending={form.pending}>Kaydet</Button></form>;
}

function JuryFeedback() {
  const event = useEvent();
  return <Load<{ place: number | null; score: number | null; feedback: string[] }> path={`${event.api}/team/feedback`} rows={2}>{(f) => <Card title="Jüri geri bildirimi">{f.place && <p className="mb-3 text-lg"><strong>{f.place}. sıra</strong> · {f.score?.toLocaleString('tr-TR')} puan</p>}<ul className="space-y-3">{f.feedback.map((t, i) => <li key={i} className="border-l-2 border-link pl-4">{t}</li>)}{!f.feedback.length && <li className="text-muted">Yazılı geri bildirim yok.</li>}</ul></Card>}</Load>;
}

export function WorkspacePage() {
  const event = useEvent(), refresh = useRefresh(), log = useSubmit();
  const [tab, setTab] = useState<'game' | 'tasks' | 'log' | 'ideas' | 'help'>('game'), [profile, setProfile] = useState(false);
  const reload = () => { void refresh(`${event.api}/team`); };
  return (
    <Load<Space | { team: null }> path={`${event.api}/team`} rows={6} every={30_000}>{(data) => {
      if (!data.team) return <><PageHead title="Takımım" /><Card><Empty title="Takımın henüz belli değil">Takımlar oluşturulduğunda bildirim gelir ve ortak çalışma alanı burada açılır.</Empty></Card></>;
      const s = data as Space, final = s.game?.builds.some((b) => b.isFinal) ?? false, over = Date.parse(s.deadline) <= Date.now(), locked = event.archived || over;
      return (
        <>
          <PageHead title={s.team.name} text={s.members.map((m) => `${m.fullName} (${LABELS.category[m.role].toLocaleLowerCase('tr')})`).join(', ')} actions={!event.archived && <Button variant="secondary" onClick={() => setProfile(true)}>Takım bilgileri</Button>} />
          <div className="grid gap-5 md:grid-cols-2">
            <Card>{s.theme?.revealed ? <><p className="text-sm text-muted">Yarışma teması</p><p className="font-heading text-2xl font-bold">{s.theme.title}</p>{s.theme.descriptionMd && <Markdown text={s.theme.descriptionMd} className="mt-1 text-sm text-muted" />}</> : <div className="flex items-center gap-4"><Lock className="size-8 text-warn" aria-hidden /><div className="flex-1"><p className="font-semibold">Tema kilitli</p>{s.theme ? <div className="mt-2"><Countdown small to={s.theme.revealAt} label="Temanın açıklanmasına" done="Tema açıklandı, sayfayı yenile" /></div> : <p className="text-sm text-muted">Açıklanma zamanı henüz belirlenmedi.</p>}</div></div>}</Card>
            <Card>{final ? <p className="flex items-center gap-3 text-lg font-bold"><CircleCheck className="size-8 text-link" aria-hidden />Oyununuz jüriye kesinleşti</p> : over ? <p className="font-semibold">Teslim süresi {dateTime(s.deadline)} itibarıyla doldu.</p> : <><p className="mb-2 text-sm text-muted">Teslim: {dateTime(s.deadline)}</p><Countdown small to={s.deadline} label="Teslime kalan süre" /></>}</Card>
          </div>
          <Tabs label="Çalışma alanı" value={tab} onChange={setTab} items={[{ value: 'game', label: 'Oyun ve teslim' }, { value: 'tasks', label: `Görevler (${s.tasks.filter((t) => t.status !== 'DONE').length})` }, { value: 'log', label: 'Geliştirme günlüğü' }, { value: 'ideas', label: 'Yaratıcı girdiler' }, { value: 'help', label: 'Destek' }]} />
          {tab === 'game' && <>{event.archived && <JuryFeedback />}<GameForm key={s.game?.id ?? 'yeni'} s={s} reload={reload} locked={locked} />{s.game && <Builds s={s} reload={reload} locked={locked || final} />}</>}
          {tab === 'tasks' && <Board s={s} reload={reload} />}
          {tab === 'log' && <div className="grid items-start gap-5 lg:grid-cols-[1fr_1.4fr]">{!event.archived && <Card title="Yeni kayıt"><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const t = e.currentTarget, d = new FormData(t); void log.run(() => api(`${event.api}/team/devlogs`, { body: { title: d.get('title'), bodyMd: d.get('bodyMd') } })).then((ok) => { if (ok) { t.reset(); reload(); } }); }}><Input label="Başlık" name="title" required /><Textarea label="Ne yaptınız?" name="bodyMd" required rows={5} /><FormError>{log.error}</FormError><Button type="submit" pending={log.pending}>Günlüğe ekle</Button></form></Card>}<Card title="Günlük"><ol className="space-y-6">{s.devlogs.map((l) => <li key={l.id}><p className="text-[13px] text-muted">{l.author} · {ago(l.createdAt)}</p><h3 className="mb-1 font-bold">{l.title}</h3><Markdown text={l.bodyMd} /></li>)}{!s.devlogs.length && <li className="text-muted">İlk kaydı ekleyin; karar ve denemeleriniz oyun sayfasını yazarken işe yarar.</li>}</ol></Card></div>}
          {tab === 'ideas' && <div className="grid gap-4 md:grid-cols-3">{s.creative.map((c) => <Card key={c.userId} title={c.fullName}><div className="flex flex-wrap items-center gap-2">{c.inputs.map((i, k) => <InputChip key={k} i={i} />)}{!c.inputs.length && <p className="text-sm text-muted">Girdi göndermedi.</p>}</div></Card>)}</div>}
          {tab === 'help' && <TicketThread tickets={s.tickets} canOpen={!event.archived} reload={reload} />}
          <Dialog open={profile} onClose={() => setProfile(false)} title="Takım bilgileri"><TeamProfile s={s} reload={() => { setProfile(false); reload(); }} /></Dialog>
        </>
      );
    }}</Load>
  );
}

export function CreativePage() {
  const event = useEvent(), form = useSubmit(), refresh = useRefresh();
  return (
    <>
      <PageHead title="Yaratıcı girdiler" text="Takımların kurulmadan önce verdiğin kavram, renk ve cümleler, takım arkadaşlarına ilham olarak görünür." />
      <Load<{ deadline: string; defs: { id: string; label: string; type: 'CONCEPT' | 'COLOR' | 'SENTENCE' | 'TEXT'; count: number; values: string[] }[] }> path={`${event.api}/creative/mine`}>{(d) => { const closed = event.archived || Date.parse(d.deadline) <= Date.now(); return (
        <Card><p className="mb-5 text-sm text-muted">{closed ? 'Gönderim süresi doldu.' : `Son tarih ${dateTime(d.deadline)}. O zamana kadar istediğin kadar değiştirebilirsin.`}</p>
          <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); const values = Object.fromEntries(d.defs.map((x) => [x.id, Array.from({ length: x.count }, (_, i) => String(f.get(`${x.id}.${i}`) ?? ''))])); void form.run(() => api(`${event.api}/creative/mine`, { method: 'PUT', body: { values } })).then((ok) => { if (ok) { toast('Girdilerin kaydedildi'); void refresh(`${event.api}/creative/mine`); } }); }}>
            <fieldset disabled={closed} className="space-y-6">{d.defs.map((x) => <div key={x.id} className={cx('grid gap-4', x.type === 'COLOR' || x.type === 'CONCEPT' ? 'sm:grid-cols-2 lg:grid-cols-3' : '')}>{x.values.map((v, i) => { const props = { key: i, name: `${x.id}.${i}`, label: x.count > 1 ? `${x.label} ${i + 1}` : x.label, defaultValue: v, error: form.fields[`${x.id}.${i}`] }; return x.type === 'COLOR' ? <ColorField {...props} key={i} /> : x.type === 'CONCEPT' ? <Input {...props} key={i} maxLength={40} /> : <Textarea {...props} key={i} rows={x.type === 'TEXT' ? 4 : 2} maxLength={x.type === 'TEXT' ? 1000 : 240} />; })}</div>)}</fieldset>
            <FormError>{form.error}</FormError>{!closed && <Button type="submit" pending={form.pending}>Kaydet</Button>}
          </form></Card>); }}</Load>
    </>
  );
}
function ColorField({ name, label, defaultValue, error }: { name: string; label: string; defaultValue: string; error?: string }) {
  const [value, set] = useState(defaultValue);
  return <div className="flex items-end gap-2.5"><input type="color" aria-label={`${label} seç`} value={value || '#31b7bc'} onChange={(e) => set(e.target.value.toUpperCase())} className="size-11 shrink-0 cursor-pointer rounded-[10px] border border-input bg-surface p-1" /><Input className="flex-1" label={label} name={name} pattern="#[0-9A-Fa-f]{6}" placeholder="#31B7BC" value={value} onChange={(e) => set(e.target.value)} error={error} /></div>;
}
