'use client';
import { Flag, Heart, MessageCircle, Plus } from 'lucide-react';
import { useState } from 'react';
import { api, upload } from '@/lib/api';
import { cx } from '@/lib/cx';
import { ago } from '@/lib/format';
import { useApi, useRefresh } from '@/lib/providers';
import type { Paged } from '@/lib/types';
import { Badge, Button, ButtonLink, Card, Choices, Dialog, Empty, Failure, FileInput, FormError, Input, PageHead, Pager, Select, Skeleton, Tabs, Textarea, toast, useSubmit } from '@/ui';
import { mediaUrl } from '../site/gallery';
import { useEvent } from '../panel/context';
import { Load } from '../panel/query';

interface Item { id: string; kind: 'PHOTO' | 'VIDEO'; caption: string; altText: string; visibility: 'PUBLIC' | 'EVENT'; moderation: 'VISIBLE' | 'HIDDEN'; createdAt: string; album: string | null; uploader: string | null; likes: number; likedByMe: boolean; tags: string[]; comments: { id: string; body: string; createdAt: string; author: string }[] }
interface Feed extends Paged<Item> { albums: { id: string; title: string }[] }

function UploadForm({ albums, onDone }: { albums: Feed['albums']; onDone: () => void }) {
  const event = useEvent(), form = useSubmit();
  const [file, setFile] = useState<File | null>(null), [percent, setPercent] = useState<number | null>(null), [visibility, setVisibility] = useState<'PUBLIC' | 'EVENT'>('EVENT');
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const body = new FormData(e.currentTarget); body.delete('file'); if (file) body.set('file', file); body.set('visibility', visibility); void form.run(() => upload(`${event.api}/media`, body, setPercent)).then((ok) => { setPercent(null); if (ok) { toast('Paylaşıldı'); onDone(); } }); }}>
    <FileInput label="Fotoğraf veya video" required accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" file={file} onFile={setFile} percent={percent} error={form.fields.file} hint="Fotoğraflar küçültülür, konum bilgisi silinir. En fazla 100 MB." /><Input label="Açıklama" name="caption" maxLength={500} /><Input label="Görme engelliler için betimleme" name="altText" maxLength={200} hint="Karede ne olduğunu bir cümleyle anlat." /><Select label="Albüm" name="albumId" placeholder="Albümsüz" options={albums.map((a) => ({ value: a.id, label: a.title }))} />
    <Choices label="Kimler görsün?" value={visibility} onChange={setVisibility} options={[{ value: 'EVENT', label: 'Yalnızca etkinlik', hint: 'Bu etkinlikte rolü olanlar' }, { value: 'PUBLIC', label: 'Herkes', hint: 'Galeri ve canlı duvar' }]} /><FormError>{form.error}</FormError><Button type="submit" pending={form.pending}>Paylaş</Button></form>;
}

