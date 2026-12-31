import type { Metadata } from 'next';
import { ThemePage } from '@/features/settings/theme';

export const metadata: Metadata = { title: 'Görsel tema' };
export default function Page() { return <ThemePage />; }
