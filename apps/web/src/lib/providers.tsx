'use client';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Toaster } from '@/ui';
import { api, ApiError } from './api';

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 10_000, refetchOnWindowFocus: true, retry: (n, e) => n < 2 && (!(e instanceof ApiError) || e.status >= 500 || e.status === 0) } },
  }));
  return <QueryClientProvider client={client}>{children}<Toaster /></QueryClientProvider>;
}

/** GET isteği: anahtar her zaman yolun kendisidir. */
export function useApi<T>(path: string | null, options: { every?: number } = {}) {
  return useQuery<T>({ queryKey: [path], queryFn: () => api<T>(path!), enabled: path !== null, refetchInterval: options.every });
}
/** Yazma işleminden sonra verilen önekle başlayan bütün sorguları tazeler. */
export function useRefresh() {
  const client = useQueryClient();
  return (...prefixes: string[]) => client.invalidateQueries({ predicate: (q) => prefixes.some((p) => String(q.queryKey[0]).startsWith(p)) });
}
