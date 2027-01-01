# 01 · Mimari

> Bu belge kodun bugünkü halini anlatır. Karar değişiklikleri `docs/kararlar/` altındadır; tablolar `02`, izinler `03`, tehditler `04`, uç noktalar `06` numaralı belgededir.

## 1. Genel bakış

```mermaid
flowchart LR
  subgraph T[Tarayıcı]
    U[Kullanıcı]
    G[[HTML5 oyun<br/>sandbox iframe]]
  end
  subgraph S[Sunucu · Docker Compose]
    C[Caddy<br/>HTTPS, yönlendirme]
    W[web<br/>Next.js]
    A[api<br/>NestJS]
    K[worker<br/>NestJS, HTTP yok]
    P[(PostgreSQL)]
    D[(Disk<br/>private · public · games)]
    B[backup<br/>gece yedeği]
  end
  U -- "site adresi: /api/*" --> C --> A
  U -- "site adresi: diğer" --> C --> W
  G -- "oyun adresi" --> C
  W -- "sunucu tarafı istek, çerez aktarımı" --> A
  A --> P & D
  K --> P & D
  K -. SMTP .-> E[E-posta sunucusu]
  A -. HTTPS .-> H[GitHub API]
  B --> P & D
```

- **Site tek adresten sunulur.** Caddy `/api/*` isteklerini API'ye, kalanını Next.js'e verir. Bu yüzden CORS gerekmez ve oturum çerezi `__Host-` önekiyle yalnızca bu adrese bağlanır.
- **Oyunlar ayrı adrestedir.** API, `Host` başlığı oyun adresi olan isteğe yalnızca statik oyun dosyası döner; o adresten hiçbir uç noktaya ulaşılamaz.
- **Uzun işler `worker` sürecindedir:** e-posta, zamanlı duyuru, hatırlatma, süresi dolan davet, otomatik kesinleştirme, saklama politikası.
- Veritabanı, API ve web dışarıya kapalıdır; yalnızca Caddy 80 ve 443'ü dinler.

## 2. Teknoloji ve gerekçe

| Katman | Seçim | Neden |
|---|---|---|
| Dil | TypeScript (strict) | Web, API ve ortak kurallar aynı tipleri kullanır |
| Depo | pnpm workspaces | `packages/shared` içindeki enum, izin, ayar şeması ve tema kuralları tek yerde |
| Web | Next.js 16 (App Router), React 19, Tailwind 4 | Vitrin ve arşiv sunucuda üretilir (hız, arama motoru); paneller aynı projede istemci bileşeni |
| İstemci verisi | TanStack Query | Yükleniyor, hata, yenileme ve önbellek tek desenle |
| API | NestJS 12 | Modül, guard, pipe ve filter yapısı; yetki ve hata yönetimi tek noktada |
| Veri erişimi | Drizzle ORM | Tipli ve parametreli SQL; CHECK ve kısmi unique şemada yazılır, ek motor indirmez |
| Veritabanı | PostgreSQL 16 | Transaction, satır kilidi, kısmi indeks, EXCLUDE kısıtı, JSONB |
| Kuyruk | PostgreSQL tabloları (`email_outbox`, `jobs`) | İş kaydı onu doğuran işlemle aynı transaction'da oluşur; ek servis yok |
| Dosya | Disk, üç ayrı alan | Özel dosya yalnızca yetki kontrolünden geçen API yanıtıyla akar |
| Parola | Node `crypto.argon2` (argon2id) | OWASP önerisi, yerel modül derlemesi gerektirmez |
| PDF | pdf-lib | Tarayıcı motoru olmadan Türkçe karakterli belge ve QR |
| Tablo | exceljs | xlsx ve csv çıktısı |
| Görsel | sharp | WebP'ye yeniden kodlama, EXIF temizleme, küçük resim |
| Test | Vitest, Playwright, axe | Gerçek PostgreSQL ve gerçek HTTP ile entegrasyon, tarayıcıda akış ve erişilebilirlik |
| Yayın | Docker Compose, Caddy | Tek sunucuda tekrarlanabilir kurulum, otomatik HTTPS |

Ayrıntılı gerekçe ve vazgeçilen seçenekler: [ADR-0001](kararlar/0001-teknoloji-yigini.md), [ADR-0002](kararlar/0002-sade-altyapi.md).

## 3. Klasörler

