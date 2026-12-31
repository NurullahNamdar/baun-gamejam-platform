# 03 · Yetki matrisi

> Bu matris `packages/shared/src/auth/permissions.ts` dosyasının belgesidir. İkisi birlikte güncellenir ve matrisin her satırı için en az bir yetki testi bulunur.

## 1. Roller ve kapsamları

| Rol | Kapsam | Nasıl kazanılır |
|---|---|---|
| Sistem yöneticisi | Global | `user.is_system_admin` (seed veya başka bir yönetici) |
| Organizatör | Etkinlik | Sistem yöneticisi ya da o etkinliğin başka bir organizatörü atar. Bir etkinliğin birden fazla organizatörü olabilir |
| Eğitmen | Etkinlik (+ atandığı eğitimler) | Organizatör atar |
| Yardımcı eğitmen | Etkinlik (+ atandığı eğitimler) | Organizatör atar |
| Jüri | Etkinlik | Organizatör atar |
| Katılımcı | Etkinlik (+ aktif takımı) | Kabul daveti onaylanınca otomatik |
| Başvuru sahibi | Etkinlik (kendi başvurusu) | O etkinlikte başvuru kaydı olan kullanıcı |
| Ziyaretçi | Herkese açık içerik | Oturum gerekmez |

- **Birden fazla rol:** Bir kişinin bir etkinlikteki yetkileri, o etkinlikteki tüm rollerinin birleşimidir.
- **Sistem yöneticisi etkinlik içi verileri görmez.** Hesapları ve etkinlikleri yönetir, organizatör atar. Bir etkinliğin başvurularını, transkriptlerini veya ücretlerini görmek için o etkinlikte organizatör rolüne sahip olması gerekir. Bu "en az yetki" ilkesidir ve rol ataması denetim kaydına yazılır.
- **Pasif hesap** (`is_active = false`) hiçbir oturum açamaz. Pasifleştirme mevcut oturumları da iptal eder.

## 2. İşaretler

| İşaret | Anlamı |
|---|---|
| ✓ | İzinli (etkinlik kapsamında) |
| K | Yalnızca kendi kaydı |
| E | Yalnızca atandığı eğitim(ler) |
| T | Yalnızca kendi aktif takımı |
| Y | Yalnızca yayınlanmış veya herkese açık içerik; zamana bağlıysa zamanı gelince |
| — | İzin yok |

Sütunlar: **SY** sistem yöneticisi · **ORG** organizatör · **EĞT** eğitmen · **YRD** yardımcı eğitmen · **JÜR** jüri · **KAT** katılımcı · **BAŞ** başvuru sahibi · **ZİY** ziyaretçi

## 3. Matris

### Hesap ve etkinlik yönetimi
| İşlem | İzin anahtarı | SY | ORG | EĞT | YRD | JÜR | KAT | BAŞ | ZİY |
|---|---|---|---|---|---|---|---|---|---|
| Kullanıcı oluştur, etkinleştir, pasifleştir | `user.manage` | ✓ | — | — | — | — | — | — | — |
| Kendi profilini ve parolasını düzenle | `profile.self` | K | K | K | K | K | K | K | — |
| Etkinlik oluştur, kopyala | `event.create` | ✓ | — | — | — | — | — | — | — |
| Etkinlik bilgileri, aşamalar, ayarlar | `event.manage` | — | ✓ | — | — | — | — | — | — |
| Yayınla, arşivle | `event.publish` | — | ✓ | — | — | — | — | — | — |
| Etkinliğe rol ata (organizatör dahil) | `membership.manage` | ✓ | ✓ | — | — | — | — | — | — |
| Tema düzenle, ön izle, yayınla | `theme.manage` | — | ✓ | — | — | — | — | — | — |
| Etkinlik vitrini ve arşiv sayfası | `event.view.public` | Y | Y | Y | Y | Y | Y | Y | Y |

