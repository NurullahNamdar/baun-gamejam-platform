# 04 · Tehdit analizi

> Yöntem: STRIDE. Referans: OWASP ASVS 5.0 ve OWASP Cheat Sheet Series. Önlemlerin testleri [08](08-test-raporu.md), denetim sonuçları [07](07-guvenlik-raporu.md) numaralı belgededir.

## 1. Korunan varlıklar

| Varlık | Neden önemli | Nerede |
|---|---|---|
| Transkript, not ortalaması, öğrenci numarası, telefon | Kişisel veri | `applications`, `private` alanı |
| Hakediş tutarları | Kişisel ve mali veri | `payouts`, `payout_adjustments` |
| Organizatör özel notu, jüri puanı | Sızarsa süreç tarafsızlığını yitirir | `application_reviews`, `jury_scores` |
| Jam teması, sonuçlar | Erken sızarsa yarışma adaleti bozulur | `jam_themes`, `awards` |
| Oturum ve tek kullanımlık bağlantılar | Hesap ele geçirme | `sessions`, `auth_tokens` |
| Kontenjan, oy, yoklama kayıtları | Sonucu değiştirir | ilgili tablolar |

## 2. Güven sınırları

```mermaid
flowchart LR
  subgraph I[İnternet, güvenilmez]
    Z[Ziyaretçi] ; O[Yüklenen oyun kodu]
  end
  subgraph D[Sunucu, yalnızca Caddy dışarı açık]
    C[Caddy] --> W[web] --> A[api]
    C --> A
    A --> V[(PostgreSQL)] ; A --> F[(Dosyalar)]
  end
  Z -->|1 HTTPS| C
  O -->|2 ayrı adres, sandbox| C
  A -->|3 dış servis| G[GitHub, SMTP]
```

1. Tarayıcıdan gelen her şey güvenilmezdir: gövde, dosya, kimlik, saat.
2. Yüklenen oyun, başka bir katılımcının yazdığı koddur; ana siteyle aynı kökende hiç çalışmaz.
3. Dış servis yanıtı şemayla doğrulanır; yavaşlığı veya kesintisi ana akışı durdurmaz.

## 3. Tehditler ve önlemler

