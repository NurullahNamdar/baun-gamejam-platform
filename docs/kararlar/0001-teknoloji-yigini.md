# ADR-0001 · Teknoloji yığını

- **Durum:** Kabul edildi; Prisma, BullMQ/Redis, MinIO ve Turborepo kararları [ADR-0002](0002-sade-altyapi.md) ile değişti
- **Tarih:** 2026-12-08
- **Karar veren:** Nurullah Namdar

## Bağlam
Proje; tip güvenliği (TypeScript), ilişkisel veritabanı, katman ayrımı, merkezi hata yönetimi, arka plan işleri, dosya güvenliği, HTML5 oyun izolasyonu ve HTTPS ile canlı yayın istiyor. Geliştirici tek kişi; teslim tarihi belli değil. Hocanın zorunlu tuttuğu bir teknoloji yok.

## Karar
- **Monorepo:** pnpm workspaces + Turborepo. Web ve API aynı zod şemalarını `packages/shared` üzerinden paylaşır.
- **Web:** Next.js App Router. Vitrin ve arşiv için SSR/SEO, paneller için React.
- **API:** NestJS. Modül, guard, interceptor ve filter yapısı katman ayrımını ve yetki katmanlarını doğal kılar. Worker aynı kod tabanında ayrı bir süreçtir.
- **Veri:** PostgreSQL + Prisma. Prisma'nın ifade edemediği kısıtlar migrasyon SQL'iyle eklenir.
- **Kuyruk:** BullMQ + Redis. Redis ayrıca hız sınırı ve kısa süreli önbellek için kullanılır.
- **Dosya:** MinIO (S3 uyumlu): özel, genel ve oyun kovaları ayrı.
- **Yayın:** Docker Compose + Caddy. Sunucu henüz belli değil; mimari herhangi bir Linux sunucuda çalışacak şekilde ortam değişkenleriyle yapılandırılır.

## Değerlendirilen alternatifler
| Alternatif | Neden seçilmedi |
|---|---|
| Yalnızca Next.js (API route'ları) | Katman ayrımı, guard yapısı ve uzun süren arka plan işleri için ek altyapı gerekiyor; worker süreci ayrı kurulmak zorunda |
| Web Vercel'de, API ayrı sunucuda | İki farklı alan adı arasında çerez, CSRF ve CORS yönetimi karmaşıklaşır; güvenlik yüzeyi büyür |
| Express + elle katmanlama | NestJS'in hazır verdiği DI, guard ve modül yapısının yeniden yazılması gerekir |
| Drizzle ORM | Uygun bir seçenek; Prisma'nın şema dosyası ve migrasyon akışı belge ve savunma açısından daha okunaklı bulundu |
| JWT ile durumsuz oturum | Oturum iptali (çıkış, parola değişikliği, hesap pasifleştirme) zorlaşır; sunucu tarafı oturum seçildi |

## Sonuçlar
- Tek sunucuda Docker Compose ile çalışır.
- Sürümler `pnpm-lock.yaml` ile kilitlidir. Teslimdeki ana sürümler: Node.js 24, Next.js 16.5, React 19.3, NestJS 12.8, Drizzle ORM 0.45, zod 4.6, Tailwind CSS 4.3, PostgreSQL 16, Playwright 1.63, Vitest 5.1.
