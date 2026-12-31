'use client';
import { LABELS, type AttendanceStatus } from '@gj/shared';
import { Download, ExternalLink, FileText, MapPin, Plus, QrCode, Star, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api, upload } from '@/lib/api';
import { cx } from '@/lib/cx';
import { ago, dateTime, fileSize, fromLocalInput, number, time, toLocalInput } from '@/lib/format';
import { Markdown } from '@/lib/markdown';
import { useApi, useRefresh } from '@/lib/providers';
import { Badge, Button, ButtonAnchor, ButtonLink, Card, Check, Confirm, Dialog, Empty, FileInput, FormError, Input, PageHead, Select, Table, Tabs, Textarea, toast, useSubmit } from '@/ui';
import { useEvent } from '../panel/context';
import { Load } from '../panel/query';
import { AttendanceBadge } from '../panel/status';

interface Staff { userId: string; fullName: string; role: 'INSTRUCTOR' | 'ASSISTANT' }
interface Session { id: string; title: string; descriptionMd: string; location: string; startsAt: string; endsAt: string; status: 'SCHEDULED' | 'CHANGED' | 'CANCELLED' | 'COMPLETED'; staff: Staff[]; isStaff: boolean; myAttendance: AttendanceStatus | null }
interface Detail extends Session {
  canManage: boolean; materials: { id: string; type: string; title: string; url: string | null; fileName: string | null; sizeBytes: number | null }[]; questions: { id: string; body: string; answer: string | null; createdAt: string; askedBy: string; answeredBy: string | null }[];
  myFeedback: { rating: number; comment: string } | null; feedback: { count: number; average: number | null; comments: string[] } | null;
}
const MATERIAL = { NOTE: 'Ders notu', SLIDE: 'Sunum', PDF: 'PDF', SOURCE: 'Kaynak kod', VIDEO: 'Video', LINK: 'Bağlantı' };

function SessionForm({ initial, onClose }: { initial?: Session; onClose: () => void }) {
  const event = useEvent(), form = useSubmit(), refresh = useRefresh();
  const members = useApi<{ userId: string; fullName: string; role: string }[]>(`${event.api}/members`);
  const [staff, setStaff] = useState<Record<string, 'INSTRUCTOR' | 'ASSISTANT'>>(Object.fromEntries((initial?.staff ?? []).map((s) => [s.userId, s.role])));
  const people = members.data?.filter((m) => m.role === 'INSTRUCTOR' || m.role === 'ASSISTANT') ?? [];
  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault(); const d = new FormData(e.currentTarget);
      const body = { title: d.get('title'), descriptionMd: d.get('descriptionMd'), location: d.get('location'), startsAt: fromLocalInput(String(d.get('startsAt'))), endsAt: fromLocalInput(String(d.get('endsAt'))), staff: Object.entries(staff).map(([userId, role]) => ({ userId, role })) };
      void form.run(() => api(`${event.api}/trainings${initial ? `/${initial.id}` : ''}`, { method: initial ? 'PUT' : 'POST', body })).then((ok) => { if (ok) { toast(initial ? 'Oturum güncellendi' : 'Oturum eklendi'); void refresh(`${event.api}/trainings`); onClose(); } });
    }}>
      <Input label="Başlık" name="title" required minLength={3} defaultValue={initial?.title} error={form.fields.title} /><Textarea label="Açıklama" name="descriptionMd" rows={3} defaultValue={initial?.descriptionMd} />
      <div className="grid gap-4 sm:grid-cols-2"><Input label="Başlangıç" name="startsAt" type="datetime-local" required defaultValue={initial && toLocalInput(initial.startsAt)} error={form.fields.startsAt} /><Input label="Bitiş" name="endsAt" type="datetime-local" required defaultValue={initial && toLocalInput(initial.endsAt)} error={form.fields.endsAt} /></div><Input label="Yer" name="location" required defaultValue={initial?.location} error={form.fields.location} />
      <fieldset><legend className="text-sm font-semibold">Eğitmenler</legend>{people.length ? <div className="grid sm:grid-cols-2">{people.map((p) => <Check key={p.userId + p.role} label={p.fullName} hint={LABELS.role[p.role as 'INSTRUCTOR']} checked={staff[p.userId] === p.role} onChange={(e) => setStaff((s) => { const { [p.userId]: _old, ...rest } = s; return e.target.checked ? { ...rest, [p.userId]: p.role as 'INSTRUCTOR' } : rest; })} />)}</div> : <p className="py-2 text-sm text-muted">Önce Ekip ve roller ekranından eğitmen ekleyin.</p>}{form.fields.staff && <p role="alert" className="text-[13px] text-danger">{form.fields.staff}</p>}</fieldset>
      {initial && <p className="text-[13px] text-muted">Saat veya yer değişirse katılımcılara ve eğitmenlere bildirim gider.</p>}<FormError>{form.error}</FormError><Button type="submit" pending={form.pending}>{initial ? 'Kaydet' : 'Oturumu ekle'}</Button>
    </form>
  );
}