### Başvuru, seçim, kabul
| İşlem | İzin anahtarı | SY | ORG | EĞT | YRD | JÜR | KAT | BAŞ | ZİY |
|---|---|---|---|---|---|---|---|---|---|
| Başvuru yap | `application.create` | — | — | — | — | — | — | — | ✓¹ |
| Kendi başvurusunu gör, süresi içinde güncelle, geri çek | `application.self` | — | — | — | — | — | — | K | — |
| Kendi transkriptini indir | `transcript.self` | — | — | — | — | — | — | K | — |
| Başvuruları listele ve filtrele | `application.list` | — | ✓ | — | — | — | — | — | — |
| Transkript incele | `transcript.read` | — | ✓² | — | — | — | — | — | — |
| Form alanları ve değerlendirme kriterleri | `application.config` | — | ✓ | — | — | — | — | — | — |
| Aday puanla, özel not yaz | `application.review` | — | K³ | — | — | — | — | — | — |
| Diğer organizatörlerin gönderilmiş puanlarını gör | `application.review.read` | — | ✓ | — | — | — | — | — | — |
| Asil/yedek listeyi oluştur, gerekçeli manuel seçim | `selection.manage` | — | ✓ | — | — | — | — | — | — |
| Listeyi dışa aktar | `selection.export` | — | ✓ | — | — | — | — | — | — |
| Davet gönder, e-posta durumunu gör, tekrar gönder | `invitation.manage` | — | ✓ | — | — | — | — | — | — |
| Daveti onayla veya reddet | `invitation.respond` | — | — | — | — | — | — | K | — |

¹ Doğrulanmış BAÜN öğrenci e-postası ve açık başvuru aşaması gerekir. Hesabı olmayan kişi başvuru sırasında hesap açar.
² Her görüntüleme denetim kaydına yazılır; dosya 60 saniyelik imzalı URL ile açılır.
³ Her organizatör yalnızca kendi puanını yazar ve düzenler (`UNIQUE (application_id, reviewer_id)`).

### Eğitim, yoklama, hakediş
| İşlem | İzin anahtarı | SY | ORG | EĞT | YRD | JÜR | KAT | BAŞ | ZİY |
|---|---|---|---|---|---|---|---|---|---|
| Eğitim programını gör | `training.view` | — | ✓ | ✓ | ✓ | ✓ | ✓ | — | Y |
| Eğitim planla, eğitmen ata | `training.manage` | — | ✓ | — | — | — | — | — | — |
| Materyal yükle, düzenle | `material.manage` | — | ✓ | E | E | — | — | — | — |
| Materyale eriş | `material.read` | — | ✓ | ✓ | ✓ | — | ✓ | — | — |
| Soru sor, değerlendirme yap | `training.participate` | — | — | — | — | — | ✓ | — | — |
| Soruları cevapla | `training.answer` | — | ✓ | E | E | — | — | — | — |
| QR yoklama penceresi aç | `attendance.open` | — | ✓ | E | E | — | — | — | — |
| QR ile yoklama ver | `attendance.checkin` | — | — | — | — | — | K | — | — |
| Manuel yoklama, mazeret, düzeltme | `attendance.manage` | — | ✓ | E⁴ | E⁴ | — | — | — | — |
| Kendi devam durumunu gör | `attendance.self` | — | — | — | — | — | K | — | — |
| Tüm devam raporu | `attendance.report` | — | ✓ | — | — | — | — | — | — |
| Gerçekleşen süreyi bildir | `duration.submit` | — | — | E | E | — | — | — | — |
| Gerçekleşen süreyi onayla | `duration.approve` | — | ✓ | — | — | — | — | — | — |
| Ücret tarifelerini yönet | `tariff.manage` | — | ✓ | — | — | — | — | — | — |
| Kendi hakedişini gör | `payout.self` | — | K | K | K | — | — | — | — |
| Tüm hakedişler, ödeme onayı, düzeltme, rapor | `payout.manage` | — | ✓ | — | — | — | — | — | — |

⁴ Eğitmen yalnızca kendi oturumunun yoklamasını düzenler; her değişiklik `attendance_change` kaydı oluşturur.

