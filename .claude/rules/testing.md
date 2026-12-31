---
paths:
  - "**/*.spec.ts"
  - "**/*.test.ts"
  - "**/*.spec.tsx"
  - "**/*.test.tsx"
  - "apps/api/test/**/*"
  - "e2e/**/*"
  - "perf/**/*"
---

# Test kuralları

## Türler
| Tür | Araç | Nerede | Ne için |
|---|---|---|---|
| Birim | Vitest (web, shared), Jest (api) | kaynak dosyanın yanında `*.spec.ts` | saf iş kuralları, politikalar, hesaplamalar (puan, devam oranı, takım üretimi, tarife çözümleme) |
| Entegrasyon | Supertest + Testcontainers (gerçek Postgres/Redis) | `apps/api/test/` | uç nokta + yetki + veritabanı kısıtları + transaction |
| E2E | Playwright | `e2e/` | kullanıcı akışları, HTML5 izolasyonu, erişilebilirlik (axe) |
| Performans | k6 | `perf/` | eş zamanlı başvuru, teslim, oy; ölçüm raporu |

## Kurallar
- Kabul testleri adlarıyla yazılır: `describe('AT-02: son kontenjana eş zamanlı iki kabul kotayı aşmaz', ...)`. 24 AT'nin listesi `docs/01-mimari.md` §8.
- Eş zamanlılık testleri gerçekten paralel istek gönderir (`Promise.all`, en az 10 istek) ve sonucu veritabanından doğrular.
- Entegrasyon testlerinde veritabanı taklit edilmez. Harici servisler (SMTP, GitHub) yerel taklit sunucularla test edilir (Mailpit, msw veya basit HTTP sunucusu), "servis kapalı" senaryosu dahil.
- Yetki testleri `03-yetki-matrisi.md`'den tablo güdümlü üretilir: her izin anahtarı için izinli rol 2xx, izinsiz rol 403 veya 404. IDOR senaryoları (başka etkinlik kimliği, başka kullanıcının kaynağı, ayrılmış takım üyesi) ayrıca yazılır.
- Testler birbirinden bağımsızdır, sıradan etkilenmez; zaman gerektiren testler saat enjekte eder ya da veritabanı zamanını kontrollü ayarlar.
- Test verisi fabrikalarla (`test/factories`) üretilir; gerçek kişisel veri yok.
- Bir test başarısız olduğunda testi zayıflatma ya da atlama (`.skip`); önce nedenini bul. Gerçekten yanlış bir test ise bunu açıkça belirt.
- CI'da tüm testler tek komutla çalışır ve rapor üretir (JUnit XML + HTML); rapor `docs/test-raporu/` altına özetlenir.
