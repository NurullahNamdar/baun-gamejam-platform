import { DEFAULT_THEME } from '@gj/shared';
import { SiteFrame } from '@/features/site/frame';
import { ButtonLink } from '@/ui';

export default function NotFound() {
  return <SiteFrame tokens={DEFAULT_THEME}><div className="flex flex-col items-start gap-5 py-16"><p className="font-pixel text-7xl font-bold text-accent">404</p><h1 className="text-4xl font-bold">Bu bölüm haritada yok</h1><p className="max-w-lg text-lg text-muted">Sayfa kaldırılmış olabilir ya da görme yetkin olmayabilir.</p><ButtonLink href="/">Ana sayfaya dön</ButtonLink></div></SiteFrame>;
}
