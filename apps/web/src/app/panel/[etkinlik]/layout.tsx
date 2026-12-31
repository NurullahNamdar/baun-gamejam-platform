import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { requireUser } from '@/lib/server';

/** Rolü olmayan etkinliğin paneli yokmuş gibi davranır; API de aynı yanıtı verir. */
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ etkinlik: string }> }) {
  const slug = decodeURIComponent((await params).etkinlik);
  if (!(await requireUser()).events.some((e) => e.slug === slug)) notFound();
  return children;
}
