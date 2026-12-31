---
paths:
  - "apps/api/src/db/**/*"
  - "apps/api/drizzle/**/*"
---

# Veritabanı kuralları

- Kaynak `src/db/schema/*.ts`. Değişiklikten sonra `pnpm --filter @gj/api build && pnpm db:generate`; `main`'e girmiş migrasyon düzenlenmez.
- Şemada anlatılamayan kural (tetikleyici, EXCLUDE) ayrı ve yorumlu SQL migrasyonuna yazılır: `drizzle-kit generate --custom`.
- Para kuruş cinsinden tam sayı, zaman `timestamptz`, kimlik `uuid`.
- Tekillik ve sınır kuralı servis kontrolüne bırakılmaz; kısıt adı `common/errors.ts` içinde hata koduna bağlanır.
- Demo verisi `src/demo/`: yalnızca sentetik, sabit tohumlu.
