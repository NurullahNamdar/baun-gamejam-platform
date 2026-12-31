# 10 · Bilinen sınırlılıklar

Eksik veya bilinçli olarak dar tutulan yerler. "Yapılabilir" yolu da yazılıdır.

| Konu | Durum | Genişletme yolu |
|---|---|---|
| Öğrencilik doğrulaması | OBS bağlantısı yok. BAÜN e-postasına giden kod ve numara eşleşmesi kişinin adres sahibi olduğunu kanıtlar; güncel öğrencilik transkriptten elle kontrol edilir | OBS bir servis sunarsa `ApplicantService` içine ek denetim |
| Zararlı dosya | Tam virüs taraması yok (bkz. [07](07-guvenlik-raporu.md) §4) | `FilesService.scan` içine ClamAV |
| E-posta | Demo kurulumunda dışarıya e-posta gönderilmez; iletiler `/posta-kutusu` sayfasında okunur | `SMTP_URL` tanımlamak yeterli |
| Ödeme | Hakediş ödemesi yalnızca kayıt altına alınır, banka işlemi yapılmaz | — |
| Ölçek | Tek sunucu, tek API süreci. Hız sınırı ve kısa önbellek bellektedir, dosyalar diskte | Ortak sayaç deposu ve S3 uyumlu depolama |
| Video | Yüklenen video yeniden kodlanmaz, küçük resmi üretilmez | Worker'a `ffmpeg` işi |
| Canlı duvar, bildirim | Anlık bağlantı yerine kısa aralıkla yenilenir | SSE veya WebSocket |
| Oyun motoru çıktıları | Paylaşımlı bellek (`SharedArrayBuffer`) isteyen çok iş parçacıklı WebAssembly derlemeleri tarayıcıda açılmaz; indirilebilir sürüm olarak yüklenir | Oyun adresine COOP/COEP başlıkları |
| Belge tasarımı | Metin, imza ve renk etkinliğe göre değişir; serbest yerleşim düzenleyicisi yok | Şablona yerleşim alanı |
| Dil | Arayüz yalnızca Türkçe | Metinleri sözlüğe taşımak |
| Yedek | Aynı sunucuda durur, şifrelenmez | Uzak ve şifreli kopya |
| Güvenlik | Bağımsız sızma testi yapılmadı | — |
