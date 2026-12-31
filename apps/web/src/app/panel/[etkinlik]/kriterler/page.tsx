import type { Metadata } from 'next';
import { CriteriaPage } from '@/features/settings/criteria';

export const metadata: Metadata = { title: 'Form ve kriterler' };
export default function Page() { return <CriteriaPage />; }
