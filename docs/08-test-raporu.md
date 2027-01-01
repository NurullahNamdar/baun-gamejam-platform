# 08 · Test raporu

> Son tam çalıştırma: 31 Aralık 2026. Bütün testler gerçek PostgreSQL ve gerçek HTTP ile çalışır; veritabanı taklit edilmez. GitHub ve SMTP için yerel sahte sunucu kullanılır, "kapalı" hali de denenir.

## 1. Özet

| Tür | Araç | Sayı | Sonuç | Komut |
|---|---|---:|---|---|
| Birim (ortak kurallar) | Vitest | 6 | Geçti | `pnpm test` |
| Birim ve entegrasyon (API) | Vitest | 63 | Geçti | `pnpm test` |
| Uçtan uca akış | Playwright | 11 | Geçti | `pnpm test:e2e akislar` |
| Erişilebilirlik ve mobil | Playwright, axe | 11 | Geçti | `pnpm test:e2e erisilebilirlik` |
| Sayfa hızı | Playwright | 7 sayfa | Eşik içinde | `pnpm test:e2e performans` |
| API yükü | Node | 7 senaryo | Hatasız | `pnpm --filter @gj/api perf` |

CI (`.github/workflows/ci.yml`) her değişiklikte tip denetimi, bütün testler, bağımlılık ve gizli bilgi taraması, üretim imajlarının derlenmesi, yayın kontrolü ve yedekten dönme denemesini çalıştırır. Tarayıcı raporu iş çıktısı olarak saklanır.

## 2. Kritik kabul testleri

| No | Beklenen | Nasıl denenir | Dosya |
|---|---|---|---|
| 01 | Mükerrer başvuru engellenir | Aynı kişiden 6 eş zamanlı istek, 1 kayıt | applications |
| 02 | Son kontenjan aşılmaz | Eş zamanlı onaylardan 1'i kabul | applications |
| 03 | Önceki ret tanınır | Geçen yıl reddedilen öğrenci öncelik puanı alır | applications |
| 04 | E-posta hatasında kabul korunur | Kapalı SMTP, sonra yeniden gönderim | applications |
| 05 | Geçici bağlantı yeniden kullanılamaz | 10 eş zamanlı kullanım, 1 başarı | auth-events |
| 06 | Başkasının transkripti açılmaz | Başka öğrenci ve başka etkinliğin organizatörü | applications |
| 07 | Yetkisiz etkinliğe erişilmez | 404 ve 403 ayrımı | auth-events, access-matrix |
| 08 | Süresi dolan QR reddedilir | Eski ve sahte imza | trainings |
| 09 | Mükerrer yoklama reddedilir | İkinci okutma | trainings, E2E 5 |
| 10 | Tasarımcı yetersizse takım üretilmez | 7 tasarımcı, 8 takım | jam |
| 11 | Tema erken okunamaz | Bütün yanıtlarda metin aranır | jam |
| 12 | Ayrılan üyenin yetkisi düşer | Çıkarılan üyenin ilk isteği | jam |
| 13 | Süre sonrası teslim engellenir | Süre dolumu, uzatma, kesin sürüm | jam |
| 14 | Başka jürinin puanı değişmez | Okuma ve yazma denemesi, kilit | jam |
| 15 | Hatalı ağırlık reddedilir | Toplam 100 değil, ters aralık | jam |
| 16 | Onaylı hakediş korunur | Tarife değişir, tutar değişmez | trainings |
| 17 | Süre düzeltmesi denetlenir | Ayrı düzeltme kaydı | trainings |
| 18 | Başkasının ücreti okunamaz | Başka eğitmen | trainings |
| 19 | Zararlı dosya reddedilir | Sahte uzantı, betikli PDF, imza, boyut | auth-events, applications |
| 20 | Yeni tema eskiyi etkilemez | Yayın ve arşiv sürümü karşılaştırılır | auth-events, E2E 9 |
| 21 | GitHub kesintisinde sistem çalışır | Sahte sunucu 503 döner | applications |
| 22 | İptal belge geçersizdir | Doğrulama ve indirme | trainings, E2E 8 |
| 23 | HTML5 oyun yalıtılmıştır | Ayrı adres, sandbox, çerez ve üst pencere denemesi | jam, E2E 1 |
| 24 | Eş zamanlı oylar tutarlıdır | Aynı kişiden paralel oy | jam, E2E 1 |

