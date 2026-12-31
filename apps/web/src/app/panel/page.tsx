import type { Metadata } from 'next';
import { PanelHome } from '@/features/panel/home';

export const metadata: Metadata = { title: 'Panel' };
export default function Page() { return <PanelHome />; }
