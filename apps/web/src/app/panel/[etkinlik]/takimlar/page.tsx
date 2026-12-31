import type { Metadata } from 'next';
import { TeamsPage } from '@/features/jam/teams';

export const metadata: Metadata = { title: 'Takımlar' };
export default function Page() { return <TeamsPage />; }
