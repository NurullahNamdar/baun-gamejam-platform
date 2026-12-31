import type { Metadata } from 'next';
import { PayoutsPage } from '@/features/trainings/payouts';

export const metadata: Metadata = { title: 'Hakedişler' };
export default async function Page({ searchParams }: { searchParams: Promise<{ durum?: string }> }) { return <PayoutsPage initial={(await searchParams).durum === 'odeme' ? 'odeme' : 'sure'} />; }
