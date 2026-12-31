# 00 · Faz planı

> Tek geliştirici, teslim tarihi henüz belli değil. Plan bu iki gerçeğe göre kuruldu.
> Bağlı belgeler: `01-mimari.md`, `02-veri-modeli.md`, `03-yetki-matrisi.md`, tasarım taslakları (Görsel Kimlik tuvali).

## 1. İlkeler

1. **Her faz uçtan uca biter:** migrasyon → API → arayüz → test → belge. Yarım modülle sonraki faza geçilmez. Doküman, sadece arayüzü olan özelliği "yapılmadı" sayıyor.
2. **Her faz sonunda proje çalışır ve yayınlanabilir durumdadır.** Teslim tarihi erken açıklansa bile eksik ama sağlam bir sürüm teslim edilebilir.
3. **Güvenlik ve test sona bırakılmaz.** Her faz kendi kabul testlerini (AT) ve yetki testlerini yazar. Faz 10 yalnızca toplu sertleştirme ve raporlama yapar.
4. **Doğrulama olmadan faz kapanmaz.** Her fazın sonunda "Doğrulama" listesi birlikte gözden geçirilir, sonra sonraki faza geçilir.
5. **Savunmaya hazırlık sürekli yapılır.** Her faz, `docs/savunma/faz-N.md` dosyasına "bu modül nasıl çalışır, hangi kararı neden aldık, en riskli yeri neresi" notunu ekler. Canlı kod değişikliği 4 puan; kodu tanımak bu notlarla sağlanır.

## 2. Genel görünüm

| Faz | Ad | Doküman maddeleri | Kabul testleri | Boyut |
|---|---|---|---|---|
| 0 | İskelet ve altyapı | 21, 23 (temel), 25 (tasarım sistemi), 27 (repo) | — | M |
| 1 | Kimlik ve yetki | 01, 22 | 05, 07 | L |
| 2 | Etkinlik, tema, dosya altyapısı | 02, 20, 24 (dosya) | 19, 20 | L |
| 3 | Başvuru | 03 | 01, 06 | M |
| 4 | Değerlendirme, seçim, kabul | 04, 05 | 02, 03, 04, 21 | L |
| **A** | **Kilometre taşı: başvurudan kabule uçtan uca, ilk canlı yayın** | | | |
| 5 | Eğitim, yoklama, hakediş | 06, 07, 08 | 08, 09, 16, 17, 18 | L |
| 6 | Yaratıcı girdi, takım, Jam, teslim | 09, 10, 11, 12 | 10, 11, 12, 13, 23 | XL |
| 7 | Jüri, oylama, sonuçlar | 13 | 14, 15, 24 | M |
| **B** | **Kilometre taşı: bir etkinliğin tam döngüsü** | | | |
| 8 | Duyuru, bildirim, medya, sertifika | 14, 15, 16 | 22 | L |
| 9 | Sponsor, bütçe, arşiv, raporlar | 17, 18, 19 | — | L |
| 10 | Sertleştirme, performans, teslim | 21–27 | tüm AT'ler yeniden | M |

Boyutlar görecelidir (M < L < XL). Teslim tarihi açıklanınca takvime dökülür.

## 3. Fazlar

### Faz 0 · İskelet ve altyapı
**Kapsam**
- pnpm + Turborepo monorepo: `apps/web`, `apps/api` (HTTP ve worker girişleri), `packages/shared`, `packages/db`, `packages/config`.
- `infra/compose.yml`: PostgreSQL, Redis, MinIO, Mailpit (ClamAV ayrı profilde).
- NestJS çekirdeği: env doğrulama (zod), pino logger ve maskeleme listesi, `AllExceptionsFilter`, hata kodları, `requestId`, Helmet, `/api/health`, Swagger.
- Prisma bağlantısı, ilk migrasyon (yalnızca `user` iskeleti), seed çatısı.
- Next.js çekirdeği: Tailwind + shadcn/ui, tasarım token'ları (tuvaldeki renk ve yazı tipleri), açık/koyu tema, `(vitrin)`, `(panel)` ve `(auth)` rota grupları, boş durum, yükleniyor ve hata bileşenleri.
- Kalite: ESLint, Prettier, `tsc --noEmit`, Vitest/Jest iskeleti, Playwright iskeleti, Testcontainers.
- CI (GitHub Actions): lint, tip kontrolü, test, `pnpm audit`, gitleaks. `.gitignore`, `.env.example`, `README` iskeleti, `CHANGELOG.md`.

