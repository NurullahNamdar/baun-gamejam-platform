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

Toplam **191 uç nokta**.

### Sağlık

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/health` | Veritabanı bağlantısıyla birlikte sağlık durumu | herkese açık |  |

### Kimlik ve oturum

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/auth/me` | Oturumdaki kullanıcı, rolleri ve CSRF belirteci | herkese açık |  |
| POST | `/auth/login` | E-posta ve parolayla giriş | herkese açık | 60 / 1 dk |
| POST | `/auth/code` | 6 haneli giriş kodu ister | herkese açık | 60 / 10 dk |
| POST | `/auth/code/verify` | Kodla giriş yapar, gerekirse hesap açar | herkese açık | 120 / 10 dk |
| POST | `/auth/forgot` | Parola yenileme bağlantısı ister; hesabın varlığını belli etmez | herkese açık | 30 / 10 dk |
| POST | `/auth/reset` | Tek kullanımlık bağlantıyla parolayı yeniler | herkese açık | 10 / 10 dk |
| POST | `/auth/activate` | Tek kullanımlık bağlantıyla hesabı etkinleştirir | herkese açık | 10 / 10 dk |
| POST | `/auth/change-password` | Parolayı değiştirir, diğer oturumları kapatır | oturum | 10 / 10 dk |
| POST | `/auth/logout` | Oturumu iptal eder | oturum |  |
| POST | `/auth/logout-all` | Bütün oturumları iptal eder | oturum |  |
| GET | `/auth/demo` | Demo hesap listesi (yalnızca demo modunda) | herkese açık |  |
| POST | `/auth/demo` | Demo hesabıyla giriş (yalnızca demo modunda) | herkese açık | 30 / 1 dk |

### Profil

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/me/profile` | Kendi profili | oturum |  |
| PATCH | `/me/profile` | Kendi profilini günceller | oturum |  |

### Sistem yönetimi

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/admin/users` | Hesapları arar ve listeler | sistem: `user.manage` |  |
| POST | `/admin/users` | Hesap açar, etkinleştirme bağlantısı gönderir | sistem: `user.manage` |  |
| PATCH | `/admin/users/:id` | Hesabı düzenler, etkinleştirir veya pasifleştirir | sistem: `user.manage` |  |
| POST | `/admin/events/:id/members` | Etkinliğe organizatör atar | sistem: `membership.assign` |  |
| GET | `/admin/audit` | Sistem denetim kayıtları | sistem: `audit.global` |  |

### Etkinlik ekibi ve denetim

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/events/:event/members` | Ekip listesi | `membership.manage` |  |
| POST | `/events/:event/members` | Role atar | `membership.manage` |  |
| PATCH | `/events/:event/members/:id` | Vitrinde görünen kısa tanıtımı düzenler | `membership.manage` |  |
| DELETE | `/events/:event/members/:id` | Rolü kaldırır | `membership.manage` |  |
| GET | `/events/:event/audit` | Etkinliğin denetim kayıtları | `audit.read` |  |

### Etkinlik, ayarlar ve tema

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/events` | Bütün etkinlikler | sistem: `event.create` |  |
| POST | `/events` | Etkinlik oluşturur; istenirse eski etkinliğin ayarlarını kopyalar | sistem: `event.create` |  |
| GET | `/events/:event` | Yönetim ayrıntısı | `event.manage` |  |
| PATCH | `/events/:event` | Ad, tarih ve açıklama | `event.manage` |  |
| PUT | `/events/:event/settings` | Eşik ve kurallar (`EventSettings` şeması) | `event.manage` |  |
| PUT | `/events/:event/phases` | Aşama tarihleri | `event.manage` |  |
| PUT | `/events/:event/quotas` | Kategori kontenjanları | `event.manage` |  |
| PUT | `/events/:event/faq` | Sık sorulan sorular | `event.manage` |  |
| POST | `/events/:event/publish` | Yayınlar | `event.publish` |  |
| POST | `/events/:event/archive` | Arşivler; etkinlik salt okunur olur | `event.publish` |  |
| GET | `/events/:event/themes` | Tema sürümleri | `theme.manage` |  |
| PUT | `/events/:event/themes/draft` | Tema taslağını kaydeder | `theme.manage` |  |
| POST | `/events/:event/themes/draft/:slot` | Logo veya kapak yükler | `theme.manage` |  |
| POST | `/events/:event/themes/publish` | Taslağı yeni sürüm olarak yayınlar | `theme.manage` |  |

