import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PanelShell } from '@/features/panel/shell';
import { requireUser } from '@/lib/server';

export const metadata: Metadata = { title: { default: 'Panel', template: '%s · Panel' }, robots: { index: false } };
export default async function Layout({ children }: { children: ReactNode }) { return <PanelShell user={await requireUser()}>{children}</PanelShell>; }