**Doğrulama**
- [ ] Temiz bir klonda `pnpm i && docker compose -f infra/compose.yml up -d && pnpm dev` ile web ve API açılıyor
- [ ] `/api/health` veritabanı, Redis ve MinIO durumunu döndürüyor
- [ ] CI yeşil; repoya gizli bilgi girmiyor (gitleaks)
- [ ] Panel ve vitrin iskeletinde açık/koyu tema çalışıyor, renkler tuvaldekiyle aynı

**Savunma notu:** Monorepo yapısı, katman ayrımı, merkezi hata yönetimi, ortam ayrımı.

### Faz 1 · Kimlik ve yetki
**Kapsam**
- `user`, `session`, `auth_token`, `event_membership`, `audit_log`, `faculty`, `department`, `student_profile`.
- Giriş/çıkış, sunucu tarafı oturum, tüm oturumları kapatma, parola değiştirme ve sıfırlama, aktivasyon bağlantısı, ilk girişte zorunlu parola değişikliği.
- argon2id, giriş için IP ve hesap bazlı hız sınırı, CSRF token, güvenli çerez ayarları.
- `packages/shared/auth/permissions.ts`, `EventPermissionGuard`, `@RequireEventPermission`, politika deseni, `EventWritableGuard`.
- Sistem yöneticisi: kullanıcı oluşturma, etkinleştirme ve pasifleştirme ekranları. Profil düzenleme.
- Tablo güdümlü yetki testi altyapısı (matristeki satırlar ilerleyen fazlarda eklenir).

**Kabul testleri:** AT-05 (geçici kimlik tekrar kullanılamaz), AT-07 (yetkisiz etkinliğe erişim).

**Doğrulama**
- [ ] Süresi dolmuş veya kullanılmış token reddediliyor
- [ ] Pasif hesap giriş yapamıyor, mevcut oturumları düşüyor
- [ ] Art arda hatalı girişte bekleme süresi devreye giriyor ve denetim kaydı oluşuyor
- [ ] Başka etkinliğin kaynağına istek 404 dönüyor

**Savunma notu:** Oturum ve JWT karşılaştırması (neden sunucu tarafı oturum), argon2id, CSRF, rol + etkinlik + sahiplik katmanları.

### Faz 2 · Etkinlik, tema, dosya altyapısı
**Kapsam**
- `event`, `event_phase`, `event_theme`, `faq_item`, `file_object`; `event.settings` zod şeması ve panel formu.
- Taslak, yayın ve arşiv akışı; önceki etkinlikten kopyalama; aynı yılda birden fazla etkinlik.
- Organizatör atama (birden fazla), vitrinde gösterilecek profil alanları.
- **Dosya modülü:** akış sırasında boyut sınırı, magic byte kontrolü, izin listesi, güvenli ad, SHA-256, MinIO kovaları, imzalı URL, ClamAV kancası, sharp ile görsel işleme.
- Tema sürümleri: düzenleme, ön izleme, yayın, dondurma. Vitrin sayfası temayı uygular (geri sayım, aşamalar, eğitmenler, sponsor alanı, SSS).
- Vitrin, tuvaldeki "Etkinlik vitrini" taslağına göre yapılır.

**Kabul testleri:** AT-19 (zararlı veya izinsiz dosya), AT-20 (yeni tema eskiyi etkilemez).

**Doğrulama**
- [ ] Uzantısı `.pdf` olan bir çalıştırılabilir dosya reddediliyor
- [ ] Yayındaki tema düzenlenince yeni taslak sürüm açılıyor, yayındaki sayfa değişmiyor
- [ ] Arşivlenmiş etkinliğe yazma isteği `EVENT_ARCHIVED` dönüyor
- [ ] Vitrin mobilde ve klavyeyle gezilebiliyor

**Savunma notu:** Ayarların tablo ve JSONB arasında bölünmesi, tema sürümleme, dosya güvenliği zinciri.

### Faz 3 · Başvuru
**Kapsam**
- `application_form_field`, `application`, `application_field_value`; fakülte/bölüm listesi yönetimi.
- Öğrenci doğrulama: alan adı izin listesi, e-posta yerel kısmı ile öğrenci numarası eşleşmesi, 6 haneli e-posta kodu (deneme sınırlı).
- Mobil öncelikli başvuru formu: zorunlu ve dinamik alanlar, transkript yükleme (en fazla 10 MB, yükleme ilerlemesi), taslak kaydetme, süre içinde güncelleme, geri çekme, durum takibi (tuvaldeki mobil taslak).
- **Outbox ve mail altyapısı:** `email_outbox`, worker, yeniden deneme, şablon çatısı, Mailpit ile test. Başvuru alındı e-postası.

