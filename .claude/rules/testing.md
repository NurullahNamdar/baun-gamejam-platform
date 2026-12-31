---
paths:
  - "**/*.test.ts"
  - "e2e/**/*"
  - "apps/api/perf/**/*"
---

# Test kuralları

- Entegrasyon testi `test/harness.ts` ile geçici PostgreSQL ve gerçek HTTP kullanır; veritabanı taklit edilmez. GitHub ve SMTP için yerel sahte sunucu, "kapalı" hali dahil.
- Kabul testi adında numarası yazar (`AT-02: …`). Eşleme `docs/08-test-raporu.md` §2.
- Eş zamanlılık testi gerçekten paralel istek gönderir ve sonucu veritabanından doğrular.
- E2E üretim derlemesine karşı koşar, `watch(page)` ile istisna ve CSP ihlali yakalar.
- Başarısız testi zayıflatma veya atlama; nedenini bul.
