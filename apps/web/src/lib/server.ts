import 'server-only';
import { cookies, headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import type { CurrentUser } from './types';

const base = process.env.INTERNAL_API_URL ?? 'http://localhost:3001';

/** Sunucu bileşenlerinden API çağrısı. Ziyaretçinin IP'si iletilir ki hız sınırı web sunucusunu değil kişiyi saysın. */
export async function serverApi<T>(path: string, withSession = false): Promise<T> {
  const incoming = await headers();
  const response = await fetch(`${base}/api/v1${path}`, {
    cache: 'no-store',
    headers: { 'x-forwarded-for': incoming.get('x-forwarded-for') ?? '127.0.0.1', ...(withSession && { cookie: (await cookies()).toString() }) },
  });
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error(`API ${response.status}`);
  return response.json() as Promise<T>;
}

export const currentUser = cache(async (): Promise<CurrentUser | null> => {
  const jar = await cookies();
  if (!jar.has('gj_session') && !jar.has('__Host-gj')) return null;
  return (await serverApi<{ user: CurrentUser | null }>('/auth/me', true)).user;
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await currentUser();
  if (!user) redirect(`/giris?sonra=${encodeURIComponent((await headers()).get('x-path') ?? '/panel')}`);
  return user;
}
