# 05 · Tasarım sistemi

> Kaynak: claude.ai'deki "BAÜN Game Jam Platformu — Görsel Kimlik Taslakları" tuvali. Claude Code tuvali göremez; bu belge ve `docs/tasarim/taslaklar/` altındaki HTML dosyaları tuvalin repodaki karşılığıdır.
> Taslak HTML'ler **referanstır**: düzen, renk ve tipografi esas alınır, kod birebir kopyalanmaz (içlerindeki `{{accent}}` gibi ifadeler taslak aracının sözdizimidir).

## 1. İki katman

| Katman | Nerede | Karakter |
|---|---|---|
| **1 · Platform kabuğu** | `(panel)` ve `(auth)` rotaları: organizatör, eğitmen, jüri, katılımcı panelleri, formlar, tablolar | BAÜN kurumsal renkleri, sade, yoğun veriyi okunur kılar. Açık ve koyu tema |
| **2 · Etkinlik vitrini** | `(vitrin)` rotaları: etkinlik ana sayfası, geri sayım, oyun galerisi ve oyun sayfaları, canlı paylaşım duvarı, arşiv | Her etkinliğin kendi teması (`event_theme`). Koyu "gece" zemin, neon aksan ve piksel dokunuşları varsayılan temadır |

Kurallar:
- Kabuk token'ları koddadır (`apps/web/src/theme/shell.css`). Vitrin token'ları çalışma anında `event_theme.tokens` içinden CSS değişkeni olarak enjekte edilir.
- Vitrin teması kabuğu **etkilemez**. Panellerde yalnızca küçük bir etkinlik rozeti (etkinlik ana rengiyle) görünür.
- BAÜN logosuna efekt, gölge, degrade eklenmez; düşük kontrastlı zeminde kullanılmaz. Logo yoksa "BAÜN" kısaltması Montserrat ExtraBold ile yazılır (Kurumsal Kimlik Kılavuzu).

## 2. Renk token'ları

### 2.1 Kabuk · açık tema
| Token | Değer | Kullanım |
|---|---|---|
| `--bg` | `#F6F7FB` | Sayfa zemini |
| `--surface` | `#FFFFFF` | Kart, tablo, form |
| `--surface-2` | `#F3F2FB` | Seçili satır, vurgu zemini |
| `--border` | `#E2E4EE` | Kart ve tablo çizgileri |
| `--border-input` | `#D4D7E3` | Form alanları |
| `--text` | `#16133A` | Ana metin (mürekkep) |
| `--text-muted` | `#5B5F7A` | İkincil metin |
| `--primary` | `#302768` | BAÜN lacivert: birincil buton, aktif menü |
| `--primary-fg` | `#FFFFFF` | Birincil buton metni |
| `--accent` | `#31B7BC` | BAÜN turkuaz: **yalnızca dolgu** (çubuk, ikon zemini), metin olarak kullanılmaz |
| `--link` | `#0E7C80` | Koyu turkuaz: bağlantı ve turkuaz metin |
| `--warning` | `#F28F25` | BAÜN turuncu: dolgu ve vurgu |
| `--danger-text` | `#A32416` | Hata metni |
| `--danger-border` | `#C4321F` | Hatalı alan çerçevesi |
| `--danger-bg` | `#FDECEA` | Tehlikeli buton zemini |

### 2.2 Kabuk · koyu tema
| Token | Değer |
|---|---|
| `--bg` | `#0F0D24` |
| `--surface` | `#18163A` |
| `--border` | `#2B2858` |
| `--text` | `#ECEBFA` |
| `--text-muted` | `#A7A9C4` |
| `--primary` | `#31B7BC` (koyu temada birincil buton turkuaz) |
| `--primary-fg` | `#0F0D24` |
| `--link` | `#31B7BC` |
| `--progress` | `#8F86E8` (lacivert çubukların koyu karşılığı) |