| # | Tür | Tehdit | Önlem | Kalan risk |
|---|---|---|---|---|
| T1 | Kimlik taklidi | Parola denemesi | argon2id; 15 dakikada hesap başına 5, IP başına 30 hatalı deneme sınırı; IP hız sınırı | Dağıtık denemede hesap geçici kilitlenebilir |
| T2 | Kimlik taklidi | Oturum çalınması | HttpOnly, Secure, `__Host-` çerez; 24 saat boşta kalma sınırı; iptal edilebilir sunucu oturumu; nonce'lu CSP | Kullanıcının cihazı ele geçirilirse |
| T3 | Kimlik taklidi | Bağlantı veya kodun yeniden kullanılması | Özet saklama, atomik tek kullanım, süre, kodda 5 deneme; gönderilen e-postanın kopyasından belirteç silinir | — |
| T4 | Kimlik taklidi | Başkasının adına başvuru | BAÜN e-postasına kod, e-posta ile öğrenci numarasının eşleşmesi | OBS doğrulaması yok, öğrencilik durumu transkriptten kontrol edilir |
| T5 | Kurcalama | CSRF | SameSite=Lax, oturuma bağlı belirteç, `Origin` kontrolü | — |
| T6 | Kurcalama | SQL enjeksiyonu | Yalnızca parametreli sorgu; sıralama ve süzgeç alanları izin listesinden | — |
| T7 | Kurcalama | XSS | React kaçışı; Markdown yalnızca güvenli alt küme olarak React öğesine çevrilir, ham HTML hiç basılmaz; nonce ve `strict-dynamic` CSP | `style-src 'unsafe-inline'` açık (tema değişkenleri için) |
| T8 | Kurcalama | Tema üzerinden CSS enjeksiyonu | Renk onaltılık, yazı tipi ve desen izin listesinden | — |
| T9 | Kurcalama | Onaylı hakediş, jüri puanı veya kesin sürümün değişmesi | Servis kontrolü ve veritabanı tetikleyicisi | Veritabanı yöneticisi tetikleyiciyi kapatabilir |
| T10 | Kurcalama | Kontenjan, oy ve yoklamada yarış | Koşullu güncelleme, tekil kısıt, transaction | — |
| T11 | İnkâr | "Bunu ben yapmadım" | Yalnızca eklenen denetim kaydı; yoklama ve hakediş değişiklik geçmişi | — |
| T12 | Bilgi sızması | IDOR: başkasının transkripti veya ücreti | Rol, etkinlik ve sahiplik denetimi; yetkisize 404 | — |
| T13 | Bilgi sızması | Hesap varlığının anlaşılması | Giriş, kod ve yenilemede aynı yanıt; giriş süresi eşitlenir | — |
| T14 | Bilgi sızması | Arşivde kişisel veri | Açık yanıtlar ayrı ve dar alan listesiyle üretilir; belge doğrulamada ad kısaltılır | — |
| T15 | Bilgi sızması | Tema veya sonucun erken görünmesi | Açıklanma zamanı sorgu anında denetlenir; yanıtta alan hiç bulunmaz | — |
| T16 | Bilgi sızması | Günlük ve hata iletisi | Maskeleme; istemciye yalnızca kod, ileti ve istek numarası | — |
| T17 | Hizmet dışı bırakma | Büyük dosya, zip bombası, dev görsel | Akışta boyut sınırı, açılmış boyut ve dosya sayısı sınırı, piksel sınırı, kota | Tek sunucu; hacimsel saldırıya karşı ağ koruması yok |
| T18 | Hizmet dışı bırakma | Dış servis kesintisi | Zaman aşımı, önbellek, devre kesici, e-posta kuyruğu | — |
| T19 | Yetki yükseltme | Yüklenen dosyanın sunucuda çalışması | Hiçbir yükleme çalıştırılmaz; izin listesi, sunucunun ürettiği ad, `nosniff`; kapsayıcı salt okunur ve yetkisiz kullanıcıyla çalışır | — |
| T20 | Yetki yükseltme | HTML5 oyunun oturuma erişmesi | Ayrı adres, `sandbox` (aynı köken izni yok), o adreste API yok, CSP `sandbox` ile doğrudan açılışta da geçerli | Oyun kendi çerçevesinde yanıltıcı içerik gösterebilir; organizatör onayı bu yüzden var |
| T21 | Yetki yükseltme | Unutulan yetki kontrolü | Varsayılan "oturum gerekir"; bütün rotaları gezen yetki testi; açık rota listesi sabit | — |
| T22 | Kötüye kullanım | Çok hesapla oy | E-posta doğrulama, kişi başı tek oy, aynı ağdan 20 oydan sonrası şüpheli işaretlenir ve sayılmaz, IP yalnızca özet olarak tutulur | Çok sayıda gerçek e-posta ve ağ kullanan kişi |
| T23 | Kötüye kullanım | QR kodun fotoğrafla paylaşılması | Kod varsayılan 30 saniyede bir değişir, imzalıdır, oturumdaki kişiye bağlı kullanılır | Süre içinde anında iletilen kod; eğitmen listeyi elle düzeltebilir |
| T24 | Kötüye kullanım | Excel'e formül enjeksiyonu | `=`, `+`, `-`, `@` ile başlayan hücreler etkisizleştirilir | — |
| T25 | Tedarik zinciri | Açık içeren bağımlılık | Kilit dosyası, CI'da `pnpm audit`, en düşük sürüm kuralı | Henüz duyurulmamış açıklar |

## 4. Kişisel veri

- Geliştirme, test ve demo ortamında yalnızca sentetik veri vardır.
- Toplanan veri başvuru için gerekenle sınırlıdır; aydınlatma metni `/gizlilik` sayfasındadır.
- Transkript sonuç tarihinden 180 gün sonra kendiliğinden silinir (süre etkinlik ayarıdır).
- Oy ve giriş kayıtlarında IP adresi değil, gizli anahtarla üretilmiş özeti tutulur.
