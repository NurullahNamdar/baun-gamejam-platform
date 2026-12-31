# 01 · Mimari

> BAÜN Oyun Geliştirme Kampı ve Game Jam Yönetim Platformu — İleri İnternet Programlama dönem projesi
> Durum: taslak v0.1 · Bu belge kodla birlikte güncellenir; her mimari karar değişikliği `docs/kararlar/` altına kısa bir ADR olarak eklenir.

## 1. Genel bakış

```mermaid
flowchart LR
  subgraph Tarayici[Tarayıcı]
    U[Kullanıcı]
    IF[[HTML5 oyun iframe<br/>sandbox, opak origin]]
  end

  subgraph Sunucu[Sunucu · Docker Compose]
    C[Caddy<br/>HTTPS · güvenlik başlıkları]
    W[web<br/>Next.js App Router]
    A[api<br/>NestJS · /api/v1]
    K[worker<br/>NestJS · BullMQ tüketicileri]
    P[(PostgreSQL)]
    R[(Redis<br/>kuyruk · hız sınırı · önbellek)]
    M[(MinIO<br/>private · public · games)]
  end

  subgraph Dis[Harici servisler]
    SMTP[SMTP]
    GH[GitHub REST API]
  end

  U -->|app.alanadi| C
  C -->|/api/*| A
  C -->|diğer her şey| W
  W -->|sunucu tarafı fetch, çerez aktarımı| A
  A --> P
  A --> R
  A -->|imzalı süreli URL| M
  K --> P
  K --> R
  K --> M
  K --> SMTP
  K --> GH
  IF -->|games.ayri-alan| C
  C -->|yalnızca statik dosya| M
```

- **Tek origin:** `app.<alan>` altında web ve API aynı origin'den sunulur (Caddy `/api/*` isteklerini API'ye yönlendirir). Oturum çerezi `__Host-` önekli, `HttpOnly`, `Secure`, `SameSite=Lax`. Böylece CORS gerekmez ve CSRF yüzeyi küçülür.
- **Oyunlar ayrı origin'de:** HTML5 oyunlar `games.<ayrı-alan>` üzerinden, yalnızca statik dosya olarak sunulur. Ana sitede `sandbox="allow-scripts allow-pointer-lock"` iframe içinde açılır, `allow-same-origin` hiç verilmez.
- **Uzun işler kuyrukta:** E-posta, PDF, görsel işleme, GitHub çekimi ve hatırlatmalar `worker` sürecinde çalışır. API isteği yalnızca işi kuyruğa ekler.

## 2. Teknoloji seçimleri ve gerekçeleri

| Katman | Seçim | Gerekçe |
|---|---|---|
| Dil | TypeScript (strict) | Doküman tip güvenliği istiyor; web, API ve paylaşılan şemalar tek dilde |
| Monorepo | pnpm workspaces + Turborepo | Paylaşılan tipler ve doğrulama şemaları tek yerde; tek komutla build, test ve lint |
| Web | Next.js (App Router) | Vitrin ve arşiv sayfaları için SSR ve SEO; paneller için React; görsel optimizasyonu hazır |
| UI | Tailwind CSS + shadcn/ui (Radix) | Erişilebilir hazır bileşenler (klavye, odak, ARIA); tasarım token'ları CSS değişkenleriyle, açık/koyu tema ve etkinlik teması aynı mekanizmayla |
| Form | react-hook-form + zod | İstemci ve sunucu **aynı zod şemasını** kullanır (doküman iki tarafta doğrulama istiyor) |
| API | NestJS | Modül, guard, interceptor ve filter yapısı; katman ayrımı ve merkezi hata yönetimi doğal; savunmada anlatması kolay |
| ORM | Prisma + ham SQL migrasyonları | Tip güvenli sorgular; CHECK kısıtı, kısmi unique indeks ve `FOR UPDATE` gibi ihtiyaçlar için migrasyona SQL eklenir |
| Veritabanı | PostgreSQL | İlişkisel, transaction, kısmi indeks, JSONB, `citext` |
| Kuyruk | BullMQ + Redis | Yeniden deneme, gecikmeli iş, zamanlanmış iş; Redis ayrıca hız sınırı ve önbellek deposu |
| Dosya | MinIO (S3 uyumlu) | Özel/genel/oyun kovaları ayrı; imzalı süreli URL; üretimde başka S3 servisine geçiş kolay |
| E-posta | Nodemailer + SMTP, geliştirmede Mailpit | Gerçek e-posta göndermeden test |
| PDF | Sertifika ve raporlar için HTML şablon → PDF (Playwright/Chromium, worker içinde) | Tema ve şablonlar HTML ile yönetilir |
| Excel/CSV | exceljs, csv-stringify | Rapor dışa aktarımı |
| Görsel | sharp | Küçük resim, WebP, EXIF temizleme |
| Zararlı dosya | Tür/boyut/imza kontrolü + ClamAV (opsiyonel Compose profili) | Doküman zararlı dosya kontrolü istiyor |
| Test | Vitest/Jest (birim), Supertest + Testcontainers (entegrasyon), Playwright (E2E), k6 (performans) | Doküman üç test türünü ve ölçümlü performans testini istiyor |
| Kalite | ESLint, Prettier, `pnpm audit`, Dependabot, gitleaks (pre-commit) | Bağımlılık kontrolü ve gizli anahtar sızıntısı önleme |
| Yayın | Docker Compose + Caddy (otomatik HTTPS) | Sunucuya bağımsız; aynı Compose dosyası geliştirmede de çalışır |