```
apps/api/src
  main.ts · worker.ts       iki giriş noktası, aynı modüller
  app.ts                    sıra: oyun adresi ayrımı → istek kimliği → helmet → çerez → rotalar
  common/                   access.guard (yetki), http (dekoratörler, doğrulama), errors, crypto, logger
  infra/                    dosya, e-posta, bildirim, denetim, dışa aktarma
  modules/<ad>/             *.module.ts (rotalar), *.service.ts (iş kuralı), saf hesaplar (ranking, scoring, team-generator)
  db/schema · drizzle/      tablo tanımları ve migrasyonlar
  demo/ · assets/oyunlar    sentetik demo verisi ve beş özgün oyun
apps/web/src
  app/                      sayfalar (ince), vitrin sunucu bileşeni, panel istemci bileşeni
  features/<ad>/            ekranların kendisi
  ui/                       ortak bileşen takımı · lib/ API istemcisi, biçimlendirme, tema
packages/shared/src         enum, izin, hata kodu, ayar şeması, varsayılanlar, tema ve kontrast kuralı
infra/                      compose, Caddyfile, yedekleme, yayın kontrolü
e2e/                        akış, erişilebilirlik ve sayfa hızı testleri
```

## 4. Katmanlar

| Katman | Sorumluluk | Yapmaz |
|---|---|---|
| Rota (controller) | Yol, izin dekoratörü, zod doğrulaması | İş kuralı |
| Servis | İş kuralı, transaction, kaynak sahipliği, yanıtın alanlarını seçme | HTTP nesnesi kullanmaz |
| Saf hesap | Puan, sıralama, takım dağıtımı, hakediş tutarı | Veritabanına erişmez; birim testi kolaydır |
| Şema ve migrasyon | Tekillik, CHECK, tetikleyici | — |

Ayrı bir repository katmanı bilerek yok: Drizzle sorguları zaten tipli ve test edilebilir, ara katman yalnızca tekrar üretirdi. Yanıtlarda tablo nesnesi doğrudan dönmez; servis göndereceği alanları tek tek seçer.

## 5. Bir isteğin yolculuğu

`POST /api/v1/me/applications/:id/respond` (daveti onaylama) örneği:

1. Caddy isteği API'ye iletir, istemci IP'sini ekler.
2. `AccessGuard`: IP sınırı → çerezden oturum → kullanıcı sınırı → CSRF belirteci ve `Origin` → erişim kuralı.
3. `zod` gövdeyi doğrular; bilinmeyen alan reddedilir.
4. `SelectionService.respond` tek transaction açar: başvurunun sahibi mi, davet süresi geçti mi, `confirmed_count < capacity` koşullu güncelleme, başvuru durumu, katılımcı rolü, denetim kaydı.
5. Hata olursa `ErrorFilter` yalnızca `{ code, message, requestId }` döner; ayrıntı sunucu günlüğündedir.

## 6. Çapraz konular

### 6.1 Oturum ve yetki
Sunucu tarafı oturum: çerezde rastgele 256 bit belirteç, veritabanında SHA-256 özeti. En çok 7 gün, 24 saat işlem yapılmazsa düşer. Çıkış, parola değişimi ve pasifleştirme oturumu anında iptal eder. Yetki üç aşamalıdır: rol → etkinlik → kaynağın sahibi. Ayrıntı: [03](03-yetki-matrisi.md).

### 6.2 Dinamik yapılandırma
| Nerede | Ne | Neden |
|---|---|---|
| Tablolar | Kontenjan, form alanı, değerlendirme ve jüri ölçütü, tarife, yaratıcı girdi türü, belge şablonu ve koşulu, ödül kategorisi, aşama, tema | Geçmiş, bütünlük kısıtı ve sorgu gerekir |
| `events.settings` (JSONB, zod şemalı) | Eşikler ve anahtarlar: devam yüzdesi, QR süresi, öncelik puanı, takım dağılımı, eşitlik kuralı, kota, saklama süresi | Tek formdan düzenlenir, tek şemayla doğrulanır |

`packages/shared/src/defaults.ts` yalnızca **yeni** etkinliğin başlangıç değeridir. "Önceki etkinlikten kopyala" bütün yapılandırmayı taşır, tarihleri yeni yıla kaydırır; kişi ve başvuru taşımaz.

### 6.3 Arka plan işleri
- E-posta, onu doğuran işlemle aynı transaction'da `email_outbox`'a yazılır. Worker `FOR UPDATE SKIP LOCKED` ile alır; hata olursa artan beklemeyle 5 kez dener. Kabul kaydı e-posta hatasından etkilenmez.
- Bütün zamanlı işler tekrar çalıştırılabilir; yinelenmeyi `dedupe_key` tekilliği önler.
- **Görünürlük worker'a bırakılmaz.** Jam teması ve sonuçlar sorgu anında açıklanma zamanına bakılarak döner; worker dursa da erken görünmez.

