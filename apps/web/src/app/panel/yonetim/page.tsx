import type { Metadata } from 'next';
import { AdminPage } from '@/features/admin/admin';

export const metadata: Metadata = { title: 'Sistem yönetimi' };
export default function Page() { return <AdminPage />; }
