'use client';
import { Failure } from '@/ui';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <main id="icerik" className="mx-auto max-w-xl px-5 py-24"><h1 className="sr-only">Hata</h1><Failure error={null} onRetry={reset} /></main>;
}
