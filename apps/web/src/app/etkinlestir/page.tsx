import type { Metadata } from 'next';
import { PasswordForm } from '@/features/auth/forms';
import { safeNext } from '@/features/auth/session';
import { AuthShell } from '@/features/auth/shell';

export const metadata: Metadata = { title: 'Hesabını etkinleştir', robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string; sonra?: string }> }) {
  const { t = '', sonra } = await searchParams;
  return <AuthShell title="Hesabını etkinleştir" text="Kabul edildin. Paneline girmek için bir parola belirle."><PasswordForm token={t} mode="activate" next={safeNext(sonra)} /></AuthShell>;
}
