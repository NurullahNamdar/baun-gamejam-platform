# Savunma notları

Amaç: mimariyi, veri modelini ve güvenliği kısa anlatmak; canlı değişiklikte doğru dosyayı hemen bulmak.

## 1. İki dakikalık anlatım

> Sistem üç süreçten oluşuyor. **web** (Next.js) sayfaları çiziyor, **api** (NestJS) bütün kuralları uyguluyor, **worker** e-posta ve zamanlı işleri yapıyor. Hepsi tek PostgreSQL kullanıyor. Önde Caddy var: HTTPS'i sağlıyor ve `/api` isteklerini API'ye veriyor. Oyunlar ayrı adresten geliyor; çünkü oyun başka bir öğrencinin yazdığı kod ve ana sitenin oturumuna dokunmaması gerekiyor.
>
> En önemli ilke şu: iş kuralı ekranda değil sunucuda, bütünlük kuralı da yalnızca kodda değil veritabanında. Örneğin son kontenjana iki kişi aynı anda onay verirse, `confirmed_count < capacity` koşullu tek bir güncelleme birini geçiriyor, `CHECK` kısıtı da emniyet olarak duruyor.

## 2. Bir isteği baştan sona izle: "Daveti onayla"

| Adım | Dosya |
|---|---|
| Düğme | `apps/web/src/features/apply/` |
| İstek, CSRF başlığı | `apps/web/src/lib/api.ts` |
| Oturum, CSRF, yetki | `apps/api/src/common/access.guard.ts` |
| Rota ve doğrulama | `modules/applications/applications.module.ts` → `respond` |
| Kural, transaction | `modules/applications/selection.service.ts` → `respond` |
| Kısıt | `db/schema/applications.ts` → `quotas_not_exceeded` |
| Test | `test/applications.test.ts` → AT-02 |

## 3. Olası sorular

**Neden JWT değil?** Çıkış, parola değişimi ve pasifleştirmede oturumun anında bitmesi gerekiyor. Sunucudaki oturum kaydı silinince iş biter; JWT süresi dolana kadar geçerli kalırdı.

**Çerezdeki değer çalınırsa veritabanından anlaşılır mı?** Veritabanında yalnızca SHA-256 özeti var; veritabanını gören kişi oturum açamaz.

**Prisma yerine neden Drizzle?** CHECK, kısmi unique ve kilitli sorgu ihtiyacımız çoktu; Drizzle SQL'e daha yakın. Ayrıca ek motor indirmiyor.

**Redis yok, kuyruk nasıl çalışıyor?** `FOR UPDATE SKIP LOCKED`. İki worker aynı satırı alamaz. Kazancı: e-posta kaydı, onu doğuran işlemle aynı transaction'da yazılır; kabul varsa e-posta da kuyruktadır.

**Tema erken sızabilir mi?** Hayır. Açıklama bir zamanlayıcıya bağlı değil; her sorguda `reveal_at` karşılaştırılıyor ve zamanı gelmediyse alan yanıtta hiç yok.

**Onaylı hakediş nasıl korunuyor?** Tutar, süre ve oran onay anında kopyalanıyor. `payouts_locked` tetikleyicisi değişikliği veritabanında reddediyor. Düzeltme ayrı satır.

**Takım dağıtımı rastgele mi?** Tohumlu rastgele. Aynı tohum aynı sonucu verir, ön izlemede gördüğüm dağılımın aynısı onaylanır. Yeterli kişi yoksa hiç üretmez.

**Yetkiyi unutursan ne olur?** Dekoratörsüz uç nokta oturum ister. Ayrıca test bütün rotaları Nest'in kendi listesinden gezip her rolle deniyor.

**Ölçeklenirse neresi değişir?** Bellekteki hız sınırı ve diskteki dosyalar. İkisi de tek sınıfta: `AccessGuard` içindeki `RateLimiter` ve `FilesService`.

## 4. Canlı değişiklik rehberi

Her değişiklikten sonra: `pnpm typecheck && pnpm test`.

### Kod gerektirmeyenler (önce bunu söyle)
Başvuru alanı, zorunluluk, ölçüt ve ağırlık, kontenjan, devam eşiği, QR süresi, takım dağılımı, yaratıcı girdi türü, tarife, jüri aralığı, belge koşulu, ödül kategorisi, tema, e-posta metni: hepsi panelden.

### Yeni bir etkinlik ayarı (ör. "takım başına en çok destek talebi")
1. `packages/shared/src/settings.ts` → ilgili nesneye alan
2. `packages/shared/src/defaults.ts` → varsayılan
3. `apps/web/src/features/settings/settings.tsx` → `num('Etiket', …)`
4. Kuralı uygulayan servis: `event.settings.<grup>.<alan>`
5. **Mevcut etkinliklerde bu alan yoktur.** `pnpm --filter @gj/api exec drizzle-kit generate --custom --name ayar_ekle` ile boş migrasyon aç, `update events set settings = jsonb_set(settings, '{grup,alan}', '3')` yaz. Atlanırsa eski etkinlikte değer `undefined` gelir.

### Yeni eşitlik kuralı (ör. "en yüksek tek jüri puanı")
1. `settings.ts` → `tieBreakers` enum'ına ad
2. `apps/api/src/modules/jury/ranking.ts` → `rules` nesnesine `label` ve `compare`
3. `settings.tsx` → seçenek etiketi
4. `test/jam.test.ts` → "eşit puanda" testine örnek

### Yeni sütun veya tablo
1. `apps/api/src/db/schema/<alan>.ts`
2. `pnpm --filter @gj/api build && pnpm db:generate` → `apps/api/drizzle/` altında SQL
3. `pnpm db:migrate`
4. Yanıta ekle (alanlar tek tek seçilir, kendiliğinden görünmez), sonra ekrana
5. `pnpm --filter @gj/api belge` → belgeler yenilenir

### Yeni uç nokta
1. Modülün `*.module.ts` dosyasında rota: `@Post('…') @Can('izin')`, gövde `@Body(zod(Sema))`
2. Servis metodu; alt kaynağı her zaman `event.id` ile birlikte sorgula, yoksa `found()` 404 döndürür
3. Kritikse `audit.record(tx, …)`
4. `apps/api/belge/aciklamalar.ts` içine bir satır açıklama
5. Yetki testi kendiliğinden kapsar

### Yeni izin veya rolün yetkisi
`packages/shared/src/permissions.ts`; menü `apps/web/src/features/panel/nav.ts`. Belge: `docs/03`.

### Yeni e-posta
`infra/mail.templates.ts` içine şablon; serviste `mail.queue(tx, { template, … })`. Panelde düzenlenebilir olarak kendiliğinden görünür.

### Rapora yeni gösterge
`modules/reports/reports.module.ts` içinde sorgu, `apps/web/src/features/org/reports.tsx` içinde kart veya grafik.

## 5. Bilmen gereken zayıf yerler
[10 · Bilinen sınırlılıklar](../10-bilinen-sinirliliklar.md) belgesini oku. Sorulursa saklama; neden böyle bırakıldığını ve nasıl genişletileceğini söyle.
