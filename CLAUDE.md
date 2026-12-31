# BAÜN Oyun Geliştirme Kampı ve Game Jam Yönetim Platformu

İleri İnternet Programlama dönem projesi (Balıkesir Üniversitesi, Bilgisayar Mühendisliği). Tek geliştirici: Nurullah Namdar. Kamp ve Game Jam etkinliklerini başvurudan arşive kadar yöneten, yıllarca kullanılabilecek, yapılandırılabilir bir web uygulaması.

Puanlama: fonksiyonel 30, güvenlik 20, mimari ve veritabanı 15, UI/UX 10, test ve performans 10, Git/doküman/canlı 5, bireysel savunma 10 (4 puanı canlı kod değişikliği). **Çalışmayan, sahte ya da yalnızca arayüzü olan özellik puan almaz. Güvenlik açığı olan modül tam puan alamaz.**

## Belgeler (bir işe başlamadan önce ilgili bölümü oku)
- `docs/00-faz-plani.md`: fazlar, kapsam, doğrulama listeleri, "bitti" tanımı, Git akışı
- `docs/01-mimari.md`: teknoloji gerekçeleri, klasör yapısı, çapraz konular, kabul testi (AT) eşlemesi
- `docs/02-veri-modeli.md`: tablolar, kısıtlar, indeksler, `event.settings` şeması, seed planı
- `docs/03-yetki-matrisi.md`: roller, izin anahtarları, kaynak sahipliği kuralları
- `docs/05-tasarim-sistemi.md` ve `docs/tasarim/taslaklar/`: token'lar, bileşenler, ekran taslakları
- `docs/kararlar/`: mimari karar kayıtları (ADR)
- `docs/savunma/`: faz bazlı savunma notları

Kod ile belge çelişirse dur ve sor. Bilinçli bir sapma gerekiyorsa önce `docs/kararlar/` altına ADR yaz, sonra kodu değiştir.

## Değişmez kurallar
1. **Sahte işlev yok.** Sabit veriyle "çalışıyormuş gibi" görünen ekran, TODO bırakılmış uç nokta, taklit (mock) edilmiş üretim kodu yazma. Bir parça bitmeyecekse açıkça söyle.
2. **Yetki her zaman sunucuda.** Her uç noktada rol + etkinlik kapsamı + kaynak sahipliği kontrol edilir (`03-yetki-matrisi.md`). Arayüzde gizlemek yetki değildir.
3. **İş parametresi kodda sabit olmaz.** Kontenjan, öncelik, form alanları, takım kuralları, devam eşiği, yaratıcı girdi türleri, ücretler, jüri kriterleri, sertifika koşulları, tarihler ve temalar veritabanından/`event.settings`'ten gelir. Varsayılanlar yalnızca `packages/shared/src/defaults.ts` içinde ve yalnızca yeni etkinlik oluşturulurken kullanılır.
4. **Gizli bilgi repoya girmez.** `.env` dosyalarını okuma, yazdırma, commit etme. Yeni değişken gerekiyorsa `.env.example`'a sahte değerle ekle ve env şemasına (zod) tanımla.
5. **Gerçek kişisel veri yok.** Seed ve testlerde yalnızca sentetik veri. Loglarda öğrenci numarası, telefon, e-posta, token, parola, dosya URL'si olmaz (pino maskeleme listesi).
6. **Zaman otoritesi veritabanıdır.** Son tarih, tema açıklama, sonuç yayını kontrolleri `now()` ile yapılır; istemci saatine güvenilmez.
7. **Bütünlük veritabanında da korunur.** Mükerrerlik, kontenjan ve tekillik kuralları için unique/CHECK/kısmi indeks kullan; servis kontrolü tek başına yetmez.
8. **Testsiz özellik bitmiş sayılmaz.** İlgili AT'ler ve yetki testleri aynı fazda yazılır.
9. **"Bitti" demeden önce çalıştır:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (gerekirse `pnpm test:e2e`). Çıktıyı özetle; başarısız bir testi atlatmak için testi zayıflatma ya da güvenlik kontrolünü gevşetme.
10. **Belirsizlikte sor.** Dokümanda olmayan bir iş kuralını uydurma; varsayım yapman gerekiyorsa açıkça yaz.

## Teknoloji yığını
pnpm workspaces + Turborepo · TypeScript strict · Next.js App Router (web) · NestJS (api + worker) · Prisma + PostgreSQL · BullMQ + Redis · MinIO (S3) · Tailwind + shadcn/ui · zod (ortak şemalar) · react-hook-form · pino · Vitest/Jest, Supertest, Testcontainers, Playwright, k6 · Docker Compose + Caddy.