### Başvuru sahibi

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/public/events/:slug/form` | Etkinliğin dinamik başvuru formu | herkese açık |  |
| POST | `/apply/:slug` | Transkriptle birlikte başvurur | oturum | 20 / 10 dk |
| GET | `/me/applications` | Kendi başvuruları | oturum |  |
| GET | `/me/applications/:id` | Kendi başvurusunun durumu | oturum |  |
| PUT | `/me/applications/:id` | Süre içinde günceller | oturum |  |
| POST | `/me/applications/:id/withdraw` | Geri çeker | oturum |  |
| POST | `/me/applications/:id/respond` | Daveti onaylar veya reddeder; kontenjan atomik düşer | oturum |  |
| GET | `/me/applications/:id/transcript` | Kendi transkripti | oturum |  |

### Değerlendirme, seçim ve davet

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/events/:event/applications` | Sayfalı, süzgeçli ve sıralı aday listesi | `application.list` |  |
| GET | `/events/:event/applications/:id` | Aday ayrıntısı ve kendi puanım | `application.list` |  |
| GET | `/events/:event/applications/:id/transcript` | Transkript; her görüntüleme denetlenir | `transcript.read` |  |
| GET | `/events/:event/applications/:id/github` | GitHub özeti; kesintide önbellekten döner | `application.review` |  |
| PUT | `/events/:event/applications/:id/review` | Kendi puanını kaydeder veya gönderir | `application.review` |  |
| GET | `/events/:event/review-criteria` | Değerlendirme ölçütleri | `application.config` |  |
| PUT | `/events/:event/review-criteria` | Ölçüt ve ağırlıkları değiştirir (toplam 100) | `application.config` |  |
| GET | `/events/:event/form-fields` | Başvuru formu alanları | `application.config` |  |
| PUT | `/events/:event/form-fields` | Form alanlarını değiştirir | `application.config` |  |
| GET | `/events/:event/selection` | Asil ve yedek listeler | `selection.manage` |  |
| POST | `/events/:event/selection/run` | Puan, öncelik ve kontenjana göre liste üretir | `selection.manage` |  |
| PUT | `/events/:event/selection/:id` | Gerekçeli elle seçim | `selection.manage` |  |
| POST | `/events/:event/selection/announce` | Sonuçları duyurur, davetleri gönderir | `invitation.manage` |  |
| POST | `/events/:event/selection/invite-next/:category` | Sıradaki yedeği davet eder | `invitation.manage` |  |
| GET | `/events/:event/selection/export` | Listeyi indirir (xlsx, csv) | `selection.manage` |  |
| GET | `/events/:event/mails` | Gönderilen e-postaların durumu | `invitation.manage` |  |
| POST | `/events/:event/mails/:id/retry` | E-postayı yeniden gönderir | `invitation.manage` |  |

