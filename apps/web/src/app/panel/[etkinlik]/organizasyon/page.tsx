import type { Metadata } from 'next';
import { OrganizationPage } from '@/features/org/org';

export const metadata: Metadata = { title: 'Görev ve lojistik' };
export default function Page() { return <OrganizationPage />; }
