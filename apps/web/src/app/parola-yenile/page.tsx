import type { Metadata } from 'next';
import { PasswordForm } from '@/features/auth/forms';
import { safeNext } from '@/features/auth/session';
import { AuthShell } from '@/features/auth/shell';

export const metadata: Metadata = { title: 'Yeni parola belirle', robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string; sonra?: string }> }) {
  const { t = '', sonra } = await searchParams;
  return <AuthShell title="Yeni parola belirle" text="Bağlantı bir kez kullanılabilir. Parola değişince diğer cihazlardaki oturumların kapanır."><PasswordForm token={t} mode="reset" next={safeNext(sonra)} /></AuthShell>;
}
