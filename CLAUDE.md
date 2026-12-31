# BAÜN Oyun Geliştirme Kampı ve Game Jam Platformu

İleri İnternet Programlama dönem projesi (Balıkesir Üniversitesi, Bilgisayar Mühendisliği). Geliştirici: Nurullah Namdar. Çalışmayan, sahte veya yalnızca arayüzü olan özellik puan almaz; güvenlik açığı olan modül tam puan alamaz.

## Önce oku
- `docs/01-mimari.md` yapı ve çapraz konular · `docs/03-yetki-matrisi.md` izinler · `docs/05-tasarim-sistemi.md` arayüz
- `docs/savunma/README.md` hangi değişiklik hangi dosyada
- Kod ile belge çelişirse söyle; bilinçli sapmada `docs/kararlar/` altına ADR yaz.

## Değişmez kurallar
1. **Sahte işlev yok.** Bitmeyen parçayı açıkça söyle.
2. **Yetki sunucuda.** Rol, etkinlik, kaynak sahipliği. Arayüzde gizlemek yetki değildir.
3. **İş parametresi kodda sabit olmaz.** Tablo veya `events.settings`. `packages/shared/src/defaults.ts` yalnızca yeni etkinlik içindir.
4. **Gizli bilgi repoya girmez.** `.env` dosyalarını okuma, yazdırma, commit etme. Yeni değişken: `.env.example` ve `apps/api/src/config.ts`.
5. **Yalnızca sentetik veri.** Günlükte kişisel veri, belirteç, parola olmaz.
6. **Zamanı sunucu belirler**, istemci saatine güvenilmez.
7. **Bütünlük veritabanında da korunur** (unique, CHECK, tetikleyici).
8. **Testsiz özellik bitmiş sayılmaz.** Testi geçirmek için testi zayıflatma.

## Komutlar
| | |
|---|---|
| `docker compose -f infra/compose.yml up -d` | PostgreSQL (5432), Mailpit (8025) |
| `pnpm dev` | web 3000, api 3001, worker |
| `pnpm typecheck` · `pnpm test` | bitti demeden önce ikisi de |
| `pnpm test:e2e akislar erisilebilirlik` | çalışan uygulamaya karşı; demo verisini sıfırlar |
| `pnpm db:generate` · `db:migrate` · `db:seed` | önce `pnpm --filter @gj/api build` |
| `pnpm --filter @gj/api belge` | `docs/02` ve `docs/06` tablolarını yeniler |

## Yapı
`apps/web` Next.js · `apps/api` NestJS (`main.ts` HTTP, `worker.ts` zamanlı işler) · `packages/shared` ortak kurallar · `infra` yayın · `e2e` tarayıcı testleri

## Yazım
- Tanımlayıcı ve dosya adı İngilizce, kullanıcıya görünen metin Türkçe. Yorum yalnızca "neden"i açıklar.
- Commit: Conventional Commits, açıklama Türkçe. Özellik dalda yapılır, `main`'e PR ile birleşir.
- Geliştirme makinesi Windows; betikler platformdan bağımsız, satır sonu LF.
