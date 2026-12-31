---
paths:
  - "packages/db/**/*"
---

# Veritabanı kuralları (Prisma + PostgreSQL)

- Tek kaynak `packages/db/prisma/schema.prisma`. Tasarım `docs/02-veri-modeli.md`; şema değişince belgeyi de güncelle (ER diyagramı dahil).
- Model adları PascalCase, tablo ve sütunlar snake_case (`@@map`, `@map`). Kimlikler UUIDv7 (`@db.Uuid`); zamanlar `@db.Timestamptz`; para `@db.Decimal(12, 2)`; e-posta `citext`.
- Her tabloda `created_at`, `updated_at`.
- Prisma'nın ifade edemediği kısıtlar (CHECK, kısmi unique, `EXCLUDE`, trigger) migrasyon SQL'ine elle eklenir ve migrasyon dosyasında yorumla açıklanır. Her kısıt için ilgili AT ya da kural notu yazılır.
- `main`'e girmiş migrasyon dosyası **düzenlenmez**; düzeltme yeni migrasyonla yapılır.
- Migrasyon adları anlamlı: `20261210_add_application_constraints`.
- Seed (`packages/db/seed/`): yalnızca sentetik veri (Faker `tr` yerel ayarı), sabit tohum (deterministik). Etkinlikler `02-veri-modeli.md` §7'deki dört senaryo. Demo hesap parolaları ortam değişkeninden gelir, kodda yazılı değildir.
- Seed hem boş veritabanında hem `db:reset` sonrası sorunsuz çalışmalı.
- Yedekleme ve geri yükleme script'leri `infra/scripts/` altında; geri yükleme belgelenir ve denenir.
