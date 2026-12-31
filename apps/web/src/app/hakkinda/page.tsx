import { DEFAULT_THEME } from '@gj/shared';
import type { Metadata } from 'next';
import { SiteFrame } from '@/features/site/frame';

export const metadata: Metadata = { title: 'Proje hakkında' };
const PARTS = [
  ['Arayüz', 'Next.js, React ve Tailwind CSS. Vitrin sayfaları sunucuda üretilir, paneller tarayıcıda çalışır.'], ['API', 'NestJS. Her uç nokta tek bir denetimden geçer: hız sınırı, oturum, CSRF, rol ve etkinlik kapsamı.'], ['Veritabanı', 'PostgreSQL. Mükerrer kayıt, kontenjan, tek oy ve onaylı hakediş kuralları kısıt ve tetikleyicilerle de korunur.'],
  ['Arka plan', 'Ayrı bir işçi süreci e-postaları, hatırlatmaları, süresi dolan davetleri ve teslimleri yürütür.'], ['Oyunlar', 'HTML5 oyunlar ayrı bir adresten, sandbox içinde açılır. Oturum çerezine ve site verisine erişemez.'], ['Görseller', 'Örnek etkinliklerin kapakları ve kareleri kodla üretilmiş özgün piksel çizimlerdir.'],
];
export default function Page() {
  return (
    <SiteFrame tokens={DEFAULT_THEME}>
      <div className="max-w-4xl"><h1 className="text-4xl font-bold sm:text-5xl">Proje hakkında</h1><p className="mt-4 max-w-2xl text-lg text-muted">Bu platform, oyun geliştirme kampı ve Game Jam’in başvurudan arşive bütün sürecini tek yerde yürütür. İleri İnternet Programlama dersi için Nurullah Namdar tarafından geliştirildi.</p>
        <dl className="mt-10 grid gap-x-10 gap-y-7 sm:grid-cols-2">{PARTS.map(([t, d]) => <div key={t} className="border-t pt-4"><dt className="font-heading text-xl font-bold">{t}</dt><dd className="mt-1 text-muted">{d}</dd></div>)}</dl></div>
    </SiteFrame>
  );
}
