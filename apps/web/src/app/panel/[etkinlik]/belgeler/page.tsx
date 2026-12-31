import type { Metadata } from 'next';
import { CertificatesPage } from '@/features/community/certificates';

export const metadata: Metadata = { title: 'Belgeler' };
export default function Page() { return <CertificatesPage />; }