function Post({ m, reload }: { m: Item; reload: () => void }) {
  const event = useEvent(), form = useSubmit(), report = useSubmit();
  const [open, setOpen] = useState(false), [flag, setFlag] = useState(false);
  const base = `${event.api}/media/${m.id}`, canModerate = event.can('media.moderate') && !event.archived, canPost = event.can('media.post') && !event.archived;
  const moderate = (path: string, moderation: string) => api(`${path}/moderation`, { method: 'PUT', body: { moderation } }).then(() => { toast('Uygulandı'); reload(); }, () => toast('İşlem yapılamadı', 'bad'));
  return (
    <article className={cx('overflow-hidden rounded-2xl border bg-surface', m.moderation === 'HIDDEN' && 'opacity-70')}>
      {m.kind === 'VIDEO' ? <video src={mediaUrl(m.id)} controls preload="metadata" className="aspect-video w-full bg-black" /> : <button type="button" onClick={() => setOpen(true)} className="block w-full"><img src={mediaUrl(m.id, true)} alt={m.altText} loading="lazy" className="pixelated aspect-video w-full object-cover" /></button>}
      <div className="space-y-2.5 p-4"><div className="flex items-center justify-between gap-2 text-[13px] text-muted"><span>{m.uploader} · {ago(m.createdAt)}</span><span className="flex gap-1.5">{m.moderation === 'HIDDEN' && <Badge tone="bad">Gizli</Badge>}<Badge tone={m.visibility === 'PUBLIC' ? 'good' : 'calm'}>{m.visibility === 'PUBLIC' ? 'Herkese açık' : 'Etkinliğe özel'}</Badge></span></div>{m.caption && <p className="font-medium">{m.caption}</p>}{m.tags.length > 0 && <p className="text-[13px] text-link">{m.tags.join(', ')}</p>}
        <div className="-mx-2 flex items-center"><Button size="sm" variant="ghost" disabled={!canPost} aria-pressed={m.likedByMe} aria-label={`Beğen, ${m.likes} beğeni`} onClick={() => void api(`${base}/like`, { method: 'POST' }).then(reload)}><Heart className={cx('size-4', m.likedByMe && 'fill-current text-danger')} aria-hidden />{m.likes}</Button><Button size="sm" variant="ghost" aria-label={`Yorumlar, ${m.comments.length}`} onClick={() => setOpen(true)}><MessageCircle className="size-4" aria-hidden />{m.comments.length}</Button><Button size="sm" variant="ghost" className="ml-auto" aria-label="Uygunsuz içerik bildir" onClick={() => setFlag(true)}><Flag className="size-4" aria-hidden /></Button>{canModerate && <Button size="sm" variant="secondary" onClick={() => void moderate(base, m.moderation === 'VISIBLE' ? 'HIDDEN' : 'VISIBLE')}>{m.moderation === 'VISIBLE' ? 'Gizle' : 'Göster'}</Button>}</div></div>
      <Dialog wide open={open} onClose={() => setOpen(false)} title={m.caption || 'Paylaşım'}>{m.kind === 'PHOTO' && <img src={mediaUrl(m.id)} alt={m.altText} className="pixelated mb-4 w-full rounded-xl" />}<ul className="space-y-3">{m.comments.map((c) => <li key={c.id} className="flex items-start justify-between gap-3"><div><p className="text-[13px] text-muted">{c.author} · {ago(c.createdAt)}</p><p>{c.body}</p></div>{canModerate && <Button size="sm" variant="ghost" onClick={() => void moderate(`${base}/comments/${c.id}`, 'REMOVED')}>Kaldır</Button>}</li>)}{!m.comments.length && <li className="text-muted">İlk yorumu sen yaz.</li>}</ul>{canPost && <form className="mt-4 flex items-end gap-2.5" onSubmit={(e) => { e.preventDefault(); const t = e.currentTarget; void form.run(() => api(`${base}/comments`, { body: { body: new FormData(t).get('body') } })).then((ok) => { if (ok) { t.reset(); reload(); } }); }}><Input className="flex-1" label="Yorum" name="body" required maxLength={600} /><Button type="submit" pending={form.pending}>Gönder</Button></form>}<div className="mt-2"><FormError>{form.error}</FormError></div></Dialog>
      <Dialog open={flag} onClose={() => setFlag(false)} title="İçeriği bildir"><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void report.run(() => api(`${base}/report`, { body: { reason: new FormData(e.currentTarget).get('reason') } })).then((ok) => { if (ok) { toast('Bildirimin organizatörlere iletildi'); setFlag(false); } }); }}><Textarea label="Neden uygunsuz?" name="reason" required minLength={5} rows={3} error={report.fields.reason} /><FormError>{report.error}</FormError><Button type="submit" pending={report.pending}>Bildir</Button></form></Dialog>
    </article>
  );
}