> Kütüphane sürümleri kurulum anında güncel kararlı sürüme sabitlenir ve `pnpm-lock.yaml` ile kilitlenir.

## 3. Monorepo klasör yapısı

```
gamejam-platform/
├─ apps/
│  ├─ web/                    Next.js
│  │  └─ src/
│  │     ├─ app/
│  │     │  ├─ (vitrin)/      Katman 2: etkinlik vitrini, arşiv, oyun sayfaları, canlı duvar
│  │     │  ├─ (panel)/       Katman 1: rol bazlı paneller
│  │     │  └─ (auth)/        giriş, aktivasyon, şifre sıfırlama
│  │     ├─ components/       ui/ (shadcn), panel/, vitrin/
│  │     ├─ features/         modül bazlı istemci kodu (basvuru, egitim, jam…)
│  │     ├─ lib/api/          tipli API istemcisi
│  │     └─ theme/            token'lar, etkinlik teması uygulayıcı
│  └─ api/                    NestJS
│     └─ src/
│        ├─ main.ts           HTTP girişi
│        ├─ worker.ts         Kuyruk tüketicisi girişi (aynı modüller, ayrı süreç)
│        ├─ common/           guard, filter, interceptor, decorator, pipe
│        ├─ infra/            prisma, redis, storage, mail, queue, github, pdf
│        └─ modules/          her modül: controller → service → repository
├─ packages/
│  ├─ shared/                 zod şemaları, enum'lar, izin sabitleri, hata kodları
│  ├─ db/                     prisma/schema.prisma, migrations/, seed/ (sentetik veri)
│  └─ config/                 tsconfig, eslint, prettier ortak ayarları
├─ infra/
│  ├─ compose.yml             geliştirme
│  ├─ compose.prod.yml        üretim
│  ├─ Caddyfile
│  └─ scripts/                yedekleme, geri yükleme
├─ e2e/                       Playwright testleri (AT-01…AT-24 dahil)
├─ perf/                      k6 senaryoları
└─ docs/                      bu belgeler, ADR'ler, test ve güvenlik raporları
```

## 4. Katmanlar

Her API modülü aynı düzende yazılır:

| Katman | Sorumluluk | Yasak |
|---|---|---|
| `*.controller.ts` | HTTP: rota, guard/decorator, DTO doğrulama, yanıt DTO'su | İş kuralı, Prisma çağrısı |
| `*.service.ts` | İş kuralları, transaction sınırları, yetki ayrıntısı (kaynak sahipliği) | HTTP nesneleri |
| `*.repository.ts` | Prisma sorguları, sayfalama, filtre | İş kuralı |
| `dto/` | `packages/shared` içindeki zod şemalarından türetilir | — |
| `*.policy.ts` | Kaynak bazlı yetki kararları (ör. "bu transkripti kim görebilir") | — |

**Yanıt DTO'ları her zaman açık listedir.** Veritabanı nesnesi doğrudan döndürülmez; böylece şifre özeti, not veya kişisel veri kazara sızmaz. Herkese açık arşiv için ayrı `Public*Dto` tipleri vardır.

