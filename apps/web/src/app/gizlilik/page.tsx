import { DEFAULT_THEME } from '@gj/shared';
import type { Metadata } from 'next';
import { SiteFrame } from '@/features/site/frame';

export const metadata: Metadata = { title: 'Gizlilik' };
const ROWS = [
  ['Öğrenci numarası, telefon, not ortalaması', 'Başvuruyu değerlendirmek', 'O etkinliğin organizatörleri. Listede numara maskelenir.', 'Başvuru kaydıyla birlikte'],
  ['Transkript', 'Öğrencilik ve ders bilgisini doğrulamak', 'Başvuru sahibi ve o etkinliğin organizatörleri. Her açılış kayda geçer.', 'Sonuçlardan 180 gün sonra silinir (etkinliğe göre değişir)'],
  ['Eğitmen ücreti ve hakediş', 'Ödeme takibi', 'Kişinin kendisi ve organizatörler', 'Muhasebe kaydı olarak saklanır'],
  ['Fotoğraf ve video', 'Etkinlik paylaşımı', 'Paylaşan kişinin seçimine göre herkes ya da yalnızca etkinlik', 'Kaldırılana kadar'],
  ['Oy kaydı', 'Bir kişinin bir oy vermesini sağlamak', 'Yalnızca toplam sayılar görünür. IP adresi geri çevrilemeyen özet olarak tutulur.', 'Etkinlik kaydıyla birlikte'],
  ['Oturum ve giriş denemeleri', 'Hesap güvenliği', 'Sistem', '30 gün'],
];
export default function Page() {
  return (
    <SiteFrame tokens={DEFAULT_THEME}>
      <div className="max-w-4xl"><h1 className="text-4xl font-bold sm:text-5xl">Gizlilik</h1><p className="mt-3 text-lg text-muted">Hangi bilgiyi neden tuttuğumuz, kimin görebildiği ve ne zaman sildiğimiz.</p>
        <div className="mt-8 overflow-x-auto rounded-2xl border bg-surface" tabIndex={0} role="region" aria-label="Saklanan veriler"><table className="w-full min-w-[720px] text-left text-sm [&_td]:border-t [&_td]:p-4 [&_td]:align-top [&_th]:p-4"><thead><tr>{['Bilgi', 'Neden', 'Kim görür', 'Ne kadar'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{ROWS.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i} className={i ? 'text-muted' : 'font-semibold'}>{c}</td>)}</tr>)}</tbody></table></div>
        <div className="mt-8 space-y-3 text-muted"><p>Genel sayfalarda ve arşivde katılımcıların soyadı kısaltılır; iletişim bilgisi, öğrenci numarası, transkript, puan ve ücret hiçbir zaman yayınlanmaz.</p><p>Platform yalnızca oturum için zorunlu bir çerez kullanır; reklam veya izleme çerezi yoktur. Bu sürümdeki bütün kişiler sentetiktir.</p></div>
      </div>
    </SiteFrame>
  );
}
