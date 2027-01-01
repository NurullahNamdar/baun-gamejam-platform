# Sayfa açılış ölçümü

Bu dosya `pnpm test:e2e performans` komutuyla üretilir. Üretim derlemesi, orta seviye telefon benzetimi: 4 kat yavaşlatılmış işlemci, 9 Mb/sn ve 150 ms gecikme, 390 px ekran, boş önbellek. Eşikler Google Core Web Vitals "iyi" sınırlarıdır: LCP en çok 2.500 ms, CLS en çok 0,1.

| Sayfa | İlk bayt (ms) | LCP (ms) | CLS | Betik (KB) | Toplam (KB) |
|---|---:|---:|---:|---:|---:|
| Ana sayfa | 151 | 784 | 0.000 | 160 | 392 |
| Etkinlik vitrini | 153 | 828 | 0.000 | 160 | 353 |
| Başvuru formu girişi | 153 | 420 | 0.000 | 164 | 305 |
| Oyun sayfası | 160 | 444 | 0.000 | 162 | 313 |
| Arşiv | 152 | 944 | 0.000 | 159 | 391 |
| Organizatör: başvuru listesi | 151 | 428 | 0.000 | 206 | 345 |
| Organizatör: raporlar | 280 | 524 | 0.000 | 203 | 336 |