## 5. Modüller ve gereksinim eşlemesi

| Doküman maddesi | API modülü | Not |
|---|---|---|
| 01 Kullanıcı ve yetki | `auth`, `users`, `memberships` | Global rol yalnızca sistem yöneticisi; diğer roller etkinlik bazlı |
| 02 Etkinlik ve tema | `events`, `themes`, `phases`, `faq` | Taslak/yayın/arşiv; ayarları önceki etkinlikten kopyalama |
| 03 Başvuru formu | `applications`, `form-fields`, `catalog` (fakülte/bölüm) | Dinamik alanlar, e-posta doğrulama, mükerrer engeli |
| 04 Değerlendirme ve seçim | `reviews`, `selection`, `github` | Bağımsız puan, ağırlıklı sıralama, asil/yedek |
| 05 Kabul ve katılım onayı | `invitations`, `quotas`, `mail` | Atomik kontenjan, outbox, yedek daveti |
| 06 Eğitim kampı | `trainings`, `materials`, `qa`, `feedback` | Takvim, materyal, soru-cevap |
| 07 Ücret ve hakediş | `tariffs`, `payouts` | Anlık görüntü (snapshot), düzeltme kaydı |
| 08 Yoklama | `attendance` | Süreli imzalı QR, manuel, değişiklik geçmişi |
| 09 Yaratıcı girdiler | `creative-inputs` | Görünürlük kuralları |
| 10 Takım oluşturma | `teams`, `team-generator` | Önizleme, tohumlu rastgelelik, geçmiş |
| 11 Game Jam süreci | `jam`, `team-tasks`, `devlogs`, `support` | Zamanlı tema açıklama, süre uzatma |
| 12 Oyun teslim | `games`, `builds`, `game-hosting` | Sürümler, son tarih, kesinleştirme, yayın onayı |
| 13 Jüri | `jury`, `awards`, `voting` | Ağırlık doğrulama, kilitleme, eşitlik kuralı |
| 14 Duyuru ve bildirim | `announcements`, `notifications`, `email-templates`, `reminders` | Planlı yayın, okunma durumu |
| 15 Medya | `media`, `moderation`, `live-wall` | Görünürlük, rapor, canlı duvar (SSE) |
| 16 Sertifika | `certificates` | Kurala göre otomatik tanımlama, doğrulama, iptal |
| 17 Sponsor ve bütçe | `sponsors`, `budget`, `inventory`, `catering`, `org-tasks` | Hakediş maliyeti bütçeye yansır |
| 18 Arşiv | `archive` | Salt okunur, kişisel veri filtreli |
| 19 Panel ve istatistik | `reports` | Grafik verisi, Excel/CSV/PDF |
| 20 Yapılandırma ilkesi | `settings` | Bkz. §6.3 |
| 21–24 | `audit`, `files`, `common/*` | Çapraz konular |

## 6. Çapraz konular

### 6.1 Kimlik doğrulama ve oturum
- Parolalar **argon2id** ile özetlenir. En az 10 karakter; sızdırılmış parola listesine karşı kontrol opsiyonel.
- **Sunucu tarafı oturum:** Rastgele 256 bit token çerezde, veritabanında yalnızca SHA-256 özeti tutulur. Boşta kalma ve mutlak süre sınırı var. Kullanıcı "tüm oturumlardan çık" diyebilir, parola değişince diğer oturumlar düşer.
- **Tek kullanımlık bağlantılar:** Aktivasyon, parola sıfırlama ve e-posta doğrulama için `auth_token` tablosu kullanılır (özet, amaç, `expires_at`, `used_at`). Kullanım tek bir `UPDATE … WHERE used_at IS NULL AND expires_at > now()` ile atomik yapılır (AT-05).
- **Kabul edilen öğrenci hesabı:** Süreli aktivasyon bağlantısıyla açılır, kullanıcı ilk girişte parolasını kendisi belirler. Geçici parola seçeneği de ayarlardan açılabilir; o durumda `must_change_password = true`.
- **Hız sınırı:** Girişe hem IP hem hesap başına sayaç uygulanır (Redis). Aşılırsa artan bekleme süresi devreye girer ve olay denetim kaydına yazılır. Hata mesajı hesabın var olup olmadığını belli etmez.