## 3. Uçtan uca akışlar

1. Ziyaretçi oyunu yalıtılmış çerçevede oynar, e-postasını doğrulayıp bir kez oy verir.
2. Öğrenci transkriptle başvurur, günceller; ikinci başvuru açılmaz; sahte PDF reddedilir.
3. Organizatör adayı puanlar.
4. Takımlar ön izlenir, onaylanır; katılımcı takımını görür.
5. Eğitmen QR açar; ekrandaki kodun görüntüsü çözülüp okutulur, ikinci okutma reddedilir.
6. Takım HTML5 sürüm yükler ve kesinleştirir; jüri oynayıp puanlar.
7. Süre onayı hakedişi oluşturur; ödeme ve düzeltme görünür.
8. Belge iner, doğrulanır, iptal edilince geçersiz görünür.
9. Tema taslağı yayındaki sayfayı değiştirmez.
10. Yönetici yeni etkinliği eskisinin ayarlarından açar ve yayınlar.
11. Yetkisiz kişi adresi yazarak panele giremez.

## 4. Erişilebilirlik ve mobil

axe ile WCAG 2.1 A ve AA kuralları ve başlık sırası, 390 px genişlikte yatay taşma ve sayfa başına tek `h1` denetlenir. Kapsam: 15 açık sayfa ile organizatör, katılımcı, eğitmen, jüri ve yönetici panellerinin bütün ekranları, açık ve koyu temada. İhlal yoktur. axe otomatik bir araçtır; ekran okuyucuyla elle deneme yapılmamıştır.

## 5. Performans

Ayrıntı: [API](olcumler/api.md), [sayfalar](olcumler/sayfalar.md).

- 100 eş zamanlı bağlantıda açık sayfa verisi saniyede en az 1.890 istek, p95 en çok 110 ms.
- 200 öğrencinin aynı anda transkriptle başvurusu 2,1 saniyede tamamlanır, hata yoktur.
- 40 takımın aynı anda 2 MB'lık oyun yüklemesi 1,1 saniyede, 300 eş zamanlı oy 1,9 saniyede tamamlanır.
- Orta seviye telefon benzetiminde en büyük içerik en geç 1 saniyede görünür; içerik kayması 0'dır.

**Ölçümün gösterdiği üç sorun düzeltildi:**

| Sorun | Önce | Sonra |
|---|---|---|
| Aday listesi puanı her satır için ayrı hesaplıyordu (2.000 başvuru, 20 bağlantı) | 45 istek/sn, p95 618 ms | 88 istek/sn, p95 300 ms |
| Aynı sayfada kartlar geç gelince içerik kayıyordu | CLS 0,262 | 0 |
| Türkçe harfler için altı ailenin bütün genişletilmiş Latin dosyası iniyordu | Ana sayfa 556 KB, LCP 1.164 ms | 392 KB, LCP 784 ms |

## 6. Canlı doğrulama

1 Ocak 2027, https://gamejam.34-185-138-107.sslip.io · [GitHub Actions kaydı](https://github.com/NurullahNamdar/baun-gamejam-platform/actions/runs/53141123816). Denetim, sunucu güncellenip yeniden başlatıldıktan hemen sonra GitHub'ın makinelerinden yapıldı.

| Denetim | Sonuç |
|---|---|
| Yayın kontrolü (HTTPS, HSTS, CSP, çerez, CSRF, oyun adresi, hata iletisi) | 12 / 12 |
| Tarayıcı akışları (§3) | 11 / 11 |
| Sayfa hızı, telefon benzetimi | En büyük içerik en geç 1.308 ms, kayma en çok 0,044 |
| Yeniden başlatma | Bütün servisler kendiliğinden açıldı |

Canlıda yedekten geri yükleme denenmedi; aynı betikler CI'ın `docker` işinde her değişiklikte denenir. Güncelleme öncesi yedek canlıda alındı.
