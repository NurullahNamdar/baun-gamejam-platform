'use client';
import { Heart, MessageCircle, Monitor } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ago } from '@/lib/format';
import { useApi } from '@/lib/providers';
import type { Paged } from '@/lib/types';
import { cx } from '@/lib/cx';
import { ButtonLink, Dialog, Empty, Failure, Pager, Skeleton } from '@/ui';

export interface PublicMedia { id: string; kind: 'PHOTO' | 'VIDEO'; caption: string; altText: string; createdAt: string; album: string | null; uploader: string | null; likes: number; tags: string[]; comments: { id: string; body: string; author: string }[] }
export const mediaUrl = (id: string, thumb = false) => `/api/v1/media/${id}/file${thumb ? '?thumb=1' : ''}`;

export function PublicGallery({ slug }: { slug: string }) {
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<PublicMedia | null>(null);
  const { data, error, isPending, refetch } = useApi<Paged<PublicMedia>>(`/public/events/${slug}/media?page=${page}&pageSize=24`);
  if (error) return <Failure error={error} onRetry={() => void refetch()} />;
  if (isPending) return <Skeleton rows={6} />;
  if (!data.items.length) return <Empty title="Henüz paylaşım yok">Etkinlik sırasında paylaşılan herkese açık fotoğraflar burada görünür.</Empty>;
  return (
    <>
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {data.items.map((m) => (
          <li key={m.id}><button type="button" onClick={() => setOpen(m)} className="group block w-full overflow-hidden rounded-2xl border bg-surface text-left">
            {m.kind === 'VIDEO' ? <video src={mediaUrl(m.id)} muted preload="metadata" className="aspect-video w-full object-cover" /> : <img src={mediaUrl(m.id, true)} alt={m.altText} loading="lazy" className="pixelated aspect-video w-full object-cover transition-transform duration-500 group-hover:scale-105" />}
            <span className="block p-4"><span className="block font-semibold">{m.caption}</span><span className="mt-1.5 flex items-center gap-4 text-[13px] text-muted"><span className="flex items-center gap-1"><Heart className="size-3.5" aria-hidden />{m.likes}<span className="sr-only"> beğeni</span></span><span className="flex items-center gap-1"><MessageCircle className="size-3.5" aria-hidden />{m.comments.length}<span className="sr-only"> yorum</span></span><span className="ml-auto">{m.album}</span></span></span>
          </button></li>
        ))}
      </ul>
      <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
      <Dialog open={open !== null} onClose={() => setOpen(null)} title={open?.caption || 'Paylaşım'} wide>{open && <div className="space-y-4">{open.kind === 'VIDEO' ? <video src={mediaUrl(open.id)} controls className="w-full rounded-xl" /> : <img src={mediaUrl(open.id)} alt={open.altText} className="pixelated w-full rounded-xl" />}<p className="text-sm text-muted">{ago(open.createdAt)}{open.tags.length > 0 && ` · ${open.tags.join(', ')}`}</p><ul className="space-y-2 text-sm">{open.comments.map((c) => <li key={c.id}>{c.body}</li>)}</ul></div>}</Dialog>
    </>
  );
}

/** Büyük ekran modu: yeni paylaşımlar 10 saniyede bir gelir, sıradaki kare kendiliğinden öne çıkar. */
export function LiveWall({ slug, name }: { slug: string; name: string }) {
  const { data } = useApi<Paged<PublicMedia>>(`/public/events/${slug}/media?pageSize=40`, { every: 10_000 });
  const [index, setIndex] = useState(0);
  const items = data?.items ?? [];
  const newest = items[0]?.id;
  useEffect(() => { setIndex(0); }, [newest]);
  useEffect(() => { const t = setInterval(() => setIndex((i) => i + 1), 7000); return () => clearInterval(t); }, []);
  const current = items[index % Math.max(1, items.length)];
  return (
    <main id="icerik" className="flex h-dvh flex-col gap-5 overflow-hidden p-5 lg:p-8">
      <header className="flex items-center justify-between gap-4"><h1 className="flex items-center gap-4 text-2xl font-bold lg:text-4xl"><span aria-hidden className="blink size-4 rounded-full bg-warn" />{name}</h1><ButtonLink variant="ghost" href={`/etkinlik/${slug}/galeri`}><Monitor className="size-4" aria-hidden />Duvardan çık</ButtonLink></header>
      {!current ? <Empty title="İlk paylaşım bekleniyor" /> : (
        <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-[3fr_1fr]">
          <figure key={current.id} className="rise flex min-h-0 flex-col overflow-hidden rounded-[24px] border-2 border-accent bg-surface">{current.kind === 'VIDEO' ? <video src={mediaUrl(current.id)} autoPlay muted loop className="min-h-0 flex-1 object-cover" /> : <img src={mediaUrl(current.id)} alt={current.altText} className="pixelated min-h-0 flex-1 object-cover" />}<figcaption className="flex items-center justify-between gap-6 px-6 py-4 text-xl font-semibold lg:text-2xl"><span>{current.caption}</span><span className="flex shrink-0 items-center gap-2 text-warn"><Heart className="size-6 fill-current" aria-hidden />{current.likes}</span></figcaption></figure>
          <ul className="hidden min-h-0 flex-col gap-4 overflow-hidden lg:flex">{items.slice(0, 8).map((m) => <li key={m.id} className={cx('shrink-0 overflow-hidden rounded-xl border-2', m.id === current.id ? 'border-accent' : 'border-transparent opacity-60')}><img src={mediaUrl(m.id, true)} alt="" className="pixelated aspect-video w-full object-cover" /></li>)}</ul>
        </div>
      )}
    </main>
  );
}