### 6.2 Yetkilendirme
Ayrıntı: `03-yetki-matrisi.md`. Özet:
1. **Rol:** Global olarak yalnızca `SYSTEM_ADMIN` var. Diğer roller `event_membership` tablosunda etkinlik bazlıdır ve bir kişi aynı etkinlikte birden fazla role sahip olabilir.
2. **Etkinlik kapsamı:** Rota parametresindeki `eventId`, kullanıcının o etkinlikteki rolleriyle karşılaştırılır (`@RequireEventPermission('application.review')`).
3. **Kaynak sahipliği:** Servis katmanındaki `*.policy.ts` dosyaları kontrol eder (ör. transkripti yalnızca sahibi ve o etkinliğin organizatörü görür).
4. Sorgular her zaman `eventId` ve gerekirse `userId` ile kapsamlanır. Kimlikler UUID'dir, ama yetki kontrolü bundan bağımsız olarak her istekte yapılır (IDOR/BOLA).

### 6.3 Dinamik yapılandırma (madde 20)
Kural: **Hiçbir iş parametresi kodda sabit değildir.** İki yerde tutulur:

| Nerede | Ne | Neden |
|---|---|---|
| İlişkisel tablolar | Kontenjanlar, başvuru form alanları, değerlendirme kriterleri, jüri kriterleri, ücret tarifeleri, yaratıcı girdi tanımları, sertifika şablon ve kuralları, ödül kategorileri, aşama tarihleri, tema sürümleri | Bütünlük kısıtı, geçmiş kaydı ve sorgulanabilirlik gerekiyor |
| `event.settings` (JSONB, zod şemalı, `schemaVersion`) | Sayısal eşikler ve anahtarlar: e-posta alan adı, devam eşiği, geç kalma dakikası, QR yenileme süresi, öncelikli sınıflar ve puanları, takım dağılımı, davet yanıt süresi, eşitlik kuralı sırası, veri saklama süresi | Basit değerler; tek şema ile doğrulanır ve panelden tek formla düzenlenir |

- "Önceki etkinlikten kopyala" ayarları, form alanlarını, kriterleri, tarifeleri, şablonları ve aşamaları kopyalar (tarihler yeni yıla kaydırılır). Tema yeni bir taslak sürüm olarak kopyalanır.
- Sistem varsayılanları `packages/shared/defaults.ts` içinde durur, ama yalnızca yeni etkinlik oluşturulurken başlangıç değeri olarak kullanılır.

### 6.4 Arka plan işleri ve outbox
- **E-posta outbox:** Kabul gibi işlemler aynı transaction içinde `email_outbox` tablosuna kayıt ekler. Worker bu kayıtları okuyup gönderir; hata olursa üstel bekleme ile yeniden dener, sonunda `FAILED` olarak işaretler. Panelden tekrar gönderilebilir. **E-posta hatası kabul kaydını geri almaz** (AT-04).
- Kuyruklar: `mail`, `pdf`, `media`, `github`, `reminders`, `reports`. Zamanlanmış işler (hatırlatma, süresi dolan davetlerin kapatılması, yedek aday daveti) BullMQ'nun tekrarlayan işleriyle çalışır.
- **Zamana bağlı görünürlük kuyruğa bırakılmaz:** Tema açıklama ve sonuç yayını sorgu anında `now() >= reveal_at` kontrolüyle yapılır. Kuyruk gecikse bile tema erken okunamaz (AT-11).

### 6.5 Dosyalar
- Üç kova var: `private` (transkript, ödeme belgeleri), `public` (yayınlanmış görseller, logolar), `games` (HTML5 oyun paketleri).
- Yükleme akışı: boyut sınırı (akış sırasında kesilir) → içerikten tür tespiti (magic byte) ve izin listesi → uzantı ile türün eşleşmesi → güvenli ad (UUID anahtar; asıl ad yalnızca görüntülemek için temizlenerek saklanır) → SHA-256 → ClamAV taraması (profil açıksa) → `file_object` kaydı.
- **Özel dosyalar** yalnızca yetki kontrolünden sonra üretilen kısa süreli (ör. 60 sn) imzalı URL ile açılır. Kovanın genel erişimi kapalıdır.
- Görseller: sharp ile yeniden kodlanır (EXIF ve gömülü içerik temizlenir), küçük resim ve WebP üretilir.
- Kotalar: kullanıcı ve takım başına toplam boyut ayardan gelir.

