import type { Metadata } from 'next';
import { WorkspacePage } from '@/features/jam/workspace';

export const metadata: Metadata = { title: 'Takımım' };
export default function Page() { return <WorkspacePage />; }
