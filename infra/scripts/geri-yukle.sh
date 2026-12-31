#!/bin/sh
# Yedekten geri yükler. Kullanım (sunucuda, repo kökünde): sh infra/scripts/geri-yukle.sh 20270103-031500
set -eu
ad="${1:?Yedek klasörünün adını verin (infra/backups altında)}"
klasor="infra/backups/$ad"
[ -f "$klasor/veritabani.dump" ] || { echo "Bulunamadı: $klasor"; exit 1; }
(cd "$klasor" && sha256sum -c SHA256SUMS)
dc="docker compose -f infra/compose.prod.yml --env-file infra/.env"
$dc stop api worker web
$dc exec -T db sh -c 'dropdb -U gamejam --force gamejam && createdb -U gamejam gamejam'
$dc exec -T db pg_restore -U gamejam -d gamejam --no-owner --exit-on-error < "$klasor/veritabani.dump"
$dc run --rm -T --no-deps --entrypoint sh migrate -c 'find /data -mindepth 1 -delete; tar -C /data -xzf -' < "$klasor/dosyalar.tar.gz"
$dc up -d
echo "Geri yükleme tamamlandı: $ad"
