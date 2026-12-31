import { Play } from 'lucide-react';
import Link from 'next/link';
import { range } from '@/lib/format';
import { eventStyle, fileUrl } from '@/lib/theme';
import type { EventCard, GameCard } from '@/lib/types';
import { cx } from '@/lib/cx';

export function Cover({ id, alt = '', className, eager, ratio = 'aspect-video' }: { id: string | null; alt?: string; className?: string; eager?: boolean; ratio?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- görseller yüklenirken zaten WebP'ye ve küçük boyuta çevrilir
  return id ? <img src={fileUrl(id, true)} srcSet={`${fileUrl(id, true)} 576w, ${fileUrl(id)} 1152w`} sizes="(min-width: 900px) 560px, 100vw" alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" className={cx('pixelated w-full object-cover', ratio, className)} /> : <div aria-hidden className={cx('pattern-grid w-full bg-surface-2', ratio, className)} />;
}

export function GameTile({ game, showEvent }: { game: GameCard; showEvent?: boolean }) {
  return (
    <Link href={`/oyun/${game.slug}`} className="group flex flex-col overflow-hidden rounded-2xl border bg-surface no-underline transition-transform hover:-translate-y-1">
      <div className="relative overflow-hidden"><Cover id={game.coverFileId} className="transition-transform duration-500 group-hover:scale-105" />{game.playable && <span className="absolute right-3 bottom-3 flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-primary-fg"><Play className="size-3 fill-current" aria-hidden />Tarayıcıda oyna</span>}</div>
      <div className="flex flex-1 flex-col gap-1 p-4"><h3 className="text-lg font-semibold group-hover:underline">{game.title}</h3><p className="text-sm text-muted">{game.team} · {game.genre}</p>{showEvent && <p className="mt-auto pt-1 text-[13px] text-muted">{game.event}</p>}</div>
    </Link>
  );
}

/** Her etkinlik kartı kendi temasını taşır; arşivdeki tasarımlar yeni etkinliklerden etkilenmez. */
export function EventTile({ event }: { event: EventCard }) {
  const jam = event.phases.find((p) => p.type === 'JAM');
  return (
    <Link href={`/etkinlik/${event.slug}`} style={eventStyle(event.tokens)} className="group flex flex-col overflow-hidden rounded-2xl border no-underline">
      <div className="overflow-hidden border-b"><Cover id={event.coverFileId} ratio="aspect-[21/9]" className="transition-transform duration-500 group-hover:scale-105" /></div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-center justify-between gap-3 text-[13px] text-muted"><span>{jam && range(jam.startsAt, jam.endsAt)}</span><span className="rounded-full bg-text px-2.5 py-0.5 text-xs font-bold text-bg">{event.status === 'ARCHIVED' ? 'Arşiv' : 'Yayında'}</span></div>
        <h3 className="text-2xl font-bold text-accent group-hover:underline">{event.name}</h3>
        {event.jamTheme && <p className="text-sm">Tema: <strong>{event.jamTheme}</strong></p>}
        <dl className="mt-auto flex flex-wrap gap-x-5 text-sm text-muted">{[[event.participants, 'katılımcı'], [event.teams, 'takım'], [event.games, 'oyun']].filter(([n]) => n).map(([n, label]) => <div key={label} className="flex items-baseline gap-1.5"><dd className="font-pixel text-2xl leading-none font-bold text-text">{n}</dd><dt>{label}</dt></div>)}</dl>
      </div>
    </Link>
  );
}