**Kabul testleri:** AT-01 (mükerrer başvuru), AT-06 (başkasının transkripti).

**Doğrulama**
- [ ] Aynı öğrenci numarasıyla ikinci başvuru, eş zamanlı gelse bile reddediliyor
- [ ] Başvuru süresi bitince güncelleme kapanıyor (sunucu zamanıyla)
- [ ] Transkript yalnızca sahibine ve o etkinliğin organizatörüne açılıyor, görüntüleme denetim kaydına düşüyor
- [ ] SMTP kapalıyken başvuru kaydediliyor, e-posta sonradan gidiyor

**Savunma notu:** OBS olmadan öğrenci doğrulama, dinamik form alanları, outbox deseni.

### Faz 4 · Değerlendirme, seçim, kabul
**Kapsam**
- `review_criterion`, `application_review`, `review_score`, `selection_result`, `quota`, `invitation`, `github_profile_cache`.
- Filtreli ve sunucu tarafında sayfalanan aday listesi, transkript inceleme, organizatörlerin bağımsız puanı ve özel notu, GitHub API (önbellek, zaman aşımı, devre kesici), portfolyo bağlantısı.
- Ağırlıklı puan, 2. ve 3. sınıf önceliği, önceki ret tespiti ve öncelik puanı, eşitlik kuralları, asil/yedek listeler, gerekçeli manuel seçim, Excel/CSV dışa aktarma (tuvaldeki panel taslağı).
- Kabul: atomik kontenjan, davet, onay son tarihi, süresi dolan daveti kapatma, yedek adaya otomatik davet, hesap aktivasyonu, e-posta durum takibi ve yeniden gönderme.

**Kabul testleri:** AT-02 (eş zamanlı son kontenjan), AT-03 (önceki ret), AT-04 (e-posta hatasında kabul korunur), AT-21 (GitHub kesintisi).

**Doğrulama**
- [ ] Son kontenjana 20 paralel onay isteği gönderildiğinde yalnızca biri başarılı oluyor
- [ ] GitHub taklit sunucusu kapalıyken değerlendirme ekranı "eski veri" uyarısıyla çalışıyor
- [ ] Manuel seçim gerekçesiz kaydedilemiyor ve denetim kaydına düşüyor

**Savunma notu:** Koşullu UPDATE ile kontenjan, puanlama formülü, devre kesici.

### Kilometre taşı A
- Başvurudan kabule kadar her şey canlıda çalışıyor. Sunucu bilgisi bu noktaya kadar gelirse ilk yayın burada yapılır: `compose.prod.yml`, Caddy, HTTPS, yedekleme scripti.
- Seed: "GameJam III · 2026 (başvuru açık)" etkinliği ve demo hesaplar.
- `v0.4.0` etiketi ve sürüm notu.

### Faz 5 · Eğitim, yoklama, hakediş
**Kapsam**
- `training_session`, `session_staff`, `material`, `session_question`, `session_answer`, `session_feedback`.
- Takvim görünümü, program değişikliği bildirimi, materyal paylaşımı (dosya, video, bağlantı), soru-cevap, eğitim değerlendirmesi.
- `attendance`, `attendance_change`, `qr_window`: süreli imzalı QR, eğitmen ekranında yenilenen kod, mobil okutma (tuvaldeki taslak), manuel yoklama, geç kalma, mazeret, devam oranı, uyarılar, koşulu karşılamayanların listesi.
- `fee_tariff`, `payout`, `payout_adjustment`: süre bildirimi ve onayı, tarife çözümleme, snapshot, ödeme durumları, düzeltmeler, kişi ve etkinlik bazlı raporlar, dışa aktarma.

**Kabul testleri:** AT-08 (süresi dolmuş QR), AT-09 (mükerrer yoklama), AT-16 (onaylı hakediş korunur), AT-17 (süre düzeltmesi denetlenir), AT-18 (başkasının ücreti okunamaz).

**Doğrulama**
- [ ] QR ekran görüntüsü süre dolduktan sonra işe yaramıyor
- [ ] Tarife değiştirildiğinde onaylı hakediş tutarı aynı kalıyor
- [ ] Eğitmen yalnızca kendi hakedişini görüyor; API'ye başka kimlikle istek 404 dönüyor

**Savunma notu:** HMAC'li QR token, snapshot ile tarihsel doğruluk, düzeltme kaydı.