### Eğitim ve yoklama

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/events/:event/trainings` | Eğitim takvimi | `training.view` |  |
| POST | `/events/:event/trainings` | Eğitim planlar | `training.manage` |  |
| GET | `/events/:event/trainings/:id` | Eğitim, materyal ve sorular | `training.view` |  |
| PUT | `/events/:event/trainings/:id` | Eğitimi düzenler | `training.manage` |  |
| POST | `/events/:event/trainings/:id/cancel` | Eğitimi iptal eder | `training.manage` |  |
| POST | `/events/:event/trainings/:id/materials` | Dosya veya bağlantı ekler | `material.manage` |  |
| GET | `/events/:event/materials/:id/download` | Materyali indirir | `material.read` |  |
| DELETE | `/events/:event/materials/:id` | Materyali siler | `material.manage` |  |
| POST | `/events/:event/trainings/:id/questions` | Soru sorar | `training.participate` | 20 / 10 dk |
| POST | `/events/:event/questions/:id/answer` | Soruyu yanıtlar | `training.answer` |  |
| PUT | `/events/:event/trainings/:id/feedback` | Eğitimi değerlendirir | `training.participate` |  |
| POST | `/events/:event/trainings/:id/qr` | QR yoklama penceresi açar | `attendance.open` |  |
| GET | `/events/:event/trainings/:id/qr` | Geçerli QR belirteci (kısa ömürlü, imzalı) | `attendance.open` |  |
| GET | `/events/:event/trainings/:id/attendance` | Yoklama listesi | `attendance.manage` |  |
| PUT | `/events/:event/trainings/:id/attendance` | Elle yoklama; değişiklik geçmişe yazılır | `attendance.manage` |  |
| POST | `/events/:event/attendance/check-in` | QR ile yoklama verir | `attendance.checkin` | 20 / 1 dk |
| GET | `/events/:event/attendance/mine` | Kendi devam durumu | `attendance.self` |  |
| GET | `/events/:event/attendance/report` | Etkinliğin devam raporu | `attendance.report` |  |

### Süre onayı ve hakediş

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/events/:event/payouts/mine` | Kendi hakedişleri | `payout.self` |  |
| POST | `/events/:event/trainings/:id/duration` | Gerçekleşen süreyi bildirir | `duration.submit` |  |
| GET | `/events/:event/payouts` | Bütün süre ve hakedişler | `payout.manage` |  |
| GET | `/events/:event/payouts/export` | Hakediş dökümü (xlsx, csv) | `payout.manage` |  |
| POST | `/events/:event/staff/:id/approve-duration` | Süreyi onaylar, tutarı o anki tarifeyle dondurur | `duration.approve` |  |
| POST | `/events/:event/payouts/:id/status` | Ödeme durumunu ilerletir | `payout.manage` |  |
| POST | `/events/:event/payouts/:id/adjustments` | Onaylı hakedişe gerekçeli düzeltme ekler | `payout.manage` |  |
| GET | `/events/:event/tariffs` | Ücret tarifeleri | `tariff.manage` |  |
| PUT | `/events/:event/tariffs` | Tarife ekler | `tariff.manage` |  |
| DELETE | `/events/:event/tariffs/:id` | Tarifeyi siler | `tariff.manage` |  |

### Yaratıcı girdi ve takımlar

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/events/:event/creative/defs` | Yaratıcı girdi türleri | `creative.manage` |  |
| PUT | `/events/:event/creative/defs` | Girdi türlerini değiştirir | `creative.manage` |  |
| GET | `/events/:event/creative` | Girdiler ve eksikler | `creative.manage` |  |
| GET | `/events/:event/creative/mine` | Kendi girdileri | `creative.self` |  |
| PUT | `/events/:event/creative/mine` | Kendi girdilerini kaydeder | `creative.self` |  |
| GET | `/events/:event/teams` | Takımlar, takımsızlar ve geçmiş | `team.manage` |  |
| POST | `/events/:event/teams/preview` | Kurallara göre dağıtım önerisi üretir | `team.manage` |  |
| POST | `/events/:event/teams/runs/:id/commit` | Öneriyi onaylar | `team.manage` |  |
| POST | `/events/:event/teams/:id/members` | Üyeyi gerekçeyle taşır | `team.manage` |  |
| POST | `/events/:event/teams/unassign/:userId` | Üyeyi takımdan çıkarır | `team.manage` |  |
| DELETE | `/events/:event/participants/:userId` | Katılımcıyı etkinlikten çıkarır; yetkileri hemen düşer | `team.manage` |  |
| PATCH | `/events/:event/team` | Takım adı ve sloganı | `team.workspace` |  |
| POST | `/events/:event/team/logo` | Takım logosu | `team.workspace` |  |

### Jam ve oyun teslimi

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/events/:event/jam` | Teslim durumu | `game.monitor` |  |
| PUT | `/events/:event/jam/theme` | Jam temasını ve açıklanma zamanını belirler | `jam.manage` |  |
| POST | `/events/:event/jam/extensions` | Gerekçeli süre uzatma | `jam.manage` |  |
| POST | `/events/:event/games/:id/publish` | Oyunu yayınlar | `game.publish` |  |
| POST | `/events/:event/games/:id/unpublish` | Oyunu yayından kaldırır | `game.publish` |  |
| GET | `/events/:event/team` | Takım çalışma alanı | `team.workspace` |  |
| POST | `/events/:event/team/tasks` | Görev ekler | `team.workspace` |  |
| PATCH | `/events/:event/team/tasks/:id` | Görevi günceller | `team.workspace` |  |
| DELETE | `/events/:event/team/tasks/:id` | Görevi siler | `team.workspace` |  |
| POST | `/events/:event/team/devlogs` | Geliştirme günlüğü yazar | `team.workspace` |  |
| POST | `/events/:event/team/tickets` | Destek ister | `support.create` |  |
| GET | `/events/:event/tickets` | Destek talepleri | `support.handle` |  |
| POST | `/events/:event/tickets/:id/messages` | Talebe yanıt yazar veya kapatır | `support.handle` veya `support.create` |  |
| PUT | `/events/:event/team/game` | Oyun bilgilerini kaydeder | `game.submit` |  |
| POST | `/events/:event/team/game/images/:slot` | Kapak veya ekran görüntüsü yükler | `game.submit` |  |
| POST | `/events/:event/team/game/builds` | Sürüm yükler; HTML5 paketi denetlenip açılır | `game.submit` | 30 / 60 dk |
| POST | `/events/:event/team/game/builds/:id/finalize` | Jüriye gidecek sürümü kilitler | `game.submit` |  |