export function TrainingsPage() {
  const event = useEvent();
  const [create, setCreate] = useState(false);
  const canManage = event.can('training.manage') && !event.archived;
  return (
    <>
      <PageHead title="Eğitimler" text="Kamp programı, ders materyalleri ve yoklama." actions={canManage && <Button onClick={() => setCreate(true)}><Plus className="size-4" aria-hidden />Oturum ekle</Button>} />
      <Load<Session[]> path={`${event.api}/trainings`} rows={6}>{(list) => { const now = Date.now(); const groups: [string, Session[]][] = [['Şu anda', list.filter((s) => s.status !== 'CANCELLED' && Date.parse(s.startsAt) <= now && Date.parse(s.endsAt) > now)], ['Sıradakiler', list.filter((s) => Date.parse(s.startsAt) > now)], ['Tamamlananlar', list.filter((s) => Date.parse(s.endsAt) <= now || (s.status === 'CANCELLED' && Date.parse(s.startsAt) <= now)).reverse()]]; return list.length ? <>{groups.filter(([, l]) => l.length).map(([title, items]) => <section key={title} aria-label={title}><h2 className="mb-3 text-lg font-semibold">{title}</h2><ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{items.map((s) => <li key={s.id} className="grid"><Link href={`${event.base}/egitimler/${s.id}`} className={cx('flex flex-col gap-2 rounded-2xl bg-surface p-5 no-underline hover:border-link', title === 'Şu anda' ? 'border-2 border-link' : 'border')}><div className="flex items-center justify-between gap-3 text-[13px] text-muted"><span>{dateTime(s.startsAt)}–{time(s.endsAt)}</span>{s.status === 'CANCELLED' ? <Badge tone="bad">İptal</Badge> : s.myAttendance ? <AttendanceBadge status={s.myAttendance} /> : s.isStaff && <Badge tone="corp">Görevlisin</Badge>}</div><p className="text-lg font-bold">{s.title}</p><p className="mt-auto flex flex-wrap gap-x-3 text-[13px] text-muted"><span className="flex items-center gap-1"><MapPin className="size-3.5" aria-hidden />{s.location}</span><span>{s.staff.map((x) => x.fullName).join(', ')}</span></p></Link></li>)}</ul></section>)}</> : <Card><Empty title="Program henüz oluşturulmadı">Oturumlar eklendiğinde burada görünür.</Empty></Card>; }}</Load>
      <Dialog wide open={create} onClose={() => setCreate(false)} title="Yeni oturum"><SessionForm onClose={() => setCreate(false)} /></Dialog>
    </>
  );
}