### 6.6 HTML5 oyun izolasyonu
- Oyun paketi (zip) worker'da açılır: zip-slip kontrolü, dosya sayısı ve toplam boyut sınırı, izin verilen uzantılar, `index.html` zorunlu. Sunucu tarafında **hiçbir oyun kodu çalıştırılmaz.**
- Paket `games` kovasına `/<oyunId>/<sürüm>/` altında yazılır ve ayrı origin'den yalnızca statik olarak sunulur. Yanıtlarda kısıtlı CSP, `X-Content-Type-Options: nosniff` ve `Cross-Origin-Resource-Policy` başlıkları yer alır.
- Ana sitede oyun `sandbox="allow-scripts allow-pointer-lock"` iframe'de açılır. Opak origin nedeniyle oyun ana sitenin çerezlerine, `localStorage`'ına ve API'sine erişemez (AT-23).

### 6.7 Eş zamanlılık ve bütünlük
| Senaryo | Mekanizma |
|---|---|
| Son kontenjana eş zamanlı iki kabul (AT-02) | `UPDATE quota SET confirmed = confirmed + 1 WHERE id = $1 AND confirmed < capacity`; etkilenen satır 0 ise reddedilir. Ayrıca `CHECK (confirmed <= capacity)` |
| Mükerrer başvuru (AT-01) | `UNIQUE (event_id, applicant_id)` ve `UNIQUE (event_id, student_no)` |
| Mükerrer yoklama (AT-09) | `UNIQUE (session_id, user_id)` |
| Eş zamanlı oylar (AT-24) | `UNIQUE (event_id, voter_id)` ve tek transaction |
| Takım üyeliği | Kısmi unique: `(event_id, user_id) WHERE left_at IS NULL` |
| Son sürümün kesinleşmesi | Kısmi unique: `(game_id) WHERE is_final` |
| Onaylı hakediş | Durum `APPROVED` sonrası güncelleme yalnızca `payout_adjustment` ile (AT-16, AT-17) |

Kritik işlemler `SERIALIZABLE` ya da `FOR UPDATE` kilidiyle çalışır. Serileştirme hatasında sınırlı sayıda yeniden deneme yapılır.

### 6.8 Harici servis kesintileri
- **GitHub:** Yanıtlar `github_profile_cache` tablosunda saklanır. Zaman aşımı kısa tutulur ve devre kesici (circuit breaker) kullanılır. GitHub yanıt vermezse önbellekteki veri "eski veri" uyarısıyla gösterilir, değerlendirme akışı durmaz (AT-21).
- **SMTP:** Outbox sayesinde iş akışı e-postaya bağımlı değildir.
- **MinIO/Redis:** Sağlık kontrolü (`/api/health`) var. Kuyruk erişilemezse API anlamlı bir hata döner, veri tutarlılığı bozulmaz.

### 6.9 Hata yönetimi, loglama, denetim
- **Merkezi `AllExceptionsFilter`:** İstemciye `{ code, message, requestId }` döner. Yığın izi ve SQL ayrıntısı asla dönmez.
- **Hata kodları** `packages/shared/errors.ts` içinde tanımlıdır (ör. `QUOTA_FULL`, `DEADLINE_PASSED`, `THEME_NOT_REVEALED`). Web tarafı bu kodlara göre Türkçe mesaj gösterir.
- **Yapılandırılmış log (pino):** Her istekte `requestId` var. Parola, token, öğrenci numarası, telefon ve dosya URL'si gibi alanlar logdan otomatik maskelenir (redaction listesi).
- **`audit_log`:** Kritik işlemler kaydedilir: rol atama, kabul/ret, seçim değişikliği, ücret ve süre onayı, ödeme, takım değişikliği, süre uzatma, jüri kesinleştirme, sertifika iptali, tema yayını, ayar değişikliği, transkript görüntüleme.

