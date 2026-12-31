# 06 · API

> Uç nokta tabloları `pnpm --filter @gj/api belge` komutuyla koddan üretilir; elle düzenlenmez.

## Ortak kurallar

- **Kök:** `/api/v1`. İstek ve yanıt JSON'dur; dosya yüklemeleri `multipart/form-data`.
- **Oturum:** `__Host-gj` çerezi (HttpOnly, Secure, SameSite=Lax). Belirtilmeyen her uç nokta oturum ister.
- **Yazma istekleri:** `X-CSRF-Token` başlığı zorunludur (değer `GET /auth/me` yanıtında). `Origin` başka bir siteyse istek reddedilir.
- **Etkinlik kapsamı:** `:event` yerine kimlik veya kısa ad (slug) yazılabilir. Etkinlikte rolü olmayan **404**, rolü yetmeyen **403** alır.
- **Doğrulama:** Bilinmeyen alan reddedilir. Hatalı alanlar `fields` içinde döner.
- **Sayfalama:** `page`, `pageSize` (en çok 100); yanıt `{ items, total, page, pageSize }`.
- **Hız sınırı:** IP başına dakikada 3.000, kullanıcı başına 600 istek. Daha dar sınırlar tabloda yazar.

```json
{ "code": "QUOTA_FULL", "message": "Bu kategoride kontenjan doldu.", "requestId": "3f0c…" }
```

| Durum | Anlamı |
|---|---|
| 400 | Doğrulama hatası veya iş kuralına uymayan veri |
| 401 / 403 / 404 | Oturum yok / izin yok / kaynak yok ya da size görünmüyor |
| 409 | Çakışma: mükerrer, kontenjan dolu, süre geçti, kayıt kilitli |
| 413 / 429 | Dosya büyük / çok sık istek |

## Uç noktalar

<!-- otomatik:başla -->
<!-- otomatik:bitir -->
