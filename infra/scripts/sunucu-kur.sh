#!/bin/bash
# Boş bir Ubuntu 24.04 sunucusunu tek seferde yayına hazırlar. Google Cloud'da "Startup script" alanına yapıştırılabilir
# veya sunucuda "sudo bash infra/scripts/sunucu-kur.sh" ile çalıştırılır. Kurulum bittiyse yeniden başlatmada bir şey yapmaz.
set -euo pipefail
REPO="${REPO:-https://github.com/NurullahNamdar/baun-gamejam-platform.git}"; DIR=/opt/gamejam
export DEBIAN_FRONTEND=noninteractive GIT_TERMINAL_PROMPT=0 HOME=/root
[ -f /var/lib/gamejam-kuruldu ] && { echo "gamejam: kurulum daha önce tamamlandı"; exit 0; }

timedatectl set-timezone Europe/Istanbul
if [ ! -f /swapfile ]; then fallocate -l 4G /swapfile; chmod 600 /swapfile; mkswap /swapfile; swapon /swapfile; echo '/swapfile none swap sw 0 0' >> /etc/fstab; fi
apt-get update -q
apt-get install -yq git curl openssl docker.io docker-buildx docker-compose-v2 unattended-upgrades
systemctl enable --now docker

until [ -d "$DIR/.git" ] || git clone -q "$REPO" "$DIR"; do echo "gamejam: depo henüz okunamıyor, bekleniyor"; sleep 20; done
cd "$DIR"
if [ ! -f infra/.env ]; then
  ip="$(curl -sf -H 'Metadata-Flavor: Google' http://metadata.google.internal/computeMetadata/v1/instance/network-interfaces/0/access-configs/0/external-ip || curl -sf https://api.ipify.org)"
  ( umask 077; cat > infra/.env <<ENV
APP_HOST=${APP_HOST:-gamejam.${ip//./-}.sslip.io}
GAMES_HOST=${GAMES_HOST:-oyun.${ip//./-}.sslip.io}
DB_PASSWORD=$(openssl rand -hex 24)
APP_SECRET=$(openssl rand -hex 32)
DEMO_MODE=${DEMO_MODE:-true}
DEMO_PASSWORD=$(openssl rand -hex 8)
SMTP_URL=
MAIL_FROM=
GITHUB_TOKEN=
ENV
  )
fi
docker compose -f infra/compose.prod.yml --env-file infra/.env up -d --build --quiet-pull
touch /var/lib/gamejam-kuruldu
echo "gamejam: kurulum tamam"; docker compose -f infra/compose.prod.yml --env-file infra/.env ps
