import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { DemoLogins, LoginPanel, type DemoAccount } from '@/features/auth/forms';
import { safeNext } from '@/features/auth/session';
import { AuthShell } from '@/features/auth/shell';
import { currentUser, serverApi } from '@/lib/server';

export const metadata: Metadata = { title: 'Giriş' };
export default async function Page({ searchParams }: { searchParams: Promise<{ sonra?: string; yontem?: string }> }) {
  const { sonra, yontem } = await searchParams;
  const next = safeNext(sonra);
  if (await currentUser()) redirect(next);
  const accounts = await serverApi<DemoAccount[]>('/auth/demo');
  return (
    <AuthShell title="Giriş yap" text="Rolüne göre doğrudan kendi paneline yönlendirilirsin." aside={accounts.length > 0 && (
      <section aria-labelledby="demo"><h2 id="demo" className="text-3xl font-bold">Demo hesapları</h2><p className="mt-2 mb-7 text-muted">Tek tıkla gir, parola gerekmez. Bütün kişiler ve veriler sentetiktir, her gece başa döner.</p><DemoLogins accounts={accounts} next={next === '/panel' ? undefined : next} /></section>
    )}><LoginPanel next={next} demo={accounts.length > 0} initial={yontem === 'kod' ? 'code' : 'password'} /></AuthShell>
  );
}
