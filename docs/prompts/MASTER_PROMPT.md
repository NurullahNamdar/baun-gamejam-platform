# Master prompt · Faz 0

## Nasıl kullanılır
1. **Klasör:** Zip'i `C:\Projeler\baun-gamejam-platform` gibi kısa bir yola aç. OneDrive ile eşitlenen klasörlerden (Masaüstü, Belgeler) ve boşluk ya da Türkçe karakter içeren yollardan kaçın; `node_modules` ve Docker bu klasörlerde sorun çıkarır.
2. **Ön koşullar:** Git, Node.js LTS, Docker Desktop (WSL 2 altyapısıyla, açık), VS Code + Claude Code eklentisi, GitHub hesabı. Eksik olanları Claude Code kontrol edip söyleyecek.
3. VS Code'da **File → Open Folder** ile klasörü aç. Claude Code panelini aç ve Claude Code'un klasöre güvenmesine izin ver. `.claude/settings.json` içindeki izinler bu onaydan sonra devreye girer.
4. Modu **Plan** yap: istem kutusunun altındaki mod göstergesinden "Plan"ı seç ya da `/plan` yaz.
5. Aşağıdaki kutunun içindeki metnin tamamını kopyalayıp gönder.
6. Plan gelince oku. Değiştirmek istediğin yeri yorumla, sonra onayla.
7. İş bitince Claude Code doğrulama raporu ve elle denemen gereken adımları verecek. Birlikte kontrol edin, sonra `/faz-kapat 0` yaz.
8. Sonraki fazlar: `/faz 1`, `/faz 2`… Eklentide `/faz` komutu listede görünmezse şunu yaz: *"Faz N'i başlat: `.claude/skills/faz/SKILL.md` dosyasındaki adımları N için uygula."*

İpucu: Her faza yeni bir sohbetle başla. Bağlam temiz kalır; gereken her şey `CLAUDE.md`, `docs/` ve Git geçmişinde zaten var.

---

## Gönderilecek metin

