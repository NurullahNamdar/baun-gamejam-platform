# 09 · Kurulum, yayın ve yedekleme

## 1. Geliştirme bilgisayarı

Gerekenler: Node.js 24, pnpm 10, Docker Desktop.

```bash
pnpm install
docker compose -f infra/compose.yml up -d      # PostgreSQL ve e-posta yakalayıcı
cp .env.example .env                           # değerleri düzenleyin
pnpm build && pnpm db:migrate && pnpm db:seed
pnpm dev                                       # web 3000, api 3001 ve worker
```

`pnpm dev`, `db:migrate` ve `db:seed` kökteki `.env` dosyasını kendileri okur. PowerShell'de `cp` yerine `Copy-Item` de kullanılabilir. Giriş sayfasındaki demo düğmeleri altı rolün her birine tek tıkla geçirir.

| Komut | İş |
|---|---|
| `pnpm typecheck` | Üç pakette tip denetimi |
| `pnpm test` | Birim ve entegrasyon testleri (PostgreSQL gerekir: `TEST_DATABASE_URL`) |
| `pnpm test:e2e akislar erisilebilirlik` | Çalışan uygulamaya karşı tarayıcı testleri; demo verisini sıfırlar |
| `pnpm --filter @gj/api perf` | API yük ölçümü |
| `pnpm --filter @gj/api belge` | 02 ve 06 numaralı belgelerin tablolarını yeniler |

## 2. Sunucu

Ubuntu 24.04, 2 çekirdek, en az 2 GB bellek (derleme için 4 GB önerilir), 20 GB disk. Çalışırken bütün servisler yaklaşık 750 MB kullanır. Güvenlik duvarında yalnızca 22, 80 ve 443 açık olmalıdır.

İki ad gerekir: site ve oyunlar. Alan adı yoksa sunucu IP'siyle ücretsiz `sslip.io` adı kullanılabilir; `34.1.2.3` için `gamejam.34-1-2-3.sslip.io` ve `oyun.34-1-2-3.sslip.io`.

**Tek adımda:** `infra/scripts/sunucu-kur.sh` boş bir sunucuda takas alanı, Docker, kod, rastgele gizli değerler ve servislerin hepsini kurar. Google Cloud'da sunucu açarken *Startup script* alanına yapıştırmak yeterlidir.

**Elle:**

```bash
curl -fsSL https://get.docker.com | sudo sh
git clone <depo adresi> gamejam && cd gamejam
cp infra/.env.example infra/.env && chmod 600 infra/.env
nano infra/.env          # adresler; DB_PASSWORD, APP_SECRET ve DEMO_PASSWORD için openssl rand -hex
sudo docker compose -f infra/compose.prod.yml --env-file infra/.env up -d --build
node infra/scripts/canli-kontrol.mjs https://SITE https://OYUN   # başka bir bilgisayardan da çalışır
```

- `migrate` servisi her açılışta migrasyonları uygular. `DEMO_MODE=true` ve veritabanı boşsa örnek etkinlikleri kurar.
- Caddy sertifikaları kendisi alır ve yeniler; bunun için 80 ve 443 dışarıya açık olmalıdır.
- **Demo olmayan kurulum:** `DEMO_MODE=false` ve `SMTP_URL` ayarlayın, sonra ilk yöneticiyi açın:
  `sudo docker compose -f infra/compose.prod.yml --env-file infra/.env run --rm api node dist/db/create-admin.js eposta@ornek.com "Ad Soyad"`

**Güncelleme:** `sudo sh infra/scripts/guncelle.sh` önce yedek alır, sonra kodu çeker, imajları derler ve migrasyonları uygular. Migrasyonlar geriye alınmaz; sorun olursa önceki sürüme dönüp yedekten yükleyin.

**Canlı denetim:** GitHub'da *Actions → Canlı denetim → Run workflow* yayındaki siteyi dışarıdan dener (başlıklar, 11 tarayıcı akışı, sayfa hızı) ve sonunda demo verisini sıfırlar. Saatte bir kez çalıştırılabilir; sıfırlama saatte üç istekle sınırlıdır.

**İzleme:** `/api/v1/health` veritabanı bağlantısını da denetler. Günlükler: `sudo docker compose -f infra/compose.prod.yml logs -f api worker`.

## 3. Yedekleme ve geri yükleme

`backup` servisi her gece 03:15'te `infra/backups/<tarih>/` altına şunları yazar ve 7 gün saklar:

| Dosya | İçerik |
|---|---|
| `veritabani.dump` | `pg_dump` özel biçimi; alınır alınmaz okunabilirliği denetlenir |
| `dosyalar.tar.gz` | Yüklenen bütün dosyalar |
| `SHA256SUMS` | Geri yüklemeden önce denetlenen özetler |

```bash
DC="sudo docker compose -f infra/compose.prod.yml --env-file infra/.env"
$DC exec -T backup sh /scripts/yedekle.sh              # hemen yedek al
sudo sh infra/scripts/geri-yukle.sh 20270103-031500    # yedekten dön
```

Yedekler kişisel veri içerir; klasör yalnızca `root` tarafından okunur. Gerçek kullanımda yedeğin şifrelenip başka bir makineye kopyalanması gerekir (`rclone crypt` veya `age`); bu adım otomatik değildir.

**Deneme (31 Aralık 2026):** Üretim compose dosyasında yedek alındı, bütün oyun adları bozuldu ve oyun dosyaları silindi. Geri yükleme 10 saniye sürdü; 195 hesap, 193 başvuru, 17 oyun ve 228 dosyanın tamamı yerine geldi. CI aynı adımı her değişiklikte çalıştırır.
