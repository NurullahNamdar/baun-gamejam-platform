import type { Metadata } from 'next';
import { CreativePage } from '@/features/jam/workspace';

export const metadata: Metadata = { title: 'Yaratıcı girdiler' };
export default function Page() { return <CreativePage />; }