### 6.10 İki katmanlı tema sistemi
- **Katman 1 (panel kabuğu):** Sabit token'lar (BAÜN lacivert/turkuaz). Açık ve koyu tema `next-themes` ve CSS değişkenleriyle sağlanır.
- **Katman 2 (etkinlik vitrini):** `event_theme` sürümlerinden gelir: renk token'ları, yazı tipi (izinli listeden), logo, kapak, arka plan, ana sayfa bölüm sırası.
- **Sürümleme:** Yayınlanan sürüm değiştirilemez; düzenleme yeni taslak sürüm açar. Etkinlik arşivlenince yayınlanmış tema `FROZEN` olur. Tema varlıkları içerik özetiyle adlandırılır ve üzerine yazılmaz, bu yüzden yeni bir tema eskisini etkileyemez (AT-20).
- **Ön izleme:** `?preview=<themeVersionId>` yalnızca organizatöre açıktır.
- **Kullanıcı girdisi CSS'e doğrudan yazılmaz:** Renkler hex doğrulamasından geçer, yazı tipleri izin listesinden seçilir. CSS enjeksiyonu yoktur.

### 6.11 Zaman
- Tüm zamanlar `timestamptz` olarak tutulur, arayüzde `Europe/Istanbul` ile gösterilir.
- Son tarih kontrollerinde **veritabanı zamanı** (`now()`) esas alınır, istemci saati dikkate alınmaz (AT-13).

### 6.12 Web ve API güvenliği (madde 23, OWASP ASVS referanslı)
| Tehdit | Önlem |
|---|---|
| SQL injection | Yalnızca Prisma parametreli sorguları; ham SQL sadece `Prisma.sql` etiketli şablonla. Kullanıcı girdisinden dinamik sütun veya sıralama adı yalnızca izin listesiyle |
| XSS | React'in otomatik kaçışı; Markdown alanları (devlog, duyuru, açıklama) `rehype-sanitize` ile izin listesine göre render edilir; `dangerouslySetInnerHTML` yasak (lint kuralı); nonce'lu CSP |
| CSRF | `SameSite=Lax` çerez + durum değiştiren her istekte `X-CSRF-Token` (oturuma bağlı token) + `Origin`/`Referer` kontrolü |
| IDOR/BOLA | Etkinlik kapsamlı guard + kaynak politikaları (`03-yetki-matrisi.md`); tablo güdümlü yetki testleri |
| Doğrulama | Ortak zod şemaları hem istemcide hem sunucuda; sunucu bilinmeyen alanları reddeder (`strict`) |
| Brute force, kötüye kullanım | `@nestjs/throttler` + Redis: genel API, giriş, e-posta kodu, oy ve yükleme uç noktalarına ayrı sınırlar |
| Taşıma | Yalnızca HTTPS, HSTS; çerezler `Secure` |
| Gizli bilgiler | Yalnızca ortam değişkenleri; `NEXT_PUBLIC_` önekiyle istemciye yalnızca gizli olmayan değerler; gitleaks pre-commit ve CI taraması |
| Bağımlılıklar | `pnpm audit` CI adımı, Dependabot, kilit dosyası |
| Hata mesajları | Genel mesaj + `requestId`; ayrıntı yalnızca sunucu logunda |
| Denetim | `audit_log` (§6.9) |

Tehdit analizi (STRIDE) ayrı bir belge olarak `docs/04-tehdit-analizi.md` dosyasında tutulacak.

## 7. Ortamlar

| Ortam | Nasıl | Veri |
|---|---|---|
| development | `docker compose -f infra/compose.yml up` (Postgres, Redis, MinIO, Mailpit) + `pnpm dev` | Sentetik seed |
| test | CI'da Testcontainers ile her koşuda temiz veritabanı | Test fabrikaları |
| production | `infra/compose.prod.yml` + Caddy + günlük `pg_dump` yedeği (şifreli, saklama süreli) + geri yükleme scripti | Demo için sentetik seed; gerçek öğrenci verisi kullanılmaz |

