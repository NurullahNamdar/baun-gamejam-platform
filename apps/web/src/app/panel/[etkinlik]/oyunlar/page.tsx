import type { Metadata } from 'next';
import { JamPage } from '@/features/jam/monitor';

export const metadata: Metadata = { title: 'Jam ve oyunlar' };
export default function Page() { return <JamPage />; }
