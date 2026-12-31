# Sayfa açılış ölçümü

Bu dosya `pnpm test:e2e performans` komutuyla üretilir. Üretim derlemesi, orta seviye telefon benzetimi: 4 kat yavaşlatılmış işlemci, 9 Mb/sn ve 150 ms gecikme, 390 px ekran, boş önbellek. Eşikler Google Core Web Vitals "iyi" sınırlarıdır: LCP en çok 2.500 ms, CLS en çok 0,1.

| Sayfa | İlk bayt (ms) | LCP (ms) | CLS | Betik (KB) | Toplam (KB) |
|---|---:|---:|---:|---:|---:|
| Ana sayfa | 152 | 1164 | 0.000 | 160 | 556 |
| Etkinlik vitrini | 155 | 1164 | 0.000 | 160 | 491 |
| Başvuru formu girişi | 157 | 608 | 0.000 | 164 | 433 |
| Oyun sayfası | 155 | 484 | 0.000 | 162 | 438 |
| Arşiv | 154 | 1120 | 0.000 | 159 | 543 |
| Organizatör: başvuru listesi | 274 | 544 | 0.000 | 206 | 470 |
| Organizatör: raporlar | 234 | 556 | 0.000 | 203 | 442 |
