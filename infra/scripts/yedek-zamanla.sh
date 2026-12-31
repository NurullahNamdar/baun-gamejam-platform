#!/bin/sh
# Basit zamanlayıcı: her dakika bakar, 03:15'te yedek alır. Hata bir sonraki geceyi engellemez.
while true; do
  [ "$(date +%H:%M)" = "03:15" ] && { sh /scripts/yedekle.sh || echo "YEDEK ALINAMADI"; }
  sleep 60
done
