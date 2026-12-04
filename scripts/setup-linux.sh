#!/usr/bin/env bash
set -euo pipefail
APP_USER="hospitalapp"
APP_GROUP="hospitalapp"
APP_DIR="/opt/hospital-management"
LOG_DIR="/var/log/hospital-management"
getent group "$APP_GROUP" >/dev/null || sudo groupadd --system "$APP_GROUP"
id "$APP_USER" >/dev/null 2>&1 || sudo useradd --system --gid "$APP_GROUP" \
  --home-dir "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"
sudo install -d -o "$APP_USER" -g "$APP_GROUP" -m 0750 "$APP_DIR"
sudo install -d -o "$APP_USER" -g "$APP_GROUP" -m 0750 "$LOG_DIR"
echo "Hospital application service account and directories prepared."