export function MediaPage() {
  const event = useEvent(), refresh = useRefresh(), album = useSubmit();
  const [filter, setFilter] = useState({ albumId: '', day: '', page: 1 }), [add, setAdd] = useState(false), [tab, setTab] = useState<'feed' | 'reports'>('feed');
  const query = new URLSearchParams(Object.entries(filter).filter(([, v]) => v).map(([k, v]) => [k, String(v)]));
  const { data, error, refetch } = useApi<Feed>(`${event.api}/media?${query}&pageSize=18`);
  const reload = () => { void refresh(`${event.api}/media`); };
  const canModerate = event.can('media.moderate');
  return (
    <>
      <PageHead title="Paylaşımlar" text="Etkinlikten fotoğraf ve videolar." actions={<><ButtonLink variant="secondary" href={`/etkinlik/${event.slug}/duvar`}>Canlı duvar</ButtonLink>{!event.archived && <Button onClick={() => setAdd(true)}><Plus className="size-4" aria-hidden />Paylaş</Button>}</>} />
      {canModerate && <Tabs label="Görünüm" value={tab} onChange={setTab} items={[{ value: 'feed', label: 'Akış' }, { value: 'reports', label: 'Bildirilen içerikler' }]} />}
      {tab === 'reports' ? <Load<{ id: string; reason: string; status: 'OPEN' | 'ACTIONED' | 'DISMISSED'; createdAt: string; itemId: string; commentId: string | null; comment: string | null; caption: string; reporter: string }[]> path={`${event.api}/media-reports`}>{(list) => <Card flush>{list.length ? <ul className="divide-y">{list.map((r) => <li key={r.id} className="flex flex-wrap items-center gap-4 p-4"><img src={mediaUrl(r.itemId, true)} alt="" className="pixelated aspect-video w-36 rounded-lg border object-cover" /><div className="min-w-0 flex-1 basis-60"><p className="font-semibold">{r.reason}</p><p className="text-[13px] text-muted">{r.reporter} · {ago(r.createdAt)} · {r.comment ? `Yorum: “${r.comment}”` : r.caption}</p></div>{r.status === 'OPEN' && !event.archived ? <div className="flex gap-2">{([['VISIBLE', 'Sorun yok', 'secondary'], ['HIDDEN', 'Gizle', 'primary'], ['REMOVED', 'Kaldır', 'danger']] as const).map(([moderation, label, variant]) => <Button key={moderation} size="sm" variant={variant} onClick={() => void api(`${event.api}/media/${r.itemId}${r.commentId ? `/comments/${r.commentId}` : ''}/moderation`, { method: 'PUT', body: { moderation } }).then(reload)}>{label}</Button>)}</div> : <Badge tone={r.status === 'ACTIONED' ? 'bad' : 'calm'}>{r.status === 'ACTIONED' ? 'İşlem yapıldı' : 'Sorun görülmedi'}</Badge>}</li>)}</ul> : <Empty title="Bildirilen içerik yok" />}</Card>}</Load>
        : error ? <Failure error={error} onRetry={() => void refetch()} /> : !data ? <Skeleton rows={6} /> : <>
          <div className="flex flex-wrap items-end gap-3"><Select label="Albüm" placeholder="Hepsi" value={filter.albumId} onChange={(e) => setFilter({ ...filter, page: 1, albumId: e.target.value })} options={data.albums.map((a) => ({ value: a.id, label: a.title }))} /><Input label="Gün" type="date" value={filter.day} onChange={(e) => setFilter({ ...filter, page: 1, day: e.target.value })} />{canModerate && !event.archived && <form className="flex items-end gap-2.5" onSubmit={(e) => { e.preventDefault(); const t = e.currentTarget; void album.run(() => api(`${event.api}/albums`, { body: { title: new FormData(t).get('title') } })).then((ok) => { if (ok) { t.reset(); reload(); } }); }}><Input label="Yeni albüm" name="title" required error={album.error ?? undefined} /><Button type="submit" variant="secondary" pending={album.pending}>Ekle</Button></form>}</div>
          {data.items.length ? <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">{data.items.map((m) => <Post key={m.id} m={m} reload={reload} />)}</div> : <Card><Empty title="Paylaşım yok">{filter.albumId || filter.day ? 'Bu süzgeçte paylaşım bulunamadı.' : 'İlk kareyi sen paylaş.'}</Empty></Card>}
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={(page) => setFilter({ ...filter, page })} /></>}
      <Dialog open={add} onClose={() => setAdd(false)} title="Yeni paylaşım"><UploadForm albums={data?.albums ?? []} onDone={() => { setAdd(false); reload(); }} /></Dialog>
    </>
  );
}
