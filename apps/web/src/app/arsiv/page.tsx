import { DEFAULT_THEME } from '@gj/shared';
import type { Metadata } from 'next';
import { EventTile } from '@/features/site/cards';
import { SiteFrame } from '@/features/site/frame';
import { serverApi } from '@/lib/server';
import type { EventCard } from '@/lib/types';
import { Button, Empty, Input, Select } from '@/ui';

export const metadata: Metadata = { title: 'Arşiv' };

export default async function Page({ searchParams }: { searchParams: Promise<{ yil?: string; ara?: string }> }) {
  const { yil = '', ara = '' } = await searchParams;
  const query = new URLSearchParams({ q: ara.slice(0, 80), ...(/^\d{4}$/.test(yil) && { year: yil }) });
  const { items, years } = await serverApi<{ items: EventCard[]; years: number[] }>(`/public/archive?${query}`);
  return (
    <SiteFrame tokens={DEFAULT_THEME}>
      <h1 className="text-4xl font-bold sm:text-5xl">Etkinlik arşivi</h1>
      <p className="mt-3 max-w-2xl text-lg text-muted">Her etkinlik kendi tasarımıyla saklanır: oyunlar, kazananlar, ekip ve fotoğraflar.</p>
      <form className="my-8 grid items-end gap-3 sm:grid-cols-[1fr_180px_auto]" role="search">
        <Input label="Etkinlik, oyun veya tema ara" name="ara" type="search" defaultValue={ara} maxLength={80} /><Select label="Yıl" name="yil" defaultValue={yil} placeholder="Bütün yıllar" options={years.map((y) => ({ value: String(y), label: String(y) }))} /><Button type="submit">Ara</Button>
      </form>
      <h2 className="sr-only">Etkinlikler</h2>
      {items.length ? <ul className="grid gap-5 md:grid-cols-2">{items.map((e) => <li key={e.slug} className="grid"><EventTile event={e} /></li>)}</ul> : <Empty title="Eşleşen etkinlik yok">Aramayı kısaltmayı veya yılı kaldırmayı dene.</Empty>}
    </SiteFrame>
  );
}
