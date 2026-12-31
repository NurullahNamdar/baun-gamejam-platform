import type { Metadata } from 'next';
import { QrScreen } from '@/features/trainings/attendance';

export const metadata: Metadata = { title: 'QR yoklama' };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <QrScreen id={(await params).id} />; }
