import type { Metadata } from 'next';
import { AnnouncementsPage } from '@/features/community/announcements';

export const metadata: Metadata = { title: 'Duyurular' };
export default function Page() { return <AnnouncementsPage />; }