### 2.3 Durum rozetleri (iki temada aynı anlam)
| Anlam | Zemin / metin (açık) | Örnek durumlar |
|---|---|---|
| Nötr | `#ECEDF3` / `#44475F` | Taslak, Beklemede, Sürüm N |
| Olumlu | `#DDF3F3` / `#0B5E61` | Yayında, Asil, Onaylandı, Öncelikli sınıf |
| Dikkat | `#FDEBD6` / `#8A4A05` | Yedek, Ödeme bekliyor, Önceki yıl reddedildi |
| Olumsuz | `#FDECEA` / `#9F1D12` | Reddedildi, İptal |
| Kurumsal | `#E6E4F5` / `#302768` | Arşiv, Ödendi |
| Kesin | `#302768` / `#FFFFFF` | Jüriye kesinleşti |

Rozetler yalnızca renge dayanmaz; her zaman metin içerir.

### 2.4 Vitrin · varsayılan etkinlik teması ("gece + neon")
| Token | Değer | Not |
|---|---|---|
| `--ev-bg` | `#0B0A1F` | Gece zemin; ızgara deseni: 32 px, turkuaz %8 opaklık |
| `--ev-surface` | `#14123A` | Kart |
| `--ev-border` | `#2B2858` | |
| `--ev-text` | `#ECEBFA` | |
| `--ev-text-muted` | `#B9BAD3` | |
| `--ev-accent` | `#31B7BC` | Etkinlik ana rengi (organizatör değiştirir) |
| `--ev-accent-2` | `#F28F25` | İkinci renk (geri sayım saniyesi, kilit ikonu) |
| `--ev-accent-fg` | `#0B0A1F` | Aksan üzerindeki metin |

**Tema düzenleyici kuralı:** Organizatör renk seçtiğinde metin/zemin çiftleri için kontrast oranı hesaplanır. 4.5:1 altındaki çiftler kaydedilemez, düzenleyici uygun bir ön plan rengi önerir. Renk değerleri yalnızca `#RRGGBB` biçiminde kabul edilir.

### 2.5 Kontrast doğrulaması (WCAG 2.x)
| Çift | Oran |
|---|---|
| Metin / zemin (açık) | 16.5:1 |
| İkincil metin / yüzey (açık) | 6.2:1 |
| Bağlantı `#0E7C80` / beyaz | 4.98:1 |
| Beyaz / lacivert buton | 13.0:1 |
| Metin / zemin (koyu) | 16.2:1 |
| İkincil / yüzey (koyu) | 7.5:1 |
| Gece zemin / turkuaz CTA | 8.0:1 |
| Gece zemin / turuncu | 8.1:1 |
| Tüm rozet çiftleri | 5.9:1 – 10.4:1 |

Hepsi AA (4.5:1) eşiğini geçer. **Turkuaz `#31B7BC` açık zeminde metin olarak kullanılmaz** (yaklaşık 2.4:1).

## 3. Tipografi

| Rol | Yazı tipi | Ağırlık | Not |
|---|---|---|---|
| Başlık | Space Grotesk | 500, 700 | h1 panel 32 px, vitrin 64 px; `letter-spacing: -0.02em` |
| Metin, form, tablo | Inter | 400, 500, 600, 700 | Gövde 15–16 px, tablo 14 px, etiket 12–13 px |
| Sayaç ve rozet | Jersey 15 | 400 | Rakamlar ve kısa etiketler. Taslaktaki Pixelify Sans'ın 2 ve 5 rakamları 8'e benzediği için uygulamada değiştirildi; Jersey 15 Türkçe karakterleri de destekler |
| BAÜN kısaltması | Montserrat | 800 | Kurumsal kılavuz gereği |

- Yazı tipleri Fontsource paketleriyle kendi sunucumuzdan sunulur (harici istek yok, CSP sade kalır).
- Vitrin temasında yazı tipi değişebilir, ama yalnızca izinli listeden: Space Grotesk, Inter, Pixelify Sans, Silkscreen, Bricolage Grotesque, Outfit. Liste `packages/shared` içindedir ve Türkçe karakter desteği kontrol edilmiştir.

## 4. Boyut, aralık, köşe

