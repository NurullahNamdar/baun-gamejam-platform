import { DEFAULT_THEME } from '@gj/shared';
import type { Metadata } from 'next';
import { SiteFrame } from '@/features/site/frame';
import { VerifyForm } from '@/features/site/verify';

export const metadata: Metadata = { title: 'Belge doğrula' };
export default function Page() { return <SiteFrame tokens={DEFAULT_THEME}><div className="max-w-2xl"><h1 className="text-4xl font-bold sm:text-5xl">Belge doğrula</h1><p className="mt-3 mb-8 text-lg text-muted">Bir belgenin bu platformda düzenlenip düzenlenmediğini ve hâlâ geçerli olup olmadığını gösterir.</p><VerifyForm /></div></SiteFrame>; }
