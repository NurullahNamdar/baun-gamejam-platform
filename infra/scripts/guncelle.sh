#!/bin/sh
# Yeni sürümü yayına alır: önce yedek, sonra kod, imaj ve migrasyon. Kullanım: sudo sh /opt/gamejam/infra/scripts/guncelle.sh
set -eu
cd "$(dirname "$0")/../.."
dc="docker compose -f infra/compose.prod.yml --env-file infra/.env"
$dc exec -T backup sh /scripts/yedekle.sh
git pull --ff-only
$dc up -d --build --remove-orphans
docker image prune -f > /dev/null
$dc ps
