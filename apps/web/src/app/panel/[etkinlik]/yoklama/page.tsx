import type { Metadata } from 'next';
import { CheckInPage } from '@/features/trainings/attendance';

export const metadata: Metadata = { title: 'Yoklama' };
export default async function Page({ searchParams }: { searchParams: Promise<{ k?: string }> }) { return <CheckInPage initial={(await searchParams).k ?? null} />; }
