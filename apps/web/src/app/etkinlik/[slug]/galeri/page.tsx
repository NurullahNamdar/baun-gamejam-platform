import type { Metadata } from 'next';
import { SiteFrame } from '@/features/site/frame';
import { PublicGallery } from '@/features/site/gallery';
import { serverApi } from '@/lib/server';
import type { EventPage } from '@/lib/types';
import { ButtonLink } from '@/ui';

export const metadata: Metadata = { title: 'Galeri' };
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { event, theme } = await serverApi<EventPage>(`/public/events/${encodeURIComponent((await params).slug)}`);
  return (
    <SiteFrame tokens={theme.tokens} nav={[{ href: `/etkinlik/${event.slug}`, label: event.name }]}>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-4xl font-bold sm:text-5xl">Kareler</h1><p className="mt-2 text-muted">{event.name} boyunca katılımcıların herkese açık paylaştıkları.</p></div><ButtonLink variant="secondary" href={`/etkinlik/${event.slug}/duvar`}>Büyük ekran duvarı</ButtonLink></div>
      <PublicGallery slug={event.slug} />
    </SiteFrame>
  );
}
