# API yük ölçümü

Bu dosya `pnpm --filter @gj/api perf` komutuyla üretilir. Son çalıştırma: 2026-12-31, Node v24.22.3, 2 çekirdek (Intel(R) Xeon(R) Processor @ 2.10GHz). Yük üreteci, API ve PostgreSQL aynı makinede çalıştı; süreler milisaniyedir.

| Senaryo | Yük | İstek | İstek/sn | p50 | p95 | p99 | Hata |
|---|---|---:|---:|---:|---:|---:|---:|
| Ana sayfa verisi (`public/home`) | 100 bağlantı, 8 sn | 41348 | 5169 | 14.4 | 42.6 | 76.9 | 0 |
| Etkinlik sayfası verisi (`public/events/:slug`) | 100 bağlantı, 8 sn | 15146 | 1893 | 28.6 | 109.2 | 185.6 | 0 |
| Başvuru listesi, 2.000 kayıt, puana göre | 20 bağlantı, 6 sn | 529 | 88 | 223.6 | 300 | 363.5 | 0 |
| Aynı liste, kategori + sınıf süzgeci ve arama | 20 bağlantı, 6 sn | 587 | 98 | 204.1 | 265.9 | 289.3 | 0 |
| Başvuru gönderme (transkript dahil) | 200 istek aynı anda | 200 | 94 | 1809.8 | 2102.6 | 2105.6 | 0 |
| HTML5 oyun yükleme (2 MB, açma ve denetim dahil) | 40 istek aynı anda | 40 | 36 | 1072.8 | 1091.6 | 1091.8 | 0 |
| Halk oyu | 300 istek aynı anda | 300 | 161 | 1735.4 | 1841.1 | 1842.5 | 0 |
