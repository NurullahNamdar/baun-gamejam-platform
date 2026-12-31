import { DEFAULT_THEME } from '@gj/shared';
import Link from 'next/link';
import { EventTile, GameTile } from '@/features/site/cards';
import { EventView, stageOf } from '@/features/site/event-view';
import { SiteFrame } from '@/features/site/frame';
import { serverApi } from '@/lib/server';
import type { HomePage } from '@/lib/types';
import { ButtonLink } from '@/ui';

export default async function Home() {
  const { featured, others, archive, games, totals } = await serverApi<HomePage>('/public/home');
  const box = 'mx-auto w-full max-w-[1200px] px-5 py-9 sm:px-6 sm:py-11';
  return (
    <SiteFrame wide tokens={featured?.theme.tokens ?? DEFAULT_THEME} nav={[{ href: '/#program', label: 'Program' }, { href: '/#oyunlar', label: 'Oyunlar' }]}
      cta={featured && stageOf(featured) === 'APPLICATION' ? <ButtonLink href={`/etkinlik/${featured.event.slug}/basvuru`}>Başvur</ButtonLink> : undefined}>
      {featured ? <EventView page={{ ...featured, theme: { ...featured.theme, layout: { ...featured.theme.layout, sections: featured.theme.layout.sections.filter((s) => ['program', 'eligibility', 'trainings', 'faq', 'sponsors'].includes(s.key)) } } }} /> : <section className={`${box} py-20`}><h1 className="text-5xl font-bold">Yeni etkinlik yakında</h1><p className="mt-4 text-lg text-muted">Şu anda yayında bir etkinlik yok. Geçmiş jam’lerin oyunlarını arşivde oynayabilirsin.</p></section>}
      {others.length > 0 && <section aria-labelledby="suren" className={box}><h2 id="suren" className="mb-6 text-3xl font-bold sm:text-4xl">Şu anda sürenler</h2><ul className="grid gap-5 md:grid-cols-2">{others.map((e) => <li key={e.slug} className="grid"><EventTile event={e} /></li>)}</ul></section>}
      {games.length > 0 && <section id="oyunlar" aria-labelledby="oyunlar-b" className={`${box} scroll-mt-24`}><div className="mb-6 flex flex-wrap items-end justify-between gap-3"><h2 id="oyunlar-b" className="text-3xl font-bold sm:text-4xl">Öğrencilerin oyunları</h2><p className="text-muted">Şimdiye kadar {totals.games} oyun, {totals.participants} katılımcı</p></div><ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{games.map((g) => <li key={g.id} className="grid"><GameTile game={g} showEvent /></li>)}</ul></section>}
      {archive.length > 0 && <section aria-labelledby="gecmis" className={`${box} pb-16`}><div className="mb-6 flex flex-wrap items-end justify-between gap-3"><h2 id="gecmis" className="text-3xl font-bold sm:text-4xl">Geçmiş jam’ler</h2><Link href="/arsiv" className="font-semibold text-accent underline-offset-4 hover:underline">Bütün arşiv</Link></div><ul className="grid gap-5 md:grid-cols-2">{archive.slice(0, 4).map((e) => <li key={e.slug} className="grid"><EventTile event={e} /></li>)}</ul></section>}
    </SiteFrame>
  );
}
