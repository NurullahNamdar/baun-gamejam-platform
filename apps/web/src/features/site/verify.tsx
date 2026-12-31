'use client';
import { useRouter } from 'next/navigation';
import { Button, Input } from '@/ui';

export function VerifyForm() {
  const router = useRouter();
  return <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); const raw = String(new FormData(e.currentTarget).get('kod')).trim(); router.push(`/dogrula/${encodeURIComponent(raw.split('/').pop()!)}`); }}><Input className="flex-1 basis-64" label="Doğrulama kodu veya bağlantısı" name="kod" required hint="Belgedeki QR kodu telefonunla okutman yeterli; kod elle de yazılabilir." /><Button type="submit" className="mb-6">Doğrula</Button></form>;
}
