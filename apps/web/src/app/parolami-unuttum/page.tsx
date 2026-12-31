import type { Metadata } from 'next';
import { ForgotForm } from '@/features/auth/forms';
import { AuthShell } from '@/features/auth/shell';

export const metadata: Metadata = { title: 'Parola sıfırlama' };
export default function Page() { return <AuthShell title="Parolanı mı unuttun?" text="Hesabının e-postasını yaz, tek kullanımlık bir bağlantı gönderelim."><ForgotForm /></AuthShell>; }
