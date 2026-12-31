import type { Metadata } from 'next';
import { MyPayouts } from '@/features/trainings/payouts';

export const metadata: Metadata = { title: 'Hakedişim' };
export default function Page() { return <MyPayouts />; }
