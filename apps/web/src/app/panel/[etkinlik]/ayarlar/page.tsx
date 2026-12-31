import type { Metadata } from 'next';
import { SettingsPage } from '@/features/settings/settings';

export const metadata: Metadata = { title: 'Etkinlik ayarları' };
export default function Page() { return <SettingsPage />; }
