#!/bin/sh
# Veritabanını ve yüklenen dosyaları tek klasöre yedekler, 7 günden eskileri siler. "backup" servisi içinde çalışır.
set -eu
umask 077
hedef="${BACKUP_DIR:-/backups}"; dosyalar="${DATA_DIR:-/data}"
ad="$(date +%Y%m%d-%H%M%S)"; gecici="$hedef/.$ad"
mkdir -p "$gecici"
trap 'rm -rf "$gecici"' EXIT
pg_dump --format=custom --no-owner --file="$gecici/veritabani.dump"
pg_restore --list "$gecici/veritabani.dump" > /dev/null
tar -C "$dosyalar" --exclude=./storage/tmp -czf "$gecici/dosyalar.tar.gz" .
(cd "$gecici" && sha256sum veritabani.dump dosyalar.tar.gz > SHA256SUMS)
mv "$gecici" "$hedef/$ad"
find "$hedef" -mindepth 1 -maxdepth 1 -type d -name '20*' -mtime +7 -exec rm -rf {} +
echo "Yedek alındı: $ad ($(du -sh "$hedef/$ad" | cut -f1))"
