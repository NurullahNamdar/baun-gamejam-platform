/** Sentetik kişi üreteci. Adlar rastgele birleştirilir; gerçek bir öğrenciye ait bilgi içermez. */
const FIRST = ['Ada', 'Ahmet', 'Alp', 'Arda', 'Aslı', 'Atlas', 'Ayşe', 'Barış', 'Bade', 'Berk', 'Beren', 'Burak', 'Can', 'Cansu', 'Cem', 'Ceren', 'Çağla', 'Deniz', 'Derya', 'Doruk', 'Duru', 'Ece', 'Efe', 'Ege', 'Ekin', 'Emir', 'Emre', 'Eren', 'Esra', 'Eylül', 'Furkan', 'Gizem', 'Gökçe', 'Hakan', 'Hazal', 'Ilgın', 'Irmak', 'İdil', 'İpek', 'Kaan', 'Kayra', 'Lara', 'Melis', 'Mina', 'Murat', 'Naz', 'Nehir', 'Onur', 'Ozan', 'Öykü', 'Pelin', 'Poyraz', 'Rüzgar', 'Sarp', 'Seda', 'Selim', 'Simge', 'Su', 'Şevval', 'Tuna', 'Umut', 'Yağız', 'Yiğit', 'Zeynep'];
const LAST = ['Akın', 'Aktaş', 'Arslan', 'Ateş', 'Avcı', 'Aydoğan', 'Balcı', 'Başar', 'Bulut', 'Candan', 'Coşkun', 'Çakır', 'Çetin', 'Demirci', 'Doğan', 'Duman', 'Erdem', 'Ergin', 'Güler', 'Güneş', 'Işık', 'Kaplan', 'Karaca', 'Keskin', 'Kılıç', 'Koçak', 'Korkmaz', 'Kurt', 'Özcan', 'Özdemir', 'Özgür', 'Polat', 'Sezer', 'Soylu', 'Şahin', 'Şen', 'Taş', 'Tekin', 'Toprak', 'Tunç', 'Uçar', 'Uysal', 'Ünal', 'Vural', 'Yalçın', 'Yaman', 'Yavuz', 'Yıldız'];

export const FACULTIES: Record<string, string[]> = {
  'Mühendislik Fakültesi': ['Bilgisayar Mühendisliği', 'Elektrik-Elektronik Mühendisliği', 'Endüstri Mühendisliği', 'Makine Mühendisliği'],
  'Fen-Edebiyat Fakültesi': ['Matematik', 'Fizik', 'Türk Dili ve Edebiyatı'],
  'Güzel Sanatlar Fakültesi': ['Grafik', 'Resim', 'Müzik'],
  'Mimarlık Fakültesi': ['Mimarlık', 'İç Mimarlık'],
  'Necatibey Eğitim Fakültesi': ['Bilgisayar ve Öğretim Teknolojileri', 'Resim-İş Eğitimi'],
};
export const DESIGNER_DEPARTMENTS = ['Grafik', 'Resim', 'Müzik', 'Mimarlık', 'İç Mimarlık', 'Resim-İş Eğitimi'];

export class Random {
  constructor(private state: number) {}
  next(min = 0, max = 1): number {
    this.state = (this.state * 1_664_525 + 1_013_904_223) >>> 0;
    return min + (this.state / 4_294_967_296) * (max - min);
  }
  int(min: number, max: number): number { return Math.floor(this.next(min, max + 1)); }
  pick<T>(items: readonly T[]): T { return items[this.int(0, items.length - 1)]!; }
  chance(p: number): boolean { return this.next() < p; }
}

export interface Person { fullName: string; studentNo: string; email: string; phone: string; classYear: number; isDesigner: boolean; department: string; github: string | null; portfolio: string | null }

const ascii = (s: string) => s.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

export function* people(random: Random): Generator<Person, never> {
  const used = new Set<string>();
  for (let n = 0; ; n++) {
    let fullName = '';
    do fullName = `${random.pick(FIRST)} ${random.pick(LAST)}`; while (used.has(fullName));
    used.add(fullName);
    const classYear = random.pick([1, 2, 2, 2, 3, 3, 3, 4, 4]);
    const isDesigner = n % 3 === 2;
    const department = isDesigner ? random.pick(DESIGNER_DEPARTMENTS) : random.pick(['Bilgisayar Mühendisliği', 'Bilgisayar Mühendisliği', 'Bilgisayar Mühendisliği', 'Elektrik-Elektronik Mühendisliği', 'Endüstri Mühendisliği', 'Matematik', 'Bilgisayar ve Öğretim Teknolojileri']);
    const studentNo = `${2027 - classYear}137${String(10_001 + n * 7).padStart(5, '0')}`;
    yield {
      fullName, studentNo, email: `${studentNo}@ogr.balikesir.edu.tr`, phone: `0500 000 ${String(1000 + n).slice(0, 2)} ${String(1000 + n).slice(2)}`, classYear, isDesigner, department,
      github: !isDesigner && random.chance(0.75) ? `ornek-${ascii(fullName)}` : null, portfolio: random.chance(isDesigner ? 0.85 : 0.25) ? `https://example.com/portfolyo/${ascii(fullName)}` : null,
    };
  }
}

export const MOTIVATIONS = [
  'Oyun fikirlerimi hep defterde bırakıyorum. Bir takımla bitmiş bir oyun ortaya çıkarmak istiyorum.', 'Derslerde öğrendiğim nesne yönelimli programlamayı gerçek bir projede denemek istiyorum.', 'Piksel çizim yapıyorum ama çizimlerimin bir oyunun içinde hareket ettiğini hiç görmedim.',
  'Geçen yıl arkadaşlarım katıldı, anlattıkları ekip ortamını yaşamak istiyorum.', 'Oyun müziği ve ses efekti üretiyorum. Bir oyunun atmosferini baştan kurmak beni heyecanlandırıyor.', 'Mezun olmadan önce portfolyoma ekleyebileceğim, bitmiş bir iş yapmak istiyorum.',
  'Kısa sürede karar almayı ve takım içinde iş bölümünü öğrenmek istiyorum.', 'Seviye tasarımına ilgim var; mimarlık eğitimimin mekân kurmada işe yarayacağını düşünüyorum.', 'Unity ile iki küçük prototip yaptım, ikisini de bitiremedim. Bu kez bitirmek istiyorum.',
];
export const EXPERIENCES = ['Unity ile iki küçük prototip geliştirdim.', 'Godot’ta platform oyunu denedim.', 'Daha önce oyun geliştirmedim ama web projeleri yaptım.', 'Bir Game Jam’e uzaktan katıldım, demo seviyesinde bir oyun çıkardık.', 'Aseprite ile karakter ve ortam çizimleri hazırlıyorum.', 'Blender’da düşük poligonlu modeller yapıyorum.', 'Phaser ile tarayıcıda çalışan bir bulmaca yaptım.'];
export const REVIEW_NOTES = ['Transkript düzenli, matematik dersleri güçlü.', 'Portfolyo etkileyici, tarz tutarlı.', 'Motivasyon metni özgün; takım çalışması vurgusu iyi.', 'GitHub’da bitmiş proje az ama düzenli commit var.', 'Deneyimi az, öğrenme isteği yüksek.', 'Tasarım tarafında ses üretebiliyor, takıma değer katar.'];
