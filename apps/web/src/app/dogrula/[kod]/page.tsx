import { DEFAULT_THEME } from '@gj/shared';
import { BadgeCheck, BadgeX } from 'lucide-react';
import type { Metadata } from 'next';
import { SiteFrame } from '@/features/site/frame';
import { date } from '@/lib/format';
import { serverApi } from '@/lib/server';
import { cx } from '@/lib/cx';

export const metadata: Metadata = { title: 'Belge doğrulama sonucu', robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ kod: string }> }) {
  const c = await serverApi<{ status: 'VALID' | 'REVOKED'; serialNo: string; type: string; event: string; issuedAt: string; revokedAt: string | null; name: string }>(`/public/certificates/${encodeURIComponent((await params).kod)}`);
  const valid = c.status === 'VALID', Icon = valid ? BadgeCheck : BadgeX;
  return (
    <SiteFrame tokens={DEFAULT_THEME}>
      <div className={cx('mx-auto max-w-xl rounded-[24px] border-2 bg-surface p-7 sm:p-9', valid ? 'border-accent' : 'border-danger-border')}>
        <Icon className={cx('size-14', valid ? 'text-accent' : 'text-danger')} aria-hidden /><h1 className="mt-4 text-3xl font-bold">{valid ? 'Belge geçerli' : 'Belge iptal edilmiş'}</h1><p className="mt-2 text-muted">{valid ? 'Bu belge BAÜN Game Jam Platformu tarafından düzenlenmiştir.' : `Belge ${date(c.revokedAt!)} tarihinde iptal edildi ve artık geçerli değildir.`}</p>
        <dl className="mt-7 divide-y border-y">{[['Ad', c.name], ['Belge', c.type], ['Etkinlik', c.event], ['Düzenlenme', date(c.issuedAt)], ['Belge no', c.serialNo]].map(([k, v]) => <div key={k} className="flex justify-between gap-5 py-3"><dt className="text-muted">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>)}</dl><p className="mt-5 text-[13px] text-muted">Kişisel verileri korumak için soyadı kısaltılır; tam ad yalnızca belgenin üzerinde yer alır.</p>
      </div>
    </SiteFrame>
  );
}
