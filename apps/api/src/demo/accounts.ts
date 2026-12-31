/** Tek tıkla demo girişi (yalnızca DEMO_MODE açıkken). Hepsi sentetik kişilerdir; seed bu e-postalarla hesap açar. */
export const DEMO_ACCOUNTS = [
  { key: 'organizator', email: 'organizator@gamejam.test', name: 'Defne Aksoy', label: 'Organizatör', hint: 'Başvuruları değerlendirir, takımları ve sonuçları yönetir', path: '/panel' },
  { key: 'basvuran', email: '202313709900@ogr.balikesir.edu.tr', name: 'Elif Aydın', label: 'Başvuru sahibi', hint: 'Başvurusunu izler ve günceller', path: '/panel' },
  { key: 'katilimci', email: '202213709101@ogr.balikesir.edu.tr', name: 'Mert Kaya', label: 'Katılımcı', hint: 'Takım çalışma alanı, yoklama, oyun teslimi', path: '/panel' },
  { key: 'egitmen', email: 'egitmen@gamejam.test', name: 'Kerem Uslu', label: 'Eğitmen', hint: 'QR yoklama açar, materyal paylaşır, hakedişini görür', path: '/panel' },
  { key: 'juri', email: 'juri@gamejam.test', name: 'Selin Arda', label: 'Jüri', hint: 'Oyunları bağımsız puanlar', path: '/panel' },
  { key: 'yonetici', email: 'yonetici@gamejam.test', name: 'Sistem Yöneticisi', label: 'Sistem yöneticisi', hint: 'Hesapları ve etkinlikleri yönetir', path: '/panel' },
] as const;
export type DemoKey = (typeof DEMO_ACCOUNTS)[number]['key'];
