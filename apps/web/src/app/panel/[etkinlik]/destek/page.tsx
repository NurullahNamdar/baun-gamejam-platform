import type { Metadata } from 'next';
import { TicketsPage } from '@/features/jam/tickets';

export const metadata: Metadata = { title: 'Destek talepleri' };
export default function Page() { return <TicketsPage />; }