```text
Merhaba. Bu repo BAÜN Oyun Geliştirme Kampı ve Game Jam Yönetim Platformu dönem projem. Şu an yalnızca belgeler ve Claude Code yapılandırması var; kodu fazlar halinde birlikte yazacağız. Bugün Faz 0'ı (iskelet ve altyapı) yapıyoruz.

ÖNCE OKU
- CLAUDE.md ve .claude/rules/ altındaki dosyalar
- docs/00-faz-plani.md: §1 İlkeler, Faz 0, §4 "bitti" tanımı, §5 Git akışı
- docs/01-mimari.md: §2, §3, §4, §6.9, §6.12, §7
- docs/05-tasarim-sistemi.md: §2 renk token'ları, §3 tipografi, §5 bileşenler
- docs/kararlar/0001-teknoloji-yigini.md
- .claude/skills/faz/SKILL.md (çalışma adımları; Faz 0 için de bunları izle)

A. ORTAM KONTROLÜ
Windows + VS Code kullanıyorum. Şunları kontrol et, sonucu tablo olarak göster: git, Node.js (LTS mi?), corepack ve pnpm, Docker Desktop (çalışıyor mu, compose v2 var mı), GitHub CLI (gh, opsiyonel). Benim kurmam gereken bir şey varsa adımları ver ve bekle.

B. GIT
- Repo başlatılmamışsa: git init -b main. Mevcut dosyalarla ilk commit: "docs: proje belgeleri ve Claude Code yapılandırması".
- faz-0/iskelet dalını aç.
- Uzak depo için önerini söyle (gh varsa private bir "baun-gamejam-platform" deposu). Çalıştırmadan önce sor.

C. PLAN (onayımı bekle)
/faz skill'indeki plan başlıklarıyla bir plan sun. Ayrıca şunları netleştir:
1. Paket adları: @gj/web, @gj/api, @gj/shared, @gj/db, @gj/config
2. Sürümler: ana bağımlılıkların güncel kararlı sürümlerini npm'den kontrol et; tabloyu ADR-0001'e yazacağız
3. Node sürümü: .nvmrc, package.json "engines" ve "packageManager" alanları
4. API test aracı: Jest mi Vitest mi (NestJS uyumluluğuna göre), gerekçesiyle
5. Compose: servisler, portlar (CLAUDE.md'deki varsayılanlar), sağlık kontrolleri, kalıcı volume'ler, MinIO kovalarını (private, public, games) oluşturan init, ClamAV ayrı profilde
6. Env şemaları: api ve web için ayrı zod şemaları, .env.example
7. Tasarım: shell.css token'ları (açık/koyu), Tailwind eşlemesi, shadcn kurulumu, next/font ile 4 yazı tipi
8. CI iş akışı adımları

D. UYGULAMA (onaydan sonra; her mantıklı adım ayrı commit)
- Kök: pnpm-workspace.yaml, turbo.json, kök script'ler (dev, build, lint, typecheck, test, test:e2e, format, db:migrate, db:seed, db:reset)
- packages/config: tsconfig tabanları (strict, noUncheckedIndexedAccess), ESLint (typescript-eslint; dangerouslySetInnerHTML yasağı), Prettier
- packages/shared: errors.ts (hata kodları + Türkçe mesaj anahtarları), env şeması yardımcıları, auth/permissions.ts iskeleti (03-yetki-matrisi.md'deki rol ve izin anahtarları tip olarak; rol-izin eşlemesi Faz 1'de dolacak), defaults.ts iskeleti
- packages/db: Prisma şeması (şimdilik yalnızca User iskeleti, UUIDv7), ilk migrasyon, seed çatısı (Faker tr, sabit tohum), db:reset
- apps/api: main.ts (Helmet, global ZodValidationPipe, AllExceptionsFilter, requestId, pino + maskeleme listesi, Swagger yalnızca development/test), worker.ts (BullMQ bağlantısı, örnek sağlık işi), infra modülleri (prisma, redis, S3 depolama istemcisi, mail iskeleti), GET /api/health (veritabanı, Redis ve MinIO durumu). Env doğrulaması başarısızsa uygulama başlamasın.
- apps/web: App Router; (vitrin), (panel), (auth) rota grupları ve her birinde bir sayfa; shell.css token'ları ve next-themes ile açık/koyu geçiş; shadcn temel bileşenleri (button, input, label, card, badge, dialog, toast, skeleton, table); ortak LoadingState, EmptyState, ErrorState (requestId gösterir); panel düzeni (taslaktaki sol menü) ve vitrin düzeni (taslaktaki üst menü) yalnızca iskelet olarak. Sahte veri yok: içerik alanları boş durum gösterir.
- infra/compose.yml: postgres, redis, minio + init, mailpit, clamav (profile: security)
- Testler: api'de /api/health entegrasyon testi (Testcontainers), shared'da bir birim test, web'de bir bileşen testi, e2e'de "ana sayfa açılıyor ve tema değişiyor". Hepsi pnpm test / pnpm test:e2e ile çalışsın.
- CI (.github/workflows/ci.yml): pnpm install (önbellekli), lint, typecheck, test, pnpm audit --prod (yüksek seviyede başarısız), gitleaks
- Pre-commit: husky + lint-staged (prettier, eslint) + gitleaks
- .env.example, CHANGELOG.md (Keep a Changelog biçimi), README'ye Windows için adım adım kurulum bölümü, .vscode/extensions.json önerileri, ADR-0001 sürüm tablosu

E. DOĞRULAMA
/faz skill'inin 4. adımını uygula: tüm komutları çalıştır, Faz 0 doğrulama listesini madde madde raporla, docs/savunma/faz-0.md'yi yaz, elle denemem gerekenleri numaralı liste olarak ver ve dur. Faz 1'e geçme.
```