function Materials({ d }: { d: Detail }) {
  const event = useEvent(), form = useSubmit(), refresh = useRefresh();
  const [open, setOpen] = useState(false), [file, setFile] = useState<File | null>(null), [percent, setPercent] = useState<number | null>(null);
  const reload = () => refresh(`${event.api}/trainings/${d.id}`);
  const canAdd = d.canManage && event.can('material.manage') && !event.archived;
  return (
    <Card title="Materyaller" actions={canAdd && <Button size="sm" variant="secondary" onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden />Ekle</Button>} flush>
      {d.materials.length ? <ul className="divide-y border-t">{d.materials.map((m) => <li key={m.id} className="flex min-h-15 items-center gap-3 px-5 py-2.5">{m.url ? <ExternalLink className="size-5 shrink-0 text-link" aria-hidden /> : <FileText className="size-5 shrink-0 text-link" aria-hidden />}<div className="min-w-0 flex-1"><p className="font-semibold">{m.title}</p><p className="truncate text-[13px] text-muted">{MATERIAL[m.type as 'NOTE']}{m.sizeBytes && ` · ${fileSize(m.sizeBytes)}`}</p></div>{m.url ? <ButtonAnchor size="sm" href={m.url} target="_blank" rel="noopener noreferrer">Aç</ButtonAnchor> : <ButtonAnchor size="sm" href={`/api/v1${event.api}/materials/${m.id}/download`}><Download className="size-4" aria-hidden />İndir</ButtonAnchor>}{canAdd && <Confirm tone="danger" title="Materyal silinsin mi?" text={m.title} action="Sil" onConfirm={async () => { await api(`${event.api}/materials/${m.id}`, { method: 'DELETE' }); await reload(); }} trigger={(o) => <Button size="sm" variant="ghost" aria-label={`${m.title} sil`} onClick={o}><Trash2 className="size-4" /></Button>} />}</li>)}</ul> : <p className="px-5 pb-5 text-muted">Henüz materyal paylaşılmadı.</p>}
      <Dialog open={open} onClose={() => setOpen(false)} title="Materyal ekle"><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const body = new FormData(e.currentTarget); body.delete('file'); if (file) { body.set('file', file); body.delete('url'); } void form.run(() => upload(`${event.api}/trainings/${d.id}/materials`, body, setPercent)).then((ok) => { setPercent(null); if (ok) { toast('Materyal eklendi'); setFile(null); setOpen(false); void reload(); } }); }}>
        <Input label="Başlık" name="title" required error={form.fields.title} /><Select label="Tür" name="type" defaultValue="PDF" options={Object.entries(MATERIAL).map(([value, label]) => ({ value, label }))} /><FileInput label="Dosya" accept=".pdf,.pptx,.docx,.xlsx,.zip,.png,.jpg,.jpeg,.webp,.mp4,.webm" file={file} onFile={setFile} percent={percent} error={form.fields.file} hint="En fazla 50 MB. Dosya yerine bağlantı da girebilirsin." />{!file && <Input label="veya bağlantı" name="url" type="url" placeholder="https://" error={form.fields.url} />}<FormError>{form.error}</FormError><Button type="submit" pending={form.pending}>Ekle</Button></form></Dialog>
    </Card>
  );
}

function Questions({ d }: { d: Detail }) {
  const event = useEvent(), form = useSubmit(), refresh = useRefresh();
  const send = (path: string, target: HTMLFormElement) => form.run(() => api(`${event.api}${path}`, { body: { body: new FormData(target).get('body') } })).then((ok) => { if (ok) { target.reset(); void refresh(`${event.api}/trainings/${d.id}`); } });
  return (
    <Card title="Sorular"><ul className="space-y-5">{d.questions.map((q) => <li key={q.id} className="space-y-2"><p className="text-[13px] text-muted">{q.askedBy} · {ago(q.createdAt)}</p><p className="font-medium">{q.body}</p>{q.answer ? <div className="border-l-2 border-link pl-4"><p className="text-[13px] text-muted">{q.answeredBy}</p><Markdown text={q.answer} /></div> : d.canManage && event.can('training.answer') && !event.archived ? <form className="flex items-end gap-2.5" onSubmit={(e) => { e.preventDefault(); void send(`/questions/${q.id}/answer`, e.currentTarget); }}><Textarea className="flex-1" label="Cevabın" name="body" rows={2} required minLength={2} /><Button type="submit" variant="secondary" pending={form.pending}>Cevapla</Button></form> : <p className="text-sm text-muted">Cevap bekleniyor.</p>}</li>)}{!d.questions.length && <li className="text-muted">Henüz soru yok.</li>}</ul>
      {event.can('training.participate') && !event.archived && <form className="mt-5 flex items-end gap-2.5 border-t pt-4" onSubmit={(e) => { e.preventDefault(); void send(`/trainings/${d.id}/questions`, e.currentTarget); }}><Textarea className="flex-1" label="Eğitmene sor" name="body" rows={2} required minLength={2} /><Button type="submit" pending={form.pending}>Gönder</Button></form>}<div className="mt-3"><FormError>{form.error}</FormError></div></Card>
  );
}

