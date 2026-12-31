# API yük ölçümü

Bu dosya `pnpm --filter @gj/api perf` komutuyla üretilir. Son çalıştırma: 2026-12-31, Node v24.22.3, 2 çekirdek (Intel(R) Xeon(R) Processor @ 2.10GHz). Yük üreteci, API ve PostgreSQL aynı makinede çalıştı; süreler milisaniyedir.

| Senaryo | Yük | İstek | İstek/sn | p50 | p95 | p99 | Hata |
|---|---|---:|---:|---:|---:|---:|---:|
| Ana sayfa verisi (`public/home`) | 100 bağlantı, 8 sn | 37840 | 4730 | 14.1 | 48.9 | 81.8 | 0 |
| Etkinlik sayfası verisi (`public/events/:slug`) | 100 bağlantı, 8 sn | 17703 | 2213 | 20 | 112 | 149.8 | 0 |
| Başvuru listesi, 2.000 kayıt, puana göre | 20 bağlantı, 6 sn | 529 | 88 | 227.6 | 310.6 | 401.8 | 0 |
| Aynı liste, kategori + sınıf süzgeci ve arama | 20 bağlantı, 6 sn | 555 | 93 | 214.1 | 288.9 | 327.1 | 0 |
| Başvuru gönderme (transkript dahil) | 200 istek aynı anda | 200 | 85 | 2007.1 | 2307 | 2314.8 | 0 |
| HTML5 oyun yükleme (2 MB, açma ve denetim dahil) | 40 istek aynı anda | 40 | 35 | 1096.2 | 1119.9 | 1120.6 | 0 |
| Halk oyu | 300 istek aynı anda | 300 | 169 | 1617.7 | 1753.8 | 1755.6 | 0 |
