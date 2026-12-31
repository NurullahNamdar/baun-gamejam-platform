import type { Metadata } from 'next';
import { MembersPage } from '@/features/settings/people';

export const metadata: Metadata = { title: 'Ekip ve roller' };
export default function Page() { return <MembersPage />; }
