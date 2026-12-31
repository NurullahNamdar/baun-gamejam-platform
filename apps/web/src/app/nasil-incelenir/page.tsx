import { DEFAULT_THEME } from '@gj/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { DemoLogins, type DemoAccount } from '@/features/auth/forms';
import { SiteFrame } from '@/features/site/frame';
import { serverApi } from '@/lib/server';

export const metadata: Metadata = { title: 'Nasıl incelenir?' };
const A = ({ href, children }: { href: string; children: React.ReactNode }) => <Link href={href} className="font-semibold text-accent underline underline-offset-4">{children}</Link>;

export default async function Page() {
  const accounts = await serverApi<DemoAccount[]>('/auth/demo');
  const steps: [string, React.ReactNode][] = [
    ['Oturum açmadan', <>Ana sayfadaki etkinlikleri gez. <A href="/oyun/ters-2026">Ters Yüz</A> ve <A href="/oyun/fener-2025">Fener Bekçisi</A> tarayıcıda oynanır. <A href="/etkinlik/baun-game-jam-2024">2024</A> ve <A href="/etkinlik/baun-game-jam-2025">2025</A> arşivleri kendi tasarımlarını korur.</>],
    ['Yeni başvuru', <><A href="/etkinlik/baun-game-jam-2027/basvuru">Başvuru sayfasında</A> uydurma bir öğrenci adresi yaz (ör. 202412345678@ogr.balikesir.edu.tr). Doğrulama kodu <A href="/posta-kutusu">demo posta kutusuna</A> düşer. Transkript olarak herhangi bir PDF yüklenebilir.</>],
    ['Organizatör', <>Game Jam 2027 içinde adayları puanla, Kış Kampı içinde takımları üret, Yılbaşı Jam’i içinde bekleyen oyunu yayınla. Ayarlar ve Tema ekranlarında her kural değiştirilebilir.</>],
    ['Eğitmen ve katılımcı birlikte', <>Eğitmenle gir, Kış Kampı’ndaki “Prototip günü” oturumunda QR yoklamayı aç. Başka bir tarayıcıda katılımcı hesabıyla girip kodu telefonla okut ya da ekrandaki bağlantıyı aç. Aynı kod ikinci kez kabul edilmez.</>],
    ['Katılımcı', <>Yılbaşı Jam’i içinde takım çalışma alanı açık: görevler, günlük, destek talebi ve oyun teslimi. HTML5 oyun için içinde index.html olan bir ZIP yükle.</>],
    ['Jüri', <>Yılbaşı Jam’inde üç oyun değerlendirme bekliyor. Gönderilen puan kilitlenir ve diğer jüri üyelerine görünmez.</>],
    ['Sistem yöneticisi', <>Hesap açar, rol atar, yeni etkinliği eskisinin ayarlarından kopyalar. Demo verisini istediği an başa döndürebilir.</>],
  ];
  return (
    <SiteFrame tokens={DEFAULT_THEME}>
      <h1 className="text-4xl font-bold sm:text-5xl">Nasıl incelenir?</h1>
      <p className="mt-3 max-w-2xl text-lg text-muted">Platformda beş rol, beş etkinlik ve sentetik veriler hazır. Bir role tıklayınca o kişinin paneline girersin; değişikliklerin bu gece 04.00’te silinir.</p>
      <div className="mt-10 grid gap-12 lg:grid-cols-[1.1fr_1fr]">
        <section aria-labelledby="yol"><h2 id="yol" className="mb-5 text-2xl font-bold">Denenecekler</h2><dl className="divide-y border-y">{steps.map(([t, d]) => <div key={t} className="grid gap-1 py-4 sm:grid-cols-[170px_1fr] sm:gap-5"><dt className="font-bold">{t}</dt><dd className="text-muted">{d}</dd></div>)}</dl></section>
        {accounts.length > 0 && <section aria-labelledby="hesap"><h2 id="hesap" className="mb-5 text-2xl font-bold">Tek tıkla giriş</h2><DemoLogins accounts={accounts} /></section>}
      </div>
    </SiteFrame>
  );
}
