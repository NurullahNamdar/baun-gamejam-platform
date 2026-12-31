import type { Metadata } from 'next';
import { AuditPage } from '@/features/settings/people';

export const metadata: Metadata = { title: 'İşlem geçmişi' };
export default function Page() { return <AuditPage />; }
