import type { Metadata } from 'next';
import { JuryPage } from '@/features/jury/jury';

export const metadata: Metadata = { title: 'Değerlendirmelerim' };
export default function Page() { return <JuryPage />; }
