import type { Metadata } from 'next';
import { TrainingPage } from '@/features/trainings/trainings';

export const metadata: Metadata = { title: 'Oturum' };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <TrainingPage id={(await params).id} />; }
