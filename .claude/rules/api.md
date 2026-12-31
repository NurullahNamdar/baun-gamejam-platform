---
paths:
  - "apps/api/**/*"
---

# API kuralları (NestJS)

## Modül düzeni
```
modules/<ad>/
  <ad>.module.ts
  <ad>.controller.ts     HTTP: rota, guard, decorator, DTO doğrulama, yanıt DTO'su
  <ad>.service.ts        iş kuralı, transaction sınırı, politika çağrısı
  <ad>.repository.ts     yalnızca Prisma sorguları
  <ad>.policy.ts         kaynak sahipliği kararları (gerekirse)
  dto/                   packages/shared şemalarından türetilen tipler
  <ad>.service.spec.ts   birim testleri
test/                    entegrasyon testleri (Supertest + Testcontainers)
```
- Controller Prisma'ya dokunmaz; repository iş kuralı içermez.
- Rotalar `/api/v1/...`. Etkinliğe ait kaynaklar `/api/v1/events/:eventId/...` altında.

## Yetki
- Her controller metodunda ya `@Public()` ya da `@RequireEventPermission(...)`/`@RequireGlobalPermission(...)` bulunur. Varsayılan: kimlik doğrulama zorunlu (global guard).
- Rota parametresindeki `eventId` ile kaynağın gerçek `event_id`'si servis katmanında karşılaştırılır. Uyuşmazlık 404 döner.
- Kaynak sahipliği `*.policy.ts` içinde, test edilebilir saf fonksiyonlarla yazılır.
- Yazma uç noktaları `EventWritableGuard`'dan geçer (arşivlenmiş etkinlikte `EVENT_ARCHIVED`).

## Doğrulama ve yanıt
- Girdi: `ZodValidationPipe` + `packages/shared` şeması (`.strict()`, bilinmeyen alan reddedilir).
- Çıktı: açık yanıt DTO'su; Prisma nesnesi doğrudan dönmez. Parola özeti, özel not, iç alanlar hiçbir yanıta girmez.
- Listeler: sunucu tarafında sayfalama (`page`, `pageSize` ≤ 100), izin listesindeki alanlarla sıralama ve filtre.
- Hatalar: `AppException(code, httpStatus, details?)`; `AllExceptionsFilter` `{ code, message, requestId }` döner.

## Veri ve eş zamanlılık
- Birden fazla tabloyu değiştiren işlem `prisma.$transaction` içinde yapılır. Kontenjan gibi yarış koşulları koşullu `UPDATE ... WHERE ... RETURNING` ya da `SELECT ... FOR UPDATE` ile çözülür; `SERIALIZABLE` hatasında en fazla 3 yeniden deneme.
- Ham SQL yalnızca `Prisma.sql` etiketli şablonla.
- Zaman karşılaştırmaları veritabanında (`now()`).

## Arka plan işleri
- E-posta asla doğrudan gönderilmez: aynı transaction içinde `email_outbox` kaydı oluşturulur, worker gönderir.
- Kuyruk işleri idempotent olmalı (aynı iş iki kez çalışırsa sonuç değişmez). İş verisinde kişisel veri yerine kimlik taşınır.

## Güvenlik
- Hız sınırı: `@Throttle` ile uç nokta bazlı (giriş, e-posta kodu, oy, yükleme ayrı).
- Durum değiştiren isteklerde CSRF token ve `Origin` kontrolü (global guard).
- Dosya yükleme yalnızca `files` modülü üzerinden: boyut sınırı akışta, magic byte, izin listesi, güvenli anahtar, SHA-256, tarama.
- Kritik işlemler `AuditService.record(...)` ile kaydedilir.
- Log'a nesne basarken maskeleme listesine güven; yine de token, parola, dosya URL'si loglanmaz.

## Swagger
- Her uç nokta `@ApiOperation` ve yanıt şemasıyla belgelenir; Swagger yalnızca development ve test ortamında açıktır.
