import type { Metadata } from 'next';
import { SelectionPage } from '@/features/applications/selection';

export const metadata: Metadata = { title: 'Seçim ve davetler' };
export default function Page() { return <SelectionPage />; }
