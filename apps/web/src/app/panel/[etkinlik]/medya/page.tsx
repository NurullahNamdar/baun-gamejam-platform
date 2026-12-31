import type { Metadata } from 'next';
import { MediaPage } from '@/features/community/media';

export const metadata: Metadata = { title: 'Paylaşımlar' };
export default function Page() { return <MediaPage />; }
