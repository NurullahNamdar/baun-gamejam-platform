# 03 · Yetki matrisi

> Kod karşılığı `packages/shared/src/permissions.ts`. `apps/api/test/access-matrix.test.ts` bütün uç noktaları Nest'in rota listesinden okuyup her rolle dener; yeni eklenen uç nokta kendiliğinden kapsama girer.

## 1. Roller

| Rol | Kapsam | Nasıl kazanılır |
|---|---|---|
| Sistem yöneticisi (SY) | Bütün sistem | Kurulum komutu veya başka bir yönetici |
| Organizatör (ORG) | Etkinlik | Sistem yöneticisi ya da etkinliğin başka bir organizatörü atar; birden fazla olabilir |
| Eğitmen (EĞT), yardımcı eğitmen (YRD) | Etkinlik ve atandığı eğitimler | Organizatör atar |
| Jüri (JÜR) | Etkinlik | Organizatör atar |
| Katılımcı (KAT) | Etkinlik ve aktif takımı | Davetini onaylayınca kendiliğinden |
| Başvuru sahibi (BAŞ) | Kendi başvurusu | Başvuru yapınca |
| Ziyaretçi (ZİY) | Herkese açık içerik | Oturum gerekmez |

- Bir kişinin bir etkinlikteki yetkisi, oradaki bütün rollerinin birleşimidir. Aynı kişi bir etkinlikte jüri, diğerinde katılımcı olabilir.
- **Sistem yöneticisi etkinliğin içini görmez.** Hesap açar, etkinlik oluşturur, organizatör atar; başvuru, transkript veya ücret görmek için o etkinlikte organizatör olması gerekir ve bu atama denetim kaydına düşer.
- Rol kaldırılınca veya hesap pasifleşince yetki bir sonraki istekte biter; roller her istekte veritabanından okunur.

## 2. Matris

✓ izinli · **K** yalnızca kendi kaydı · **E** yalnızca atandığı eğitim · **T** yalnızca aktif takımı · **Y** yalnızca yayınlanmış ve zamanı gelmiş içerik · — izin yok

| İşlem | İzin | SY | ORG | EĞT | YRD | JÜR | KAT | BAŞ | ZİY |
|---|---|---|---|---|---|---|---|---|---|
| **Hesap ve etkinlik** | | | | | | | | | |
| Hesap aç, etkinleştir, pasifleştir | `user.manage` | ✓ | — | — | — | — | — | — | — |
| Kendi profili, parolası, oturumları | oturum | K | K | K | K | K | K | K | — |
| Etkinlik oluştur, kopyala | `event.create` | ✓ | — | — | — | — | — | — | — |
| İlk organizatörü ata | `membership.assign` | ✓ | — | — | — | — | — | — | — |
| Etkinlik bilgisi, aşama, kontenjan, ayar | `event.manage` | — | ✓ | — | — | — | — | — | — |
| Yayınla, arşivle | `event.publish` | — | ✓ | — | — | — | — | — | — |
| Ekip ve roller | `membership.manage` | — | ✓ | — | — | — | — | — | — |
| Tema düzenle, ön izle, yayınla | `theme.manage` | — | ✓ | — | — | — | — | — | — |
| Denetim kayıtları | `audit.global` / `audit.read` | ✓ | ✓ | — | — | — | — | — | — |
| **Başvuru ve seçim** | | | | | | | | | |
| Başvur, güncelle, geri çek, daveti yanıtla | oturum | — | — | — | — | — | — | K¹ | — |
| Başvuruları gör ve süz | `application.list` | — | ✓ | — | — | — | — | — | — |
| Transkript aç | `transcript.read` | — | ✓² | — | — | — | — | K | — |
| Puanla, özel not yaz | `application.review` | — | K³ | — | — | — | — | — | — |
| Form alanı ve ölçüt | `application.config` | — | ✓ | — | — | — | — | — | — |
| Liste üret, elle seç, dışa aktar | `selection.manage` | — | ✓ | — | — | — | — | — | — |
| Sonuç duyur, davet, e-posta durumu | `invitation.manage` | — | ✓ | — | — | — | — | — | — |
| **Eğitim, yoklama, hakediş** | | | | | | | | | |
| Programı gör | `training.view` | — | ✓ | ✓ | ✓ | ✓ | ✓ | — | Y |
| Eğitim planla | `training.manage` | — | ✓ | — | — | — | — | — | — |
| Materyal ekle, soru yanıtla | `material.manage`, `training.answer` | — | ✓ | E | E | — | — | — | — |
| Materyal indir | `material.read` | — | ✓ | ✓ | ✓ | — | ✓ | — | — |
| Soru sor, eğitimi değerlendir | `training.participate` | — | — | — | — | — | ✓ | — | — |
| QR aç, elle yoklama | `attendance.open`, `attendance.manage` | — | ✓ | E | E | — | — | — | — |
| QR okut, kendi devamı | `attendance.checkin`, `attendance.self` | — | — | — | — | — | K | — | — |
| Devam raporu | `attendance.report` | — | ✓ | — | — | — | — | — | — |
| Gerçekleşen süreyi bildir | `duration.submit` | — | — | E | E | — | — | — | — |
| Süreyi onayla, tarife | `duration.approve`, `tariff.manage` | — | ✓ | — | — | — | — | — | — |
| Kendi hakedişi | `payout.self` | — | K | K | K | — | — | — | — |
| Bütün hakedişler, ödeme, düzeltme | `payout.manage` | — | ✓ | — | — | — | — | — | — |
| **Takım, Jam, oyun** | | | | | | | | | |
| Kendi yaratıcı girdisi | `creative.self` | — | — | — | — | — | K | — | — |
| Takımın girdileri | `team.workspace` | — | — | — | — | — | T⁴ | — | — |
| Bütün girdiler ve türleri | `creative.manage` | — | ✓ | — | — | — | — | — | — |
| Takım üret, onayla, değiştir | `team.manage` | — | ✓ | — | — | — | — | — | — |
| Çalışma alanı, görev, günlük, profil | `team.workspace` | — | — | — | — | — | T | — | — |
| Destek iste | `support.create` | — | — | — | — | — | T | — | — |
| Destek yanıtla | `support.handle` | — | ✓ | ✓ | ✓ | — | — | — | — |
| Jam teması, süre uzatma | `jam.manage` | — | ✓ | — | — | — | — | — | — |
| Açıklanan temayı gör | — | — | ✓⁵ | Y | Y | Y | Y | Y | Y |
| Oyun kaydet, sürüm yükle, kesinleştir | `game.submit` | — | — | — | — | — | T | — | — |
| Teslim durumunu izle, yayınla | `game.monitor`, `game.publish` | — | ✓ | — | — | — | — | — | — |
| **Jüri, sonuç, oy** | | | | | | | | | |
| Oyun değerlendir | `jury.evaluate` | — | — | — | — | K⁶ | — | — | — |
| Ölçüt, ilerleme | `jury.manage`, `jury.monitor` | — | ✓ | — | — | — | — | — | — |
| Sonuç hesapla, ödül ver | `results.manage` | — | ✓ | — | — | — | — | — | — |
| Jüri geri bildirimini oku | `team.workspace` | — | — | — | — | — | T, Y | — | — |
| Halk oyu ver | oturum | K⁷ | K⁷ | K⁷ | K⁷ | K⁷ | K⁷ | K⁷ | — |
| **Sosyal, belge, organizasyon** | | | | | | | | | |
| Duyuru, e-posta şablonu | `announcement.manage` | — | ✓ | — | — | — | — | — | — |
| Medya paylaş, beğen, yorumla | `media.post` | — | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| Medya gör, bildir | `media.view` | — | ✓ | ✓ | ✓ | ✓ | ✓ | Y | Y |
| Moderasyon, albüm | `media.moderate` | — | ✓ | — | — | — | — | — | — |
| Belge şablonu, üretim, iptal | `certificate.manage` | — | ✓ | — | — | — | — | — | — |
| Kendi belgesi | oturum | K | K | K | K | K | K | — | — |
| Belge doğrula | herkese açık | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Bütçe, sponsor, ekipman, ikram, görev | `org.manage` | — | ✓ | — | — | — | — | — | — |
| Raporlar ve yıllar arası karşılaştırma | `report.view` | — | ✓⁸ | — | — | — | — | — | — |

