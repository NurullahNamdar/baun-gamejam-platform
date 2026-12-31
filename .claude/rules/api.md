---
paths:
  - "apps/api/**/*"
---

# API kuralları

- Modül: `<ad>.module.ts` içinde rotalar, `<ad>.service.ts` içinde kural, saf hesaplar ayrı dosyada. Rota iş kuralı içermez, servis HTTP nesnesi kullanmaz.
- Her rotada erişim dekoratörü: `@Public()`, `@SignedIn()`, `@Can('izin')`, `@GlobalCan('izin')`. Yazılmazsa oturum ister. Yeni herkese açık rota, erişim testindeki listeye bilerek eklenir.
- Alt kaynak her zaman `event.id` ile birlikte sorgulanır; bulunamazsa `found()` ile 404.
- Girdi `zod(Sema)`; nesneler `z.strictObject`. Yanıtta tablo satırı doğrudan dönmez, alanlar tek tek seçilir.
- Birden çok tabloyu değiştiren iş tek transaction. Yarış koşulu, koşullu `UPDATE … RETURNING` veya `for('update')` ile çözülür.
- E-posta doğrudan gönderilmez: `mail.queue(tx, …)`. Zamanlı iş tekrar çalıştırılabilir olmalı (`dedupeKey`).
- Kritik işlem: `audit.record(tx, …)`; ayrıntıda kişisel veri olmaz.
- Dosya yalnızca `FilesService.store` ile alınır.
- Hata: `throw new AppError('KOD')`; yeni kod `packages/shared/src/errors.ts` içine.
- Yeni rota için `belge/aciklamalar.ts` satırı ekle, `pnpm --filter @gj/api belge` çalıştır.
