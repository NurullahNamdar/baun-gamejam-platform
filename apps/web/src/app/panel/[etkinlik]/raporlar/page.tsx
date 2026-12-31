import type { Metadata } from 'next';
import { ReportsPage } from '@/features/org/reports';

export const metadata: Metadata = { title: 'Raporlar' };
export default function Page() { return <ReportsPage />; }
