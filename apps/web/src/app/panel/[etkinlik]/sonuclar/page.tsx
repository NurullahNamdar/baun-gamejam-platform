import type { Metadata } from 'next';
import { ResultsPage } from '@/features/jury/jury';

export const metadata: Metadata = { title: 'Jüri ve sonuçlar' };
export default function Page() { return <ResultsPage />; }