### Oyun dosyası

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/builds/:id/download` | Oyun dosyasını indirir; yayınlanmamışsa yalnızca yetkili | herkese açık |  |

### Jüri ve sonuçlar

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/events/:event/jury/criteria` | Jüri ölçütleri | `jury.manage` |  |
| PUT | `/events/:event/jury/criteria` | Ölçüt ve ağırlıkları değiştirir (toplam 100) | `jury.manage` |  |
| GET | `/events/:event/jury/mine` | Değerlendirilecek oyunlar ve kendi puanlarım | `jury.evaluate` |  |
| PUT | `/events/:event/jury/mine/:gameId` | Puan taslağı kaydeder veya gönderir; gönderilen kilitlenir | `jury.evaluate` |  |
| GET | `/events/:event/results` | Jüri ilerlemesi ve sonuç tablosu | `jury.monitor` |  |
| POST | `/events/:event/results/compute` | Sıralama ve ödülleri hesaplar | `results.manage` |  |
| PUT | `/events/:event/award-categories` | Ödül kategorileri | `results.manage` |  |
| PUT | `/events/:event/award-categories/:id/manual` | Ödülü elle verir | `results.manage` |  |
| GET | `/events/:event/team/feedback` | Takımın aldığı yazılı geri bildirim (sonuç yayınından sonra) | `team.workspace` |  |

### Halkın favorisi

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/votes/:slug` | Oylama açık mı, kime oy verdim | oturum |  |
| POST | `/votes/:slug` | Kişi başı bir oy | oturum | 10 / 1 dk |

### Belgeler

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/events/:event/certificate-templates` | Belge metinleri ve koşulları | `certificate.manage` |  |
| PUT | `/events/:event/certificate-templates` | Belge metin ve koşullarını kaydeder | `certificate.manage` |  |
| POST | `/events/:event/certificates/issue` | Koşulu sağlayanlara belge üretir | `certificate.manage` |  |
| GET | `/events/:event/certificates` | Üretilen belgeler | `certificate.manage` |  |
| POST | `/events/:event/certificates/:id/revoke` | Belgeyi gerekçeyle iptal eder (arşivde de açık) | `certificate.manage` |  |
| GET | `/me/certificates` | Kendi belgeleri | oturum |  |
| GET | `/certificates/:id/pdf` | Belge PDF’i; yalnızca sahibi veya organizatör | oturum | 30 / 1 dk |
| GET | `/public/certificates/:code` | Belge doğrulama; adı kısaltılmış gösterir | herkese açık | 60 / 1 dk |