### Faz 6 · Yaratıcı girdi, takım, Jam, teslim
**Kapsam**
- `creative_input_def`, `creative_input`: renk seçici, son tarih, eksik takibi, görünürlük kuralları.
- `team`, `team_member`, `team_generation_run`, `team_change`: fizibilite kontrolü, tohumlu ve dengeli üretim, önizleme, yeniden üretme, onay, gerekçeli manuel değişiklik, üye ayrılınca düzenleme, takım profili ve çalışma alanı.
- `jam_theme` (zamanlı açıklama), `jam_extension`, geri sayım, `team_task`, `devlog` (temizlenmiş Markdown), `support_ticket`.
- `game`, `game_build`, `game_screenshot`, `game_credit`: sürümlü teslim, son tarih kontrolü, kesinleştirme, organizatör yayın onayı, kalıcı oyun sayfası.
- **HTML5 barındırma:** worker'da güvenli zip açma, `games` kovası, ayrı origin, sandbox iframe.
- Organizatör izleme panosu (teslim durumları).

**Kabul testleri:** AT-10 (yetersiz tasarımcı), AT-11 (tema erken okunamaz), AT-12 (ayrılan üyenin yetkisi), AT-13 (süre sonrası teslim), AT-23 (HTML5 izolasyon).

**Doğrulama**
- [ ] 16 programcı + 7 tasarımcı ile 8 takımlık 2+1 kuralı `TEAM_RULES_UNSATISFIABLE` dönüyor
- [ ] Tema, açıklanma zamanından önce API yanıtlarında hiçbir alanda görünmüyor
- [ ] Iframe içindeki oyun `document.cookie`, `parent.document` ve API'ye erişemiyor (E2E)
- [ ] Zip-slip içeren paket reddediliyor

**Savunma notu:** Takım algoritması, zamana bağlı görünürlüğün neden sorgu anında yapıldığı, sandbox ve opak origin.

### Faz 7 · Jüri, oylama, sonuçlar
**Kapsam**
- `jury_criterion`, `jury_evaluation`, `jury_score`: kriter, aralık ve ağırlık doğrulaması, taslak ve gönderim, yazılı geri bildirim, eksik değerlendirme takibi, kilitleme.
- `award_category`, `award`: nihai puan, eşitlik kuralları, çoklu ödül kategorisi, planlı sonuç açıklama.
- `public_vote`: e-postasını doğrulayan her kullanıcı oy verebilir. Kişi başına bir oy, kendi takımına oy verilemez, IP hız sınırı uygulanır, şüpheli oylar işaretlenir.

**Kabul testleri:** AT-14 (başka jürinin puanı), AT-15 (hatalı ağırlık), AT-24 (eş zamanlı oylar).

**Doğrulama**
- [ ] Ağırlık toplamı 100 olmayan kriter seti kaydedilmiyor
- [ ] Gönderilmiş değerlendirme jürinin kendisi tarafından da değiştirilemiyor
- [ ] Aynı kullanıcıdan gelen 10 paralel oy isteğinden yalnızca biri sayılıyor

### Kilometre taşı B
- Bir etkinlik başvurudan ödüle kadar uçtan uca yaşanabiliyor.
- Seed: "Bahar Kampı · 2026 (eğitim/Jam aşamasında)" ve "GameJam II · 2025 (tamamlanmış)".
- `v0.7.0` etiketi.

### Faz 8 · Duyuru, bildirim, medya, sertifika
**Kapsam**
- `announcement`, `notification`, `email_template` yönetimi: rol ve etkinlik hedefli, planlı yayın, uygulama içi bildirim ve okunma durumu, hatırlatmalar (başvuru, kabul onayı, eğitim, teslim, jüri).
- `media_*`, `content_report`: fotoğraf/video, albüm, beğeni, yorum, kişi ve takım etiketi, bildirim ve moderasyon, görünürlük, filtreler, **canlı paylaşım duvarı** (büyük ekran, SSE ile güncellenir).
- `certificate_*`: şablon, kurala göre otomatik tanımlama, PDF üretimi (worker), belge numarası ve QR ile doğrulama, iptal, geçmiş belgeler.

**Kabul testleri:** AT-22 (iptal edilen belge geçersizdir).

