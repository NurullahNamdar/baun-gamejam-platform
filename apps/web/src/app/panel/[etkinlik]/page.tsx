import type { Metadata } from 'next';
import { EventOverview } from '@/features/panel/home';

export const metadata: Metadata = { title: 'Genel bakış' };
export default function Page() { return <EventOverview />; }
