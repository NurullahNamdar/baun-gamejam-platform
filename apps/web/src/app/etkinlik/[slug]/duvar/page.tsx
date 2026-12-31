import type { Metadata } from 'next';
import { LiveWall } from '@/features/site/gallery';
import { serverApi } from '@/lib/server';
import { eventStyle } from '@/lib/theme';
import type { EventPage } from '@/lib/types';

export const metadata: Metadata = { title: 'Canlı duvar' };
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { event, theme } = await serverApi<EventPage>(`/public/events/${encodeURIComponent((await params).slug)}`);
  return <div style={eventStyle(theme.tokens)} className={`pattern-${theme.tokens.pattern}`}><LiveWall slug={event.slug} name={event.name} /></div>;
}