### Faz 9 · Sponsor, bütçe, arşiv, raporlar
**Kapsam**
- `sponsor`, `sponsor_contribution`, `budget_*` (hakediş maliyeti otomatik yansır), `equipment*`, `meal_plan`, `org_task`, maliyet raporu.
- **Arşiv:** kendi temasıyla kalıcı etkinlik sayfası, yıllara göre arama ve filtre, yalnızca `Public*Dto` alanları.
- **Raporlar ve pano:** başvuru, kabul/ret, fakülte/bölüm/sınıf, kategori, tekrar başvuru, devam, eğitim saati, hakediş, teslim, jüri ilerlemesi, bütçe, yıllar arası karşılaştırma. Grafikler, filtreler, Excel/CSV/PDF.
- Seed: "GameJam I (arşivlenmiş)".

### Faz 10 · Sertleştirme, performans, teslim
**Kapsam**
- **Güvenlik:** OWASP ASVS kontrol listesi üzerinden geçiş, `docs/04-tehdit-analizi.md` (STRIDE), güvenlik test raporu, bağımlılık taraması.
- **Performans:** k6 ile eş zamanlı başvuru ve teslim senaryoları, sorgu analizi (`EXPLAIN`), önbellek, görsel optimizasyonu, ölçüm raporu.
- **Erişilebilirlik:** axe ile otomatik tarama, klavye ve kontrast kontrolü.
- **Test:** tüm AT'lerin tekrarlanabilir raporu, kapsama raporu.
- **Yayın:** üretim yayını, yedekten geri yükleme provası, demo hesapları, 4 örnek etkinlik.
- **Belgeler:** README (kurulum ve yayın), API (Swagger dışa aktarımı), mimari, ER, yetki matrisi, test raporu, yedekleme, bilinen sınırlılıklar, sürüm notları.
- **Savunma provası:** `docs/savunma/` notlarının gözden geçirilmesi, örnek "canlı gereksinim" denemeleri (ör. yeni bir başvuru alanı ya da yeni bir rapor ekleme).

**Doğrulama**
- [ ] 24 kabul testinin tamamı tek komutla çalışıyor ve rapor üretiyor
- [ ] Canlı URL HTTPS ile erişilebilir; güvenlik başlıkları test ediliyor (ör. securityheaders kontrolü)
- [ ] Yedekten geri yükleme belgelenmiş ve denenmiş

## 4. Her fazın "bitti" tanımı

- [ ] Migrasyon ve seed güncel; temiz veritabanında sorunsuz çalışıyor
- [ ] API uç noktaları Swagger'da, doğrulama şemaları `packages/shared` içinde
- [ ] Yetki matrisindeki ilgili satırlar için tablo güdümlü testler var
- [ ] İlgili AT'ler entegrasyon veya E2E testi olarak yazılmış ve geçiyor
- [ ] Arayüzde form, hata, başarı, yükleniyor ve boş durumları var; kritik işlemler onay istiyor
- [ ] Mobil görünüm ve klavye ile kullanım kontrol edildi
- [ ] Logda kişisel veya gizli bilgi yok
- [ ] `docs/` ve `docs/savunma/faz-N.md` güncel
- [ ] Faz dalı PR ile `main`'e birleştirildi, CI yeşil, sürüm etiketi ve `CHANGELOG` girdisi var

## 5. Git akışı (tek geliştirici)

- `main` her zaman çalışır durumda. Her faz için `faz-N/kisa-ad` dalı açılır, PR ile birleştirilir. Tek kişi olsan bile PR açılır, çünkü doküman branch/merge geçmişi istiyor.
- Commit mesajları Conventional Commits biçiminde: `feat(applications): mükerrer başvuru engeli`, `test(at-02): eş zamanlı kontenjan`.
- Her faz sonunda `v0.N.0` etiketi ve `CHANGELOG.md` girdisi.
- `.env`, yükleme klasörleri ve yedekler `.gitignore` içinde; gitleaks hem pre-commit'te hem CI'da çalışır.

## 6. Zaman daralırsa

Teslim tarihi kısa açıklanırsa sıra şöyle korunur:
1. Faz 0–4 ve Kilometre taşı A, ardından Faz 10'un yayın ve belge kısmı. Bunlarla canlı, güvenli ve belgeli bir başvuru-seçim-kabul sistemi teslim edilir.
2. Sonra Faz 6–7 (Jam ve jüri, projenin kimliği), sonra Faz 5.
3. Faz 8–9 en son. Doküman puan tablosunda sosyal/arşiv/bildirim 3, sertifika/bütçe/sponsor/rapor 2 puan.

Hiçbir durumda yetki kontrolü, testler ve belge atlanmaz. Güvenlik açığı olan modül çalışsa bile tam puan alamıyor.