### Yaratıcı girdi, takım, Jam, teslim
| İşlem | İzin anahtarı | SY | ORG | EĞT | YRD | JÜR | KAT | BAŞ | ZİY |
|---|---|---|---|---|---|---|---|---|---|
| Yaratıcı girdi gir ve son tarihe kadar düzenle | `creative.self` | — | — | — | — | — | K | — | — |
| Takım arkadaşlarının girdilerini gör (takım kurulduktan sonra) | `creative.team` | — | — | — | — | — | T | — | — |
| Tüm girdileri ve eksikleri gör | `creative.manage` | — | ✓ | — | — | — | — | — | — |
| Takım üret, önizle, onayla, manuel değiştir | `team.manage` | — | ✓ | — | — | — | — | — | — |
| Takım profilini düzenle (ad, logo) | `team.profile` | — | ✓ | — | — | — | T | — | — |
| Takım çalışma alanı (görev, devlog) | `team.workspace` | — | ✓ | — | — | — | T | — | — |
| Destek talebi aç | `support.create` | — | — | — | — | — | T | — | — |
| Destek taleplerini yanıtla | `support.handle` | — | ✓ | ✓ | ✓ | — | — | — | — |
| Jam temasını gör | `jam.theme.read` | — | ✓ | Y | Y | Y | Y | — | Y |
| Jam teması ve süre uzatma | `jam.manage` | — | ✓ | — | — | — | — | — | — |
| Oyun kaydı ve sürüm yükle (son tarihe kadar) | `game.submit` | — | — | — | — | — | T | — | — |
| Jüriye gidecek sürümü kesinleştir | `game.finalize` | — | — | — | — | — | T | — | — |
| Geliştirme ve teslim durumunu izle | `game.monitor` | — | ✓ | — | — | — | — | — | — |
| Oyunu yayınla (onay) | `game.publish` | — | ✓ | — | — | — | — | — | — |
| Yayınlanan oyunu gör ve oyna | `game.view` | — | ✓ | Y | Y | Y | Y | Y | Y |

### Jüri, oylama, sonuçlar
| İşlem | İzin anahtarı | SY | ORG | EĞT | YRD | JÜR | KAT | BAŞ | ZİY |
|---|---|---|---|---|---|---|---|---|---|
| Jüri ata, kriter ve ağırlık belirle | `jury.manage` | — | ✓ | — | — | — | — | — | — |
| Değerlendirme yap (taslak, gönder) | `jury.evaluate` | — | — | — | — | K⁵ | — | — | — |
| Eksik değerlendirme takibi, tüm puanlar | `jury.monitor` | — | ✓ | — | — | — | — | — | — |
| Sonuçları hesapla ve yayın zamanını belirle | `results.manage` | — | ✓ | — | — | — | — | — | — |
| Sonuçları gör | `results.view` | — | ✓ | Y | Y | Y | Y | Y | Y |
| Halkın favorisi için oy ver | `vote.cast` | — | — | — | — | — | ✓⁶ | ✓⁶ | ✓⁶ |
| Kendi oyununa yazılı geri bildirimi gör | `feedback.team` | — | ✓ | — | — | — | T⁷ | — | — |

⁵ Jüri yalnızca kendi değerlendirmesini görür ve düzenler; `SUBMITTED` olduktan sonra kendisi de değiştiremez. Başka bir jürinin puanına erişimi yoktur (AT-14).
⁶ Oturum açmış ve e-postasını doğrulamış kullanıcı. Kişi başına bir oy, IP hız sınırı uygulanır. Kendi takımının oyununa oy veremez.
⁷ Sonuçlar yayınlandıktan sonra.

### Duyuru, medya, belge, bütçe, rapor
| İşlem | İzin anahtarı | SY | ORG | EĞT | YRD | JÜR | KAT | BAŞ | ZİY |
|---|---|---|---|---|---|---|---|---|---|
| Duyuru oluştur, zamanla; e-posta şablonları | `announcement.manage` | ✓⁸ | ✓ | — | — | — | — | — | — |
| Kendi bildirimlerini gör ve okundu yap | `notification.self` | K | K | K | K | K | K | K | — |
| Medya paylaş, beğen, yorum yap, etiketle | `media.post` | — | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| Medyayı gör | `media.view` | — | ✓ | ✓ | ✓ | ✓ | ✓ | Y | Y |
| Uygunsuz içerik bildir | `media.report` | — | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| Moderasyon, albümler, canlı duvar | `media.moderate` | — | ✓ | — | — | — | — | — | — |
| Sertifika şablonu ve kuralları, üretim, iptal | `certificate.manage` | — | ✓ | — | — | — | — | — | — |
| Kendi sertifikalarını gör ve indir | `certificate.self` | — | K | K | K | K | K | — | — |
| Sertifika doğrula | `certificate.verify` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Sponsor, bütçe, envanter, ikram, organizatör görevleri | `org.manage` | — | ✓ | — | — | — | — | — | — |
| Raporlar ve dışa aktarma | `report.view` | — | ✓ | — | — | — | — | — | — |
| Yıllar arası karşılaştırma raporu | `report.global` | ✓ | ✓⁹ | — | — | — | — | — | — |
| Denetim kayıtları | `audit.read` | ✓ | ✓¹⁰ | — | — | — | — | — | — |

