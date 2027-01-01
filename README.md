# BAÜN Oyun Geliştirme Kampı ve Game Jam Platformu

Balıkesir Üniversitesi'ndeki kamp ve Game Jam etkinliklerini başvurudan arşive kadar yöneten web uygulaması. Her yıl yeni bir etkinlik, kod değiştirmeden panelden kurulur. İleri İnternet Programlama dönem projesi, Nurullah Namdar.

**Canlı:** https://gamejam.34-185-138-107.sslip.io · **Tur:** https://gamejam.34-185-138-107.sslip.io/nasil-incelenir

## Neler var

- **Vitrin:** her etkinliğin kendi teması, geri sayım, program, SSS, oyun sayfaları, galeri, canlı duvar ve arşiv
- **Seçim:** BAÜN e-postasıyla başvuru, dinamik form, bağımsız puanlama, asil ve yedek listeler, davet ve kontenjan
- **Kamp:** eğitim takvimi, materyal, soru-cevap, ekrandan okutulan QR yoklama, süre onayı ve hakediş
- **Jam:** yaratıcı girdiler, kurallı takım dağıtımı, zamanı gelince açılan tema, görev ve günlük, sürümlü teslim, tarayıcıda oynanan yalıtılmış HTML5 oyunlar
- **Sonuç:** jüri, eşitlik kuralları, ödüller, halkın favorisi, QR ile doğrulanan PDF belgeler
- **Yönetim:** duyuru, medya denetimi, bütçe, sponsor, ekipman, raporlar (xlsx, csv, pdf), denetim kayıtları

## Nasıl denenir

Giriş sayfasındaki düğmeler altı role tek tıkla geçirir: organizatör, başvuru sahibi, katılımcı, eğitmen, jüri, sistem yöneticisi. Adım adım tur: **`/nasil-incelenir`**. Demo verisi sentetiktir ve her gece 04:00'te sıfırlanır.

| Örnek etkinlik | Aşaması |
|---|---|
| BAÜN Game Jam 2027 | Başvurusu açık |
| BAÜN Kış Kampı 2027 | Eğitim aşamasında |
| Yılbaşı Jam'i 2026 | Oyunlar teslim edildi, jüri ve halk oyu açık |
| BAÜN Game Jam 2025 ve 2024 | Tamamlanmış ve arşivlenmiş, kendi temalarıyla |

Beş HTML5 oyun bu proje için yazılmıştır: Fener Bekçisi, Pil Bitmeden, Ters Yüz, İkiz, Filiz.

## Kurulum

```bash
pnpm install
docker compose -f infra/compose.yml up -d
cp .env.example .env
pnpm build && pnpm db:migrate && pnpm db:seed
pnpm dev                # http://localhost:3000
```

Sunucu kurulumu, güncelleme ve yedekleme: [docs/09](docs/09-kurulum-ve-yayin.md).

## Teknoloji

TypeScript · Next.js 16 · NestJS 12 · PostgreSQL 16 · Drizzle · Tailwind CSS 4 · Docker Compose · Caddy · Vitest · Playwright

## Belgeler

| | |
|---|---|
| [00 Gereksinim eşlemesi](docs/00-gereksinim-eslemesi.md) | 27 maddenin ekranı, kodu ve testi |
| [01 Mimari](docs/01-mimari.md) | Yapı, gerekçeler, çapraz konular |
| [02 Veri modeli](docs/02-veri-modeli.md) | ER diyagramları, 72 tablo, kısıtlar |
| [03 Yetki matrisi](docs/03-yetki-matrisi.md) | Roller, izinler, sahiplik kuralları |
| [04 Tehdit analizi](docs/04-tehdit-analizi.md) | STRIDE |
| [05 Tasarım sistemi](docs/05-tasarim-sistemi.md) | Renk, yazı, bileşen, erişilebilirlik |
| [06 API](docs/06-api.md) | 191 uç nokta |
| [07 Güvenlik raporu](docs/07-guvenlik-raporu.md) | Denetim ve bulgular |
| [08 Test raporu](docs/08-test-raporu.md) | 24 kabul testi, ölçümler |
| [09 Kurulum ve yayın](docs/09-kurulum-ve-yayin.md) | Sunucu, yedekleme, geri yükleme |
| [10 Bilinen sınırlılıklar](docs/10-bilinen-sinirliliklar.md) | Eksikler ve genişletme yolu |
| [Kararlar](docs/kararlar/) · [Savunma notları](docs/savunma/README.md) · [Sürüm notları](CHANGELOG.md) | |
