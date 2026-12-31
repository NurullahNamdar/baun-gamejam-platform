import type { Metadata } from 'next';
import { TrainingsPage } from '@/features/trainings/trainings';

export const metadata: Metadata = { title: 'Eğitimler' };
export default function Page() { return <TrainingsPage />; }