### 6.4 Dosyalar
Yükleme zinciri: boyut → içerikten tür tespiti → izin listesi → uzantı eşleşmesi → içerik taraması → kota → görselde yeniden kodlama → sunucunun ürettiği adla taşıma. Kullanıcının verdiği ad yola karışmaz. Özel dosya `no-store` ve `sandbox` politikasıyla gönderilir.

HTML5 paketi açılırken klasör dışına yazma, sembolik bağlantı, izinsiz uzantı, dosya sayısı ve açılmış boyut denetlenir. Paketten hiçbir şey sunucuda çalıştırılmaz.

### 6.5 Eş zamanlılık ve bütünlük
| Durum | Çözüm |
|---|---|
| Son kontenjana iki onay | `UPDATE quotas … WHERE confirmed_count < capacity` ve CHECK kısıtı |
| Mükerrer başvuru | `UNIQUE (event_id, applicant_id)` ve `UNIQUE (event_id, student_no)` |
| Mükerrer yoklama, oy | Tekil kısıt ve transaction |
| Tek kullanımlık bağlantı | `UPDATE … WHERE used_at IS NULL AND expires_at > now()` |
| Bir kişi, bir aktif takım | `left_at IS NULL` koşullu kısmi unique |
| Onaylı hakediş, gönderilmiş jüri puanı, kesin sürüm, yayınlanmış tema, denetim kaydı | Veritabanı tetikleyicisi değişikliği reddeder; servis atlansa bile korunur |
| Çakışan ekipman tahsisi | `EXCLUDE USING gist` |

### 6.6 Dış servis kesintisi
- **GitHub:** 4 sn zaman aşımı, 6 saatlik önbellek, art arda üç hatada 2 dakika istek atmama. Kesintide eski veri işaretlenerek gösterilir, değerlendirme sürer.
- **SMTP:** kuyrukta bekler, panelden durumu görülür ve yeniden denenir.

### 6.7 Hata, günlük, denetim
Hata kodları `packages/shared/src/errors.ts` içindedir. Günlük satırları JSON'dur; parola, belirteç, e-posta, telefon, öğrenci numarası ve adres alanları yazılmadan maskelenir, sorgu metni hiç yazılmaz. Kritik işlemler yalnızca eklenebilen `audit_logs` tablosuna düşer (rol, seçim, kabul, süre ve ödeme onayı, takım değişikliği, süre uzatma, jüri gönderimi, belge iptali, tema yayını, ayar değişikliği, transkript görüntüleme).

### 6.8 İki katmanlı tema
- **Panel:** sabit BAÜN renkleri, açık ve koyu tema.
- **Vitrin:** her etkinliğin kendi tema sürümü (renk, yazı tipi, desen, logo, kapak, bölüm sırası). Renkler onaltılık biçimde, yazı tipleri izin listesinden seçilir; metin ve zemin çiftleri WCAG AA kontrastını sağlamazsa sunucu yayınlamaz. Yayınlanan sürüm değişmez, arşivlenen dondurulur.

### 6.9 Zaman
Zamanlar `timestamptz` tutulur, `Europe/Istanbul` ile gösterilir. Süre kontrolü her zaman sunucudadır; tarayıcı saatine güvenilmez.

### 6.10 Performans
- Açık sayfa verisi API içinde 10 sn önbellektedir; görseller WebP, küçük resimler ayrı, genel dosyalar bir yıl önbelleklenir.
- Listeler sunucuda sayfalanır, süzülür ve sıralanır.
- Sayfa başına yaklaşık 160–210 KB betik; oyun yalnızca "Oyna" denince yüklenir.
- Yazı tipleri sitenin kendisinden gelir; Türkçe'ye özgü harfler 2–4 KB'lık ayrı dosyalardadır (`apps/web/src/app/turkce-harfler.css`).
- Ölçümler: [API](olcumler/api.md), [sayfalar](olcumler/sayfalar.md).

## 7. Ortamlar

| Ortam | Nasıl | Veri |
|---|---|---|
| Geliştirme | `infra/compose.yml` (PostgreSQL, Mailpit) ve `pnpm dev` | Demo verisi |
| Test | Her test dosyası kendi geçici veritabanını kurar ve siler | Test içinde üretilir |
| Üretim | `infra/compose.prod.yml` | Demo verisi, her gece sıfırlanır; `DEMO_MODE=false` ile boş kurulum |

Ortam değişkenleri açılışta zod ile doğrulanır; eksik veya geçersizse uygulama başlamaz.
