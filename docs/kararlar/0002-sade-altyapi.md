# ADR-0002 · Drizzle, PostgreSQL kuyruğu ve disk depolama

- **Durum:** Kabul edildi. ADR-0001'deki Prisma, BullMQ/Redis, MinIO ve Turborepo seçimlerinin yerine geçer.
- **Tarih:** 2026-12-31

## Bağlam
Teslim 3 Ocak 2027, geliştirici tek kişi, uygulama küçük bir sunucuda kesintisiz çalışmalı. Her ek servis yeni bir arıza noktası ve bellek maliyeti demek. Geliştirme makinesindeki Windows Akıllı Uygulama Denetimi de imzasız yerel motorları engelleyebiliyor.

## Karar
| Konu | Önce | Şimdi | Neden |
|---|---|---|---|
| ORM | Prisma | Drizzle ORM | Saf JavaScript, motor indirmez. CHECK ve kısmi unique indeksler şemada tanımlanır |
| Kuyruk | BullMQ + Redis | PostgreSQL `jobs` tablosu, `FOR UPDATE SKIP LOCKED` | İş kaydı, onu doğuran işlemle aynı transaction'da oluşur; ayrı servis yok |
| Dosya | MinIO | Diskte ayrı `private`, `public`, `games` alanları, `FilesService` arkasında | Özel dosyalar yalnızca yetki kontrolünden sonra API üzerinden akar |
| Derleme | Turborepo | pnpm betikleri | Üç paket için sıra zaten belli; ek araç kazanç sağlamıyor |
| Parola özeti | `argon2` paketi | Node 24 yerleşik `crypto.argon2` (argon2id) | Yerel modül derlemesi gerekmez |

## Sonuçlar
- Çalışan servisler: web, api, worker, PostgreSQL, Caddy.
- Sistem tek sunucu için tasarlandı. Birden fazla API kopyası gerekirse `FilesService` S3 uyumlu bir depoya, bellek içi hız sınırı ortak bir depoya taşınmalıdır.