- Aralık ölçeği: 4, 8, 12, 16, 20, 24, 32, 48, 64, 72 px.
- Köşe: buton ve input 10 px, kart 14–20 px, rozet tam yuvarlak.
- Dokunma hedefi en az 44×44 px (buton, sayfalama, alt menü).
- Panel içeriği en fazla 1440 px, vitrin içeriği en fazla 1200 px genişlikte. Mobilde 24 px yan boşluk.
- Gölge kullanılmaz; ayrım çizgi ve zemin tonuyla yapılır.

## 5. Bileşenler ve durumlar

shadcn/ui (Radix) temel alınır; renkler yukarıdaki token'lara bağlanır.

| Bileşen | Zorunlu durumlar |
|---|---|
| Buton | birincil, ikincil (çerçeveli), tehlikeli; yükleniyor (spinner + "Kaydediliyor…"), devre dışı (gerekçesi tooltip ile: "Süre doldu") |
| Form alanı | etiket (her zaman görünür), yardım metni, hata (alan çerçevesi + altında metin + `aria-describedby`), zorunlu işareti |
| Tablo | sunucu tarafı sıralama ve sayfalama, seçili satır, boş durum, yükleniyor iskeleti, yatay kaydırma kutusu |
| Kontenjan çubuğu | etiket + "14 / 16" + çubuk; doluysa turkuaz |
| Rozet | §2.3 |
| Boş durum | ikon + tek cümle + (varsa) birincil eylem |
| Hata durumu | kullanıcı dostu mesaj + `requestId` + tekrar dene |
| Onay penceresi | kritik işlemler: kabul/ret, listeyi kesinleştir, sürümü kesinleştir, belge iptali, takım üretimini onayla, ödeme onayı. Geri alınamazsa açıkça yazar |
| Bildirim (toast) | başarı ve hata; ekran okuyucuya `aria-live` ile duyurulur |
| Geri sayım | Jersey 15 rakamlar, birim etiketleri Inter; süre dolunca metne döner |

İkonlar: Lucide (shadcn ile gelir), çizgi stili; emoji kullanılmaz.

## 6. Ekranlar (taslaklar)

| Taslak | Dosya | Notlar |
|---|---|---|
| Görsel sistem | `taslaklar/Main.dc.html` | Token'lar, tipografi, butonlar, form hatası, rozetler |
| Etkinlik vitrini | `taslaklar/Vitrin.dc.html` | Üst menü, hero + geri sayım + kilitli tema kutusu, etkinlik akışı (4 aşama, aktif olan vurgulu), kamp eğitimleri, kimler başvurabilir, geçmiş jam'ler (her kart kendi temasıyla), destekçiler, SSS, alt bilgi. Mobilde tek sütun |
| Organizatör paneli: aday değerlendirme | `taslaklar/Panel.dc.html` | Sol menü + etkinlik seçici, kontenjan kartları, filtre çubuğu (öncelikli sınıflar, önceki yıl reddedilenler), aday tablosu (öğrenci numarası maskeli), sağda puanlama paneli (ağırlıklı kriterler, GitHub kesinti uyarısı, özel not, taslak/onayla) |
| Mobil | `taslaklar/Mobil.dc.html` | Açık temada başvuru durumu (adım adım ilerleme, transkript kartı, düzenle butonu); koyu temada QR yoklama (vizör, başarı mesajı, devam oranı ve eşik çizgisi). Alt menü 4 öğe |

Taslaklarda bilinmeyen içerik `[TARİH]`, `[EĞİTMEN]` gibi yer tutucularla gösterildi; uygulamada bu alanlar etkinlik verisinden gelir.

## 7. Erişilebilirlik kontrol listesi
- [ ] Tüm etkileşimler klavyeyle yapılabiliyor, odak halkası görünür (`--link` rengi, 2 px)
- [ ] Her form alanının `<label>`'ı var; hatalar `aria-invalid` ve `aria-describedby` ile bağlı
- [ ] Sayfa başına tek `h1`, başlık sırası atlanmıyor
- [ ] İkon butonlarında `aria-label` var
- [ ] Renk tek başına anlam taşımıyor
- [ ] `prefers-reduced-motion` açıkken animasyonlar (tema açıklama, geri sayım) sadeleşiyor
- [ ] axe taraması E2E testlerinde kritik ihlal vermiyor
