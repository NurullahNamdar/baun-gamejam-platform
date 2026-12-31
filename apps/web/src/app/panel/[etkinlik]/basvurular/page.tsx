import type { Metadata } from 'next';
import { ApplicationsPage } from '@/features/applications/review';

export const metadata: Metadata = { title: 'Başvurular' };
export default function Page() { return <ApplicationsPage />; }
