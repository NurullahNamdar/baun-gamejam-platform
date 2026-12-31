# 02 · Veri modeli ve ER diyagramı

> Tek kaynak `apps/api/src/db/schema/` ve `apps/api/drizzle/` altındaki migrasyonlardır. 3. bölüm `pnpm --filter @gj/api belge` komutuyla çalışan veritabanından üretilir; elle düzenlenmez.

## 1. Kurallar

- **Anahtar:** `uuid`. Adreslerde görünen etkinlik ve oyunlarda ayrıca `slug` vardır. Tahmin edilemez kimlik tek başına koruma sayılmaz; yetki her istekte denetlenir.
- **Zaman:** `timestamptz`. **Para:** kuruş cinsinden tam sayı; kayan nokta kullanılmaz.
- **Durumlar** PostgreSQL enum tipidir ve `packages/shared/src/enums.ts` ile aynı adları taşır.
- **Normalizasyon:** 3NF. Bilinçli istisnalar:

| İstisna | Neden |
|---|---|
| `applications` ad, numara, bölüm, sınıf ve not ortalamasını kopyalar | Öğrenci sonradan bölüm değiştirse de başvuru o günkü haliyle kalır |
| `payouts` süre, oran ve tutarı saklar | Tarife değişse de onaylı hakediş değişmez |
| `team_members.event_id` | "Etkinlikte tek aktif takım" kısmi unique indeksi için gerekir |
| `quotas.confirmed_count` | Son kontenjanda yarışı tek satırlık koşullu güncellemeyle çözer |
| `events.settings` (JSONB) | Eşikler tek formdan yönetilir; `EventSettings` zod şeması dışında veri giremez |

## 2. Veritabanının kendi koruduğu kurallar

Servisteki kontrol atlansa bile aşağıdakiler veritabanında reddedilir:

- Bir kişi bir etkinliğe bir kez başvurur, bir kez oy verir, bir eğitimde bir kez yoklanır.
- Onaylanan kişi sayısı kontenjanı aşamaz (`CHECK`).
- Yayınlanan tema sürümü, onaylı hakediş, gönderilmiş jüri puanı ve kesin oyun sürümü değiştirilemez (tetikleyici).
- Hakediş düzeltmesi ve denetim kaydı yalnızca eklenir. Denetim kaydında hesap silinirse yalnızca kişi alanı boşalır.
- Aynı ekipman aynı saatte iki yere verilemez (`EXCLUDE`).

**Arşiv bütünlüğü:** arşivlenen etkinliğin teması `FROZEN` olur ve bütün yazma uç noktaları kapanır (tek istisna belge iptali). Yeni etkinlik eskisinden yalnızca yapılandırma **kopyalar**, kayıt paylaşmaz.

**Saklama:** transkriptler, sonuç tarihinden `retention.transcriptDays` gün sonra silinir (varsayılan 180); başvuru kaydı istatistik için kalır. Süresi geçen oturum 30, giriş denemesi 30, tek kullanımlık belirteç 7, gönderilmiş e-posta 90 gün sonra silinir.

## 3. Diyagramlar ve tablolar

<!-- otomatik:başla -->
<!-- otomatik:bitir -->