¹ Doğrulanmış BAÜN öğrenci e-postası ve açık başvuru dönemi gerekir. ² Her açılış denetim kaydına yazılır. ³ Diğer organizatörlerin puanını, kendi puanını gönderdikten sonra görür. ⁴ Takım onaylandıktan sonra. ⁵ Organizatör açıklanmadan önce de görür. ⁶ Gönderince kilitlenir; başka jürinin puanını hiçbir zaman göremez. ⁷ E-postası doğrulanmış kişi; bir etkinlikte bir oy, kendi takımına veremez. ⁸ Yalnızca organizatörü olduğu etkinlikler.

## 3. Kaynak sahipliği

Rol yeterli olsa da servis şunları ayrıca denetler:

| Kaynak | Kural | Test |
|---|---|---|
| Transkript | Sahibi veya **o** etkinliğin organizatörü | AT-06 |
| Başvuru, davet | `applicant_id` oturumdaki kişi | AT-06 |
| Hakediş | `training_staff.user_id` oturumdaki kişi veya organizatör | AT-18 |
| Eğitim, yoklama | Eğitmen o eğitime atanmış olmalı | trainings.test |
| Takım, oyun, görev, destek | `left_at IS NULL` üyelik her istekte okunur | AT-12 |
| Jüri puanı | `jury_id` oturumdaki kişi | AT-14 |
| Oyun dosyası | Yayınlanmışsa herkes; değilse takım, jüri, organizatör | jam.test |
| Medya | `EVENT` görünürlükte etkinlikte rolü olanlar | trainings.test |

Alt kaynaklar her zaman `event_id` ile birlikte sorgulanır; başka etkinliğin kimliğini kendi etkinliğinin adresinde kullanan kişi **404** alır.

## 4. Kodda nasıl görünür

```ts
@Get('applications/:id/transcript') @Can('transcript.read')        // 1) rol ve etkinlik: AccessGuard
async transcript(@Ev() event: EventRow, @Param('id', uuid) id: string, @Res() res: Response) {
  this.files.send(res, await this.reviews.transcript(event, id), { inline: true }); // 2) kaynak bu etkinliğe mi ait: servis
}
```

- Dekoratörü olmayan uç nokta **oturum ister**; unutulan bir uç nokta herkese açık kalmaz. Herkese açık olanların listesi testte sabittir.
- Arşivlenmiş etkinlikte `@Can` ile işaretli bütün yazma işlemleri kapalıdır; istisnalar `@CanEvenArchived` ile açıkça yazılır.
- Web, aynı izin listesiyle menü ve düğmeleri gizler. Bu yalnızca kullanım kolaylığıdır; karar API'dedir.