function Feedback({ d }: { d: Detail }) {
  const event = useEvent(), form = useSubmit(), refresh = useRefresh();
  const [rating, setRating] = useState(d.myFeedback?.rating ?? 0);
  if (d.feedback) return <Card title="Katılımcı değerlendirmesi">{d.feedback.count ? <><p className="flex items-center gap-2 text-2xl font-bold"><Star className="size-6 fill-current text-warn" aria-hidden />{number(d.feedback.average!)}<span className="text-sm font-normal text-muted">{d.feedback.count} değerlendirme</span></p><ul className="mt-3 list-disc space-y-1 pl-5 text-sm">{d.feedback.comments.map((c, i) => <li key={i}>{c}</li>)}</ul><p className="mt-3 text-xs text-muted">Yorumlar isimsiz gösterilir.</p></> : <p className="text-muted">Henüz değerlendirme yok.</p>}</Card>;
  if (!event.can('training.participate') || event.archived || Date.parse(d.startsAt) > Date.now()) return null;
  return <Card title="Bu oturumu değerlendir"><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const comment = new FormData(e.currentTarget).get('comment'); void form.run(() => api(`${event.api}/trainings/${d.id}/feedback`, { method: 'PUT', body: { rating, comment } })).then((ok) => { if (ok) { toast('Değerlendirmen kaydedildi'); void refresh(`${event.api}/trainings/${d.id}`); } }); }}><fieldset className="flex gap-1"><legend className="sr-only">Puan</legend>{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${n} yıldız`} aria-pressed={rating === n} onClick={() => setRating(n)} className="grid size-11 place-items-center"><Star className={cx('size-7', n <= rating ? 'fill-current text-warn' : 'text-muted')} aria-hidden /></button>)}</fieldset><Textarea label="Yorum (isteğe bağlı)" name="comment" rows={2} defaultValue={d.myFeedback?.comment} hint="Eğitmen yorumunu ismin olmadan görür." /><FormError>{form.error}</FormError><Button type="submit" variant="secondary" disabled={!rating} pending={form.pending}>Kaydet</Button></form></Card>;
}

interface Person { userId: string; fullName: string; status: AttendanceStatus | null; method: 'QR' | 'MANUAL' | null; checkedInAt: string | null; note: string }
function Roster({ d }: { d: Detail }) {
  const event = useEvent(), form = useSubmit(), refresh = useRefresh();
  const [edit, setEdit] = useState<Person | null>(null);
  const path = `${event.api}/trainings/${d.id}/attendance`;
  return (
    <Load<{ people: Person[]; changes: { id: string; oldStatus: AttendanceStatus | null; newStatus: AttendanceStatus; reason: string; createdAt: string; user: string; by: string | null }[] }> path={path} every={15_000}>{(r) => { const n = (...s: string[]) => r.people.filter((p) => p.status && s.includes(p.status)).length; return (
      <><Card title={`Yoklama · ${n('PRESENT', 'LATE')} / ${r.people.length}`} flush>{r.people.length ? <Table label="Yoklama listesi" head={['Katılımcı', 'Durum', 'Kayıt', '']}>{r.people.map((p) => <tr key={p.userId}><td className="font-semibold">{p.fullName}</td><td><AttendanceBadge status={p.status} />{p.note && <span className="ml-2 text-xs text-muted">{p.note}</span>}</td><td className="text-muted">{p.method === 'QR' ? `QR · ${time(p.checkedInAt!)}` : p.method === 'MANUAL' ? 'Elle' : '–'}</td><td className="text-right">{!event.archived && <Button size="sm" variant="secondary" onClick={() => setEdit(p)}>Düzelt</Button>}</td></tr>)}</Table> : <Empty title="Katılımcı yok" />}</Card>
        {r.changes.length > 0 && <Card title="Değişiklik geçmişi"><ul className="space-y-2.5 text-sm">{r.changes.map((c) => <li key={c.id}><strong>{c.user}</strong>: {c.oldStatus ? LABELS.attendance[c.oldStatus] : 'kayıt yok'} → {LABELS.attendance[c.newStatus]}<span className="block text-[13px] text-muted">{c.by} · {dateTime(c.createdAt)} · {c.reason}</span></li>)}</ul></Card>}
        <Dialog open={edit !== null} onClose={() => setEdit(null)} title={edit?.fullName ?? ''}>{edit && <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void form.run(() => api(path, { method: 'PUT', body: { userId: edit.userId, status: f.get('status'), note: f.get('note'), reason: f.get('reason') } })).then((ok) => { if (ok) { toast('Yoklama güncellendi'); void refresh(path); setEdit(null); } }); }}><Select label="Durum" name="status" defaultValue={edit.status ?? 'PRESENT'} options={Object.entries(LABELS.attendance).map(([value, label]) => ({ value, label }))} /><Input label="Not" name="note" defaultValue={edit.note} hint="Örneğin sağlık raporu." /><Input label="Değişiklik gerekçesi" name="reason" required minLength={3} error={form.fields.reason} /><FormError>{form.error}</FormError><Button type="submit" pending={form.pending}>Kaydet</Button></form>}</Dialog></>
    ); }}</Load>
  );
}

export function TrainingPage({ id }: { id: string }) {
  const event = useEvent(), refresh = useRefresh();
  const [tab, setTab] = useState<'info' | 'roster'>('info'), [edit, setEdit] = useState(false);
  const canRoster = event.can('attendance.manage'), canManage = event.can('training.manage') && !event.archived;
  return (
    <Load<Detail> path={`${event.api}/trainings/${id}`} rows={6}>{(d) => (
      <>
        <PageHead crumb={<Link href={`${event.base}/egitimler`} className="hover:underline">Eğitimler</Link>} title={d.title} text={`${dateTime(d.startsAt)}–${time(d.endsAt)} · ${d.location}`} actions={<>
          {canManage && <Button variant="secondary" onClick={() => setEdit(true)}>Düzenle</Button>}{canManage && d.status !== 'CANCELLED' && <Confirm tone="danger" title="Oturum iptal edilsin mi?" text="Katılımcılara ve eğitmenlere bildirim gider. İptal edilen oturum devam hesabına katılmaz." action="İptal et" onConfirm={async () => { await api(`${event.api}/trainings/${id}/cancel`, { method: 'POST' }); await refresh(`${event.api}/trainings`); }} trigger={(o) => <Button variant="ghost" onClick={o}>İptal et</Button>} />}
          {d.canManage && event.can('attendance.open') && d.status !== 'CANCELLED' && !event.archived && <ButtonLink href={`${event.base}/egitimler/${id}/qr`}><QrCode className="size-4" aria-hidden />QR yoklama</ButtonLink>}</>} />
        {d.status === 'CANCELLED' && <p className="rounded-xl bg-[var(--bad-bg)] px-4 py-3 font-semibold text-[var(--bad-fg)]">Bu oturum iptal edildi.</p>}
        {canRoster && d.canManage && <Tabs label="Bölüm" value={tab} onChange={setTab} items={[{ value: 'info', label: 'Oturum' }, { value: 'roster', label: 'Yoklama' }]} />}
        {tab === 'roster' ? <Roster d={d} /> : <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]"><div className="space-y-5"><Card title="Konu"><Markdown text={d.descriptionMd || 'Açıklama eklenmedi.'} />{d.staff.length > 0 && <p className="mt-4 text-sm text-muted">{d.staff.map((s) => `${s.fullName} (${LABELS.role[s.role].toLocaleLowerCase('tr')})`).join(', ')}</p>}</Card><Questions d={d} /></div><div className="space-y-5">{event.can('material.read') && <Materials d={d} />}<Feedback key={d.id} d={d} /></div></div>}
        <Dialog wide open={edit} onClose={() => setEdit(false)} title="Oturumu düzenle"><SessionForm initial={d} onClose={() => setEdit(false)} /></Dialog>
      </>
    )}</Load>
  );
}
