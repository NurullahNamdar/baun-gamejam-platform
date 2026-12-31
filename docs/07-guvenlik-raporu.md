# 07 · Güvenlik raporu

> Tarih: 31 Aralık 2026. Tehditlerin tamamı [04](04-tehdit-analizi.md) numaralı belgededir. Bu rapor neyin, nasıl denetlendiğini ve ne bulunduğunu yazar. Dışarıdan bir uzman sızma testi yapılmamıştır.

## 1. Nasıl denetlendi

| Denetim | Kapsam | Sonuç |
|---|---|---|
| Yetki testi (otomatik) | Uygulamadaki 191 uç noktanın tamamı: oturumsuz, etkinlik dışından, beş rolle, arşivde ve CSRF belirteci olmadan | Geçti |
| Güvenlik senaryoları (entegrasyon) | AT-05…08, 11…14, 16…19, 22…24 | Geçti |
| Tarayıcı testi | CSP ihlali, oyun yalıtımı, yetkisiz adres | Geçti |
| `pnpm audit` | Bütün bağımlılıklar | Bilinen açık yok |
| Yayın kontrolü (`infra/scripts/canli-kontrol.mjs`) | Başlıklar, çerez, CSRF, oyun adresi, hata iletisi | Üretim kapsayıcılarında geçti |
| Kod incelemesi | ASVS başlıklarına göre elle | Bulgular aşağıda |

## 2. Bulunan ve kapatılanlar

| Bulgu | Önem | Çözüm |
|---|---|---|
| `exceljs` üzerinden gelen `unzipper` ve `uuid`, `drizzle-kit` üzerinden gelen `esbuild` sürümlerinde bilinen açıklar | Yüksek / orta | `pnpm-workspace.yaml` içinde en düşük güvenli sürüm kuralı. Uygulama `unzipper`'ı kullanan okuma işlevini çağırmıyordu |
| Gönderilmiş e-postanın veritabanındaki kopyasında tek kullanımlık kod ve bağlantı açık duruyordu | Orta | Gönderimden sonra belirteç ve kod silinir; testi AT-04 içinde |
| Demo hesaplarının parolası bir ziyaretçi tarafından değiştirilebilirdi | Orta | Demo hesabında parola değişimi, yenileme ve pasifleştirme kapalı |
| Hız sınırı IP başına dakikada 600 ve giriş kodu 10 dakikada 10 istekti; kampüs ağında herkesi kilitleyebilirdi | Orta (erişilebilirlik) | Kişi ve IP sınırları ayrıldı, IP sınırları yükseltildi; hesap başına sınırlar aynı kaldı |
| Kodda karşılığı olmayan dört izin adı | Düşük | Kaldırıldı |

## 3. ASVS başlıklarına göre durum

| Başlık | Uygulanan | Kanıt |
|---|---|---|
| Kodlama ve temizleme | Parametreli SQL; React kaçışı; ham HTML yok; CSV formül koruması | `lib/markdown.tsx`, `infra/export.ts`, applications.test |
| Doğrulama ve iş mantığı | Her gövde ve sorgu zod ile, bilinmeyen alan reddi; süre ve kontenjan sunucuda | `common/http.ts` |
| Web ön yüzü | Nonce'lu CSP, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy: same-origin`, HSTS | `apps/web/src/proxy.ts`, Caddyfile |
| API | CSRF belirteci ve `Origin`; hız sınırı; en çok 100 kayıtlık sayfa | access-matrix.test |
| Dosya | İçerikten tür tespiti, izin listesi, yeniden kodlama, kota, zip-slip ve zip bombası denetimi | AT-19, AT-23 |
| Kimlik doğrulama | argon2id (19 MiB, 2 tur); deneme sınırı; hesap varlığı belli olmaz; süreli tek kullanım | auth-events.test, AT-05 |
| Oturum | 256 bit belirteç, özet saklama, iptal, 24 saat boşta kalma, `__Host-` çerez | auth-events.test |
| Yetkilendirme | Varsayılan kapalı; rol, etkinlik, sahiplik; başka etkinlikte 404 | access-matrix.test, AT-06, 07, 12, 14, 18 |
| Yapılandırma | Gizli değerler yalnızca ortamda; açılışta doğrulama; istemciye giden ortam değişkeni yok | `config.ts` |
| Veri koruma | Dar yanıtlar, maskelenmiş günlük, saklama süresi, IP yerine özet | org-public.test, `logger.ts` |
| Günlük ve hata | İstek numarası, iç ayrıntısız ileti, yalnızca eklenen denetim kaydı | `errors.ts`, `audit_logs` |

## 4. Zararlı dosya denetiminin sınırı

Tam bir virüsten koruma motoru **yoktur**. Yapılanlar: tür izin listesi, PDF içinde betik ve gömülü dosya reddi, görselin yeniden kodlanması, EICAR test imzası. Yüklenen dosya sunucuda hiçbir zaman çalıştırılmaz. `FilesService.scan` tek noktadır; ClamAV eklenirse yalnızca bu metot değişir.

## 5. Bilinerek kabul edilenler

- `style-src 'unsafe-inline'`: etkinlik temasının CSS değişkenleri satır içi yazılır. Betikler için nonce zorunludur, bu yüzden betik çalıştırma yolu açmaz.
- Demo kurulumunda `/posta-kutusu`, gönderilmeyen e-postaları gösterir. Yalnızca `DEMO_MODE=true` iken vardır; `false` iken uç nokta 404 döner (testi var).
- Hız sınırı sayaçları API sürecinin belleğindedir; yeniden başlatmada sıfırlanır. Hesap başına giriş denemesi veritabanındadır ve etkilenmez.
