import type { Metadata } from 'next';
import { MyApplication } from '@/features/panel/my-application';

export const metadata: Metadata = { title: 'Başvurum' };
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ yeni?: string }> }) { return <MyApplication id={(await params).id} isNew={(await searchParams).yeni === '1'} />; }
