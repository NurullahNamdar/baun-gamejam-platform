import type { Metadata } from 'next';
import { BudgetPage } from '@/features/org/org';

export const metadata: Metadata = { title: 'Bütçe ve sponsorlar' };
export default function Page() { return <BudgetPage />; }