⁸ Yalnızca genel (etkinliksiz) duyurular.
⁹ Yalnızca organizatör olduğu etkinliklerin toplu (kişisel veri içermeyen) verileri.
¹⁰ Yalnızca organizatör olduğu etkinliklere ait kayıtlar.

## 4. Kaynak sahipliği kuralları

| Kaynak | Kural | AT |
|---|---|---|
| Transkript | Başvuru sahibi **veya** o etkinliğin organizatörü. Başka etkinliğin organizatörü göremez | 06 |
| Başvuru | Sahibi kendi başvurusunu görür; `event_id` uyuşmazsa 404 döner (varlık bilgisi sızmaz) | 06, 07 |
| Organizatör özel notu | Yalnızca o etkinliğin organizatörleri; başvuru sahibine giden DTO'da alan yoktur | — |
| Hakediş | `payout.session_staff.user_id = me` **veya** organizatör | 18 |
| Jüri değerlendirmesi | `jury_id = me`; gönderildikten sonra salt okunur | 14 |
| Takım çalışma alanı, yaratıcı girdi | Aktif üyelik (`left_at IS NULL`) her istekte kontrol edilir | 12 |
| Oyun sürümü | Aktif takım üyesi ve son tarih açık; kesinleşmiş sürüm değiştirilemez | 13 |
| Jam teması | `now() >= reveal_at` veya organizatör | 11 |
| Sertifika PDF'i | Sahibi veya organizatör; doğrulama sayfası ise sınırlı alanları herkese gösterir | 22 |
| Medya (`EVENT` görünürlük) | O etkinlikte herhangi bir rolü olanlar | — |

Kurallar:
- Yetkisi olmayan kullanıcıya, kaynağın var olup olmadığı bilgisi verilmez: başka etkinliğin kaynağı için **404** döner. Kaynak görünür ama işlem yasaksa **403** döner.
- Toplu uç noktalar (liste, dışa aktarma) sorguyu her zaman `event_id` ile kapsamlar. Kullanıcıdan gelen `eventId` ile kaynağın gerçek `event_id`'si servis katmanında karşılaştırılır.

## 5. Uygulama deseni

```ts
// packages/shared/src/auth/permissions.ts
export const EventRole = { ORGANIZER: 'ORGANIZER', INSTRUCTOR: 'INSTRUCTOR', ASSISTANT: 'ASSISTANT', JURY: 'JURY', PARTICIPANT: 'PARTICIPANT' } as const;

export const ROLE_PERMISSIONS: Record<keyof typeof EventRole, readonly Permission[]> = {
  ORGANIZER: ['event.manage', 'application.list', 'transcript.read', /* … */],
  INSTRUCTOR: ['training.view', 'material.manage', 'attendance.open', 'duration.submit', 'payout.self', /* … */],
  // …
};
```

```ts
// apps/api/src/modules/applications/applications.controller.ts
@Get('events/:eventId/applications/:id/transcript')
@RequireEventPermission('transcript.read', 'transcript.self')   // 1) rol + etkinlik kapsamı
async transcript(@Param() p: ParamsDto, @CurrentUser() me: AuthUser) {
  return this.service.getTranscriptUrl(p.eventId, p.id, me);     // 2) servis içinde TranscriptPolicy
}
```

```ts
// apps/api/src/modules/applications/transcript.policy.ts
canRead(me: AuthUser, app: { eventId: string; applicantId: string }) {
  if (app.applicantId === me.id) return true;
  return me.hasEventPermission(app.eventId, 'transcript.read');
}
```

- `EventPermissionGuard`, kullanıcının etkinlik rollerini istek başına bir kez yükler (kısa süreli Redis önbelleği; rol değişince önbellek silinir).
- Web tarafı aynı izin sabitleriyle menüleri ve butonları gizler. Bu yalnızca kullanılabilirlik içindir; **asıl karar her zaman API'de verilir.**

## 6. Yetki testleri
- `apps/api/test/authz/` altında matris tablosundan **tablo güdümlü** test üretilir: her izin anahtarı için izinli bir rol 2xx, izinsiz bir rol 403/404 almalıdır.
- Ayrıca IDOR senaryoları test edilir: başka etkinliğin kimliğiyle istek atmak, başka kullanıcının kaynağına erişmek, ayrılmış takım üyesi olarak istek atmak.
