'use client';
import type { ReactNode } from 'react';
import { useApi } from '@/lib/providers';
import { Failure, Skeleton } from '@/ui';

/** Yükleniyor, hata ve başarı durumlarını tek kalıpta toplar; içerik yalnızca veri geldiğinde çizilir. */
export function Load<T>({ path, rows, every, children }: { path: string; rows?: number; every?: number; children: (data: T) => ReactNode }) {
  const { data, error, refetch } = useApi<T>(path, { every });
  if (data !== undefined) return <>{children(data)}</>;
  return error ? <Failure error={error} onRetry={() => void refetch()} /> : <Skeleton rows={rows} />;
}
