import type { Metadata } from 'next';
import { MyCertificates } from '@/features/panel/home';

export const metadata: Metadata = { title: 'Belgelerim' };
export default function Page() { return <MyCertificates />; }