- Yapılandırma yalnızca ortam değişkenleriyle yapılır (`.env.example` repoda durur, `.env` asla repoya girmez). Uygulama açılırken env değerleri zod ile doğrulanır; eksik veya geçersiz değer varsa uygulama başlamaz.
- **Güvenlik başlıkları (Caddy + Helmet):** HSTS, CSP (nonce'lu), `X-Frame-Options`/`frame-ancestors`, `Referrer-Policy`, `Permissions-Policy`.

## 8. Kabul testleri → mekanizma

| AT | Beklenen | Mekanizma | Test türü |
|---|---|---|---|
| 01 | Mükerrer başvuru engellenir | Unique kısıtlar + servis kontrolü | Entegrasyon |
| 02 | Son kontenjana iki eş zamanlı kabul kotayı aşmaz | Atomik koşullu UPDATE + CHECK | Entegrasyon (paralel istek) |
| 03 | Önceki ret tanınır | `student_no` ile geçmiş başvuru sorgusu → işaret ve öncelik puanı | Birim + entegrasyon |
| 04 | E-posta hatasında kabul korunur, tekrar gönderilir | Outbox + yeniden deneme | Entegrasyon (SMTP hatası taklidi) |
| 05 | Geçici kimlik bilgisi yeniden kullanılamaz | `used_at` atomik güncelleme | Entegrasyon |
| 06 | Başkasının transkriptine erişim engellenir | `TranscriptPolicy` + imzalı URL | Entegrasyon + E2E |
| 07 | Yetkisiz etkinliğe erişim engellenir | Etkinlik kapsamlı guard | Entegrasyon |
| 08 | Süresi dolmuş QR reddedilir | HMAC imzalı, `exp` içeren token | Birim + entegrasyon |
| 09 | Mükerrer yoklama reddedilir | Unique kısıt | Entegrasyon |
| 10 | Yetersiz tasarımcıda tutarsız takım üretilmez | Üretimden önce fizibilite kontrolü → `TEAM_RULES_UNSATISFIABLE` | Birim |
| 11 | Tema erken okunamaz | Sorgu anında `reveal_at` kontrolü, DTO'da alan yok | Entegrasyon |
| 12 | Ayrılan üyenin yetkileri güncellenir | Takım yetkisi aktif üyelikten (`left_at IS NULL`) türetilir | Entegrasyon |
| 13 | Süre sonrası teslim engellenir | DB zamanı + uzatma kaydı kontrolü | Entegrasyon |
| 14 | Başka jürinin puanı değiştirilemez | Sahiplik politikası + `SUBMITTED` kilidi | Entegrasyon |
| 15 | Hatalı ağırlıklar reddedilir | Ağırlık toplamı = 100, aralık doğrulaması | Birim |
| 16 | Onaylı hakediş korunur | Tutar/oran snapshot'ı, onay sonrası doğrudan güncelleme yok | Entegrasyon |
| 17 | Süre düzeltmesi denetlenir | `payout_adjustment` + `audit_log` | Entegrasyon |
| 18 | Başka kişinin ücreti okunamaz | `PayoutPolicy` (yalnızca kendi kaydı) | Entegrasyon |
| 19 | Zararlı/izinsiz dosya reddedilir | Magic byte + izin listesi + ClamAV | Entegrasyon |
| 20 | Yeni tema eskiyi etkilemez | Değişmez tema sürümleri, içerik özetli varlıklar | Entegrasyon |
| 21 | GitHub kesintisinde sistem çalışır | Önbellek + devre kesici + zaman aşımı | Entegrasyon (taklit sunucu) |
| 22 | İptal belge geçersizdir | Doğrulama uç noktası `REVOKED` döner | Entegrasyon |
| 23 | HTML5 oyun izoledir | Ayrı origin + sandbox; E2E'de iframe'den `document.cookie` ve `parent` erişimi denenir | E2E |
| 24 | Eş zamanlı oylar tutarlı kalır | Unique kısıt + transaction | Entegrasyon (paralel istek) |

## 9. Açık kararlar
- [ ] Sunucu ve alan adı (arkadaşın sunucusu: işletim sistemi, Docker, RAM, alan adı). Oyunlar için ayrı alan adı mı alt alan adı mı?
- [ ] ClamAV üretimde açık mı? (RAM ihtiyacı yaklaşık 1–1,5 GB)
- [x] Halkın favorisi: **e-postasını doğrulayan her kullanıcı** oy verebilir (BAÜN dışından ziyaretçiler de, hafif bir hesap açarak). Kişi başına bir oy, kendi takımına oy yok, IP başına hız sınırı, şüpheli oy işareti. (Karar: 2026-12-08)
