import type { Metadata } from 'next';
import { EventView, stageOf } from '@/features/site/event-view';
import { SiteFrame } from '@/features/site/frame';
import { serverApi } from '@/lib/server';
import type { EventPage, HomePage, Paged } from '@/lib/types';
import { ButtonLink } from '@/ui';

type Props = { params: Promise<{ slug: string }> };
const load = async ({ params }: Props) => serverApi<EventPage>(`/public/events/${encodeURIComponent((await params).slug)}`);

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { event } = await load(props);
  return { title: event.name, description: event.summary };
}

export default async function Page(props: Props) {
  const page = await load(props);
  const { slug } = page.event;
  const [photos, home] = await Promise.all([serverApi<Paged<{ id: string; altText: string }>>(`/public/events/${slug}/media?pageSize=4`), serverApi<HomePage>('/public/home')]);
  const has = (key: string) => page.theme.layout.sections.some((s) => s.key === key && s.visible);
  return (
    <SiteFrame wide tokens={page.theme.tokens} nav={[...(has('program') ? [{ href: `/etkinlik/${slug}#program`, label: 'Program' }] : []), ...(page.games.length ? [{ href: `/etkinlik/${slug}#games`, label: 'Oyunlar' }] : []), ...(photos.total ? [{ href: `/etkinlik/${slug}/galeri`, label: 'Galeri' }] : [])]}
      cta={stageOf(page) === 'APPLICATION' ? <ButtonLink href={`/etkinlik/${slug}/basvuru`}>Başvur</ButtonLink> : undefined}>
      <EventView page={page} archive={home.archive.filter((e) => e.slug !== slug)} photos={photos.items} />
    </SiteFrame>
  );
}