### Duyuru, bildirim ve medya

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/events/:event/announcements` | Duyurular | `announcement.manage` |  |
| POST | `/events/:event/announcements` | Duyuru yazar veya zamanlar | `announcement.manage` |  |
| DELETE | `/events/:event/announcements/:id` | Bekleyen duyuruyu iptal eder | `announcement.manage` |  |
| GET | `/events/:event/mail-templates` | E-posta şablonları | `announcement.manage` |  |
| PUT | `/events/:event/mail-templates/:key` | Şablonu etkinliğe özel değiştirir | `announcement.manage` |  |
| DELETE | `/events/:event/mail-templates/:key` | Şablonu varsayılana döndürür | `announcement.manage` |  |
| GET | `/me/notifications` | Bildirimlerim | oturum |  |
| POST | `/me/notifications/read` | Bildirimleri okundu yapar | oturum |  |
| GET | `/events/:event/media` | Medya akışı | `media.view` |  |
| POST | `/events/:event/media` | Görsel veya video bağlantısı paylaşır | `media.post` | 30 / 10 dk |
| POST | `/events/:event/media/:id/like` | Beğenir veya geri alır | `media.post` |  |
| POST | `/events/:event/media/:id/comments` | Yorum yazar | `media.post` | 30 / 10 dk |
| POST | `/events/:event/media/:id/report` | İçeriği bildirir | `media.view` |  |
| GET | `/events/:event/media-reports` | Bildirilen içerikler | `media.moderate` |  |
| PUT | `/events/:event/media/:id/moderation` | Medyayı gizler veya gösterir | `media.moderate` |  |
| PUT | `/events/:event/media/:id/comments/:commentId/moderation` | Yorumu gizler veya gösterir | `media.moderate` |  |
| POST | `/events/:event/albums` | Albüm açar | `media.moderate` |  |
| GET | `/public/events/:slug/media` | Herkese açık galeri | herkese açık |  |
| GET | `/media/:id/file` | Medya dosyası; görünürlüğe göre yetki ister | herkese açık |  |
| GET | `/files/:id` | Yalnızca genel alandaki dosya (logo, kapak) | herkese açık |  |

### Bütçe, sponsor ve lojistik

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/events/:event/budget` | Gelir, gider ve hakediş maliyeti | `org.manage` |  |
| POST | `/events/:event/budget` | Bütçe kalemi ekler | `org.manage` |  |
| DELETE | `/events/:event/budget/:id` | Kalemi siler | `org.manage` |  |
| GET | `/events/:event/sponsors` | Sponsorlar | `org.manage` |  |
| POST | `/events/:event/sponsors` | Sponsor ekler | `org.manage` |  |
| PUT | `/events/:event/sponsors/:id` | Sponsoru düzenler | `org.manage` |  |
| POST | `/events/:event/sponsors/:id/logo` | Sponsor logosu | `org.manage` |  |
| DELETE | `/events/:event/sponsors/:id` | Sponsoru siler | `org.manage` |  |
| GET | `/events/:event/logistics` | Ekipman, ikram ve tahsisler | `org.manage` |  |
| POST | `/events/:event/equipment` | Ekipman ekler | `org.manage` |  |
| POST | `/events/:event/equipment-assignments` | Ekipman tahsis eder; çakışma reddedilir | `org.manage` |  |
| DELETE | `/events/:event/equipment-assignments/:id` | Tahsisi kaldırır | `org.manage` |  |
| PUT | `/events/:event/meals` | İkram planı kaydeder | `org.manage` |  |
| DELETE | `/events/:event/meals/:id` | İkram kaydını siler | `org.manage` |  |
| GET | `/events/:event/org-tasks` | Organizasyon görevleri | `org.manage` |  |
| POST | `/events/:event/org-tasks` | Görev ekler | `org.manage` |  |
| PATCH | `/events/:event/org-tasks/:id` | Görevi günceller | `org.manage` |  |
| DELETE | `/events/:event/org-tasks/:id` | Görevi siler | `org.manage` |  |

### Raporlar

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/events/:event/reports/applications` | Başvuru istatistikleri | `report.view` |  |
| GET | `/events/:event/reports/operations` | Devam, takım, bütçe ve jüri özeti | `report.view` |  |
| GET | `/events/:event/reports/compare` | Yetkili olunan etkinliklerin yıllara göre karşılaştırması | `report.view` |  |
| GET | `/events/:event/reports/export/:name` | Raporu indirir (xlsx, csv, pdf) | `report.view` |  |

### Herkese açık sayfalar

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/public/home` | Ana sayfa | herkese açık |  |
| GET | `/public/archive` | Arşiv | herkese açık |  |
| GET | `/public/events/:slug` | Etkinlik vitrini | herkese açık |  |
| GET | `/public/games/:slug` | Oyun sayfası | herkese açık |  |
| GET | `/events/:event/preview` | Tema taslağı ön izlemesi | `theme.manage` |  |

### Demo kurulumu

| Yöntem | Yol | İşlev | Erişim | Özel sınır |
|---|---|---|---|---|
| GET | `/demo/mails` | Demo posta kutusu (yalnızca demo modunda) | herkese açık | 60 / 1 dk |
| POST | `/admin/demo/reset` | Demo verisini baştan kurar (yalnızca demo modunda) | sistem: `user.manage` | 3 / 60 dk |

<!-- otomatik:bitir -->
