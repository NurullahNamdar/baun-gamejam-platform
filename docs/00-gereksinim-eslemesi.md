# 00 · Gereksinim eşlemesi

Ödevdeki 27 maddenin uygulamadaki yeri. Ekran yollarında `<e>` etkinliğin kısa adıdır (ör. `baun-game-jam-2027`). Eksik veya dar tutulan yerler: [10](10-bilinen-sinirliliklar.md).

## A · Fonksiyonel

| Madde | Nerede denenir | Kodu | Testi |
|---|---|---|---|
| 01 Kullanıcı ve yetki | `/panel/yonetim`, `/panel/<e>/ekip`, `/panel/profil` | `modules/users`, `auth` | auth-events, access-matrix |
| 02 Etkinlik ve tema | `/panel/<e>/ayarlar`, `/panel/<e>/tema` | `modules/events` | AT-20, E2E 9–10 |
| 03 Başvuru formu | `/etkinlik/<e>/basvuru`, `/panel/<e>/kriterler` | `modules/applications` | AT-01, E2E 2 |
| 04 Değerlendirme ve seçim | `/panel/<e>/basvurular`, `/panel/<e>/secim` | `review.service`, `selection.service`, `scoring` | AT-03, AT-21, E2E 3 |
| 05 Kabul ve onay | `/panel/<e>/secim`, `/panel/basvurularim/…` | `selection.service`, `mail.service` | AT-02, 04, 05 |
| 06 Eğitim kampı | `/panel/<e>/egitimler` | `modules/trainings` | trainings |
| 07 Ücret ve hakediş | `/panel/<e>/hakedisler`, `/panel/<e>/hakedisim` | `payouts.service` | AT-16, 17, 18, E2E 7 |
| 08 Yoklama | eğitim sayfasında "QR yoklama", `/panel/<e>/devamim`, `/panel/<e>/devam` | `trainings.service` | AT-08, 09, E2E 5 |
| 09 Yaratıcı girdiler | `/panel/<e>/yaratici` | `modules/teams` | jam |
| 10 Takım oluşturma | `/panel/<e>/takimlar` | `team-generator` | AT-10, 12, E2E 4 |
| 11 Game Jam | `/panel/<e>/takimim`, `/panel/<e>/oyunlar`, `/panel/<e>/destek` | `modules/jam` | AT-11, 13 |
| 12 Oyun teslim ve yayın | `/panel/<e>/takimim`, `/oyun/<oyun>` | `jam.service`, `game-hosting` | AT-13, 23, E2E 1, 6 |
| 13 Jüri ve halk oyu | `/panel/<e>/juri`, `/panel/<e>/sonuclar`, oyun sayfası | `modules/jury`, `ranking` | AT-14, 15, 24, E2E 6 |
| 14 Duyuru ve bildirim | `/panel/<e>/duyurular`, üst menüdeki zil | `modules/community`, `maintenance` | trainings, org-public |
| 15 Medya | `/panel/<e>/medya`, `/etkinlik/<e>/galeri`, `/etkinlik/<e>/duvar` | `modules/community` | trainings |
| 16 Belgeler | `/panel/<e>/belgeler`, `/panel/belgelerim`, `/dogrula` | `modules/certificates` | AT-22, E2E 8 |
| 17 Sponsor, kaynak, bütçe | `/panel/<e>/butce`, `/panel/<e>/organizasyon` | `modules/org` | org-public |
| 18 Arşiv | `/arsiv`, `/etkinlik/baun-game-jam-2025` | `modules/showcase` | org-public |
| 19 Panel ve istatistik | `/panel/<e>/raporlar` | `modules/reports` | org-public |
| 20 Yapılandırma | `/panel/<e>/ayarlar`, `/kriterler`, `/tema`, `/belgeler` | `packages/shared/src/settings.ts` ve ilgili tablolar | shared, auth-events |

## B–F · Teknik, güvenlik, kalite, teslim

| Madde | Belge |
|---|---|
| 21 Mimari ve veritabanı | [01](01-mimari.md), [02](02-veri-modeli.md), [kararlar](kararlar/) |
| 22 Kimlik ve yetki | [03](03-yetki-matrisi.md), [04](04-tehdit-analizi.md) |
| 23 Web ve API güvenliği | [04](04-tehdit-analizi.md), [07](07-guvenlik-raporu.md) |
| 24 Dosya ve kişisel veri | [01](01-mimari.md) §6.4, [07](07-guvenlik-raporu.md) §4 |
| 25 Arayüz, performans, test | [05](05-tasarim-sistemi.md), [08](08-test-raporu.md), [ölçümler](olcumler/) |
| 26 Kritik kabul testleri | [08](08-test-raporu.md) §2 (24 / 24) |
| 27 Git, belge, yayın | [09](09-kurulum-ve-yayin.md), [CHANGELOG](../CHANGELOG.md), CI |