Sürüm politikası: Kurulumda güncel kararlı (LTS) sürümler seçilir ve `pnpm-lock.yaml` ile kilitlenir. Önemli sürüm seçimleri `docs/kararlar/0001-teknoloji-yigini.md` dosyasına yazılır. Yeni bağımlılık eklemeden önce gerçekten gerekli mi düşün; ekliyorsan neden gerektiğini commit mesajına yaz.

## Klasör yapısı
```
apps/web        Next.js: (vitrin) etkinlik vitrini, (panel) rol bazlı paneller, (auth)
apps/api        NestJS: src/main.ts (HTTP), src/worker.ts (kuyruk), common/, infra/, modules/
packages/shared zod şemaları, enum'lar, izinler, hata kodları, ayar şeması, varsayılanlar
packages/db     prisma/schema.prisma, migrations/, seed/
packages/config ortak tsconfig, eslint, prettier
infra/          compose.yml, compose.prod.yml, Caddyfile, scripts/ (yedekleme)
e2e/            Playwright · perf/ k6 · docs/ belgeler
```

## Komutlar
Faz 0'da oluşturulur; değişirse burayı güncelle.
- `docker compose -f infra/compose.yml up -d`: Postgres, Redis, MinIO, Mailpit
- `pnpm dev`: web + api + worker
- `pnpm lint` · `pnpm typecheck` · `pnpm test` · `pnpm test:e2e`
- `pnpm db:migrate` · `pnpm db:seed` · `pnpm db:reset`
- `pnpm --filter @gj/api test -- <desen>`: tek paketin testi

## Kod kuralları (özet; ayrıntı `.claude/rules/`)
- Tanımlayıcılar, dosya adları, veritabanı ve API İngilizce. **Kullanıcıya görünen her metin Türkçe.** Yorumlar ve belgeler Türkçe olabilir.
- API modülü: `controller` (HTTP, guard, DTO) → `service` (iş kuralı, transaction, politika) → `repository` (Prisma). Katman atlanmaz.
- İstek ve yanıt şemaları `packages/shared` içinde zod ile tanımlanır; web ve api aynı şemayı kullanır. Yanıt her zaman açık bir DTO'dur, veritabanı nesnesi doğrudan dönmez.
- Hatalar `packages/shared/src/errors.ts` kodlarıyla (`QUOTA_FULL`, `DEADLINE_PASSED`…) döner; istemciye yığın izi ya da SQL gitmez.
- Kritik işlemler `audit_log`'a yazılır (liste: `01-mimari.md` §6.9).
- Uzun işler (e-posta, PDF, görsel, GitHub, zip) kuyruğa gider; istek beklemez.
- Arayüzde her ekranın yükleniyor, boş, hata ve başarı durumu vardır; kritik işlemler onay ister; mobil ve klavye ile kullanılabilir.

## Çalışma akışı
- Fazlar `docs/00-faz-plani.md` sırasıyla ilerler. Bir faz, doğrulama listesi Nurullah'la birlikte kontrol edilmeden kapanmaz; onay almadan sonraki faza geçme.
- Faz başlatmak: `/faz N`. Faz kapatmak: `/faz-kapat N` (`.claude/skills/`).
- Her faz `faz-N/kisa-ad` dalında yapılır, PR ile `main`'e birleşir, `v0.N.0` etiketi ve `CHANGELOG.md` girdisi alır.
- Commit: Conventional Commits, açıklama Türkçe (`feat(applications): mükerrer başvuru engeli`). Küçük ve anlamlı commit'ler.
- Büyük bir değişiklikten önce plan sun (plan modu), onay bekle.
- Her faz sonunda `docs/savunma/faz-N.md` yaz: modül nasıl çalışır, hangi karar neden alındı, en riskli yer neresi, canlı değişiklikte nereye dokunulur.

## Ortam notları
- Geliştirme makinesi Windows + VS Code (Claude Code eklentisi). Docker Desktop (WSL 2) kullanılır.
- Script'ler platformdan bağımsız olmalı: `rm -rf`, `export` gibi yalnızca Unix'e özgü komutlar yerine Node script'leri veya `cross-env`/`rimraf` benzeri araçlar kullan. Satır sonları LF (`.gitattributes`).
- Port çakışmasında varsayılanlar: web 3000, api 3001, Postgres 5432, Redis 6379, MinIO 9000/9001, Mailpit 8025.
