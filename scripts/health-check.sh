#!/usr/bin/env bash
set -u
URL="${1:-http://127.0.0.1:3000/health}"
LOG_DIR="${LOG_DIR:-/var/log/hospital-management}"
LOG_FILE="${LOG_FILE:-$LOG_DIR/health-check.log}"
mkdir -p "$LOG_DIR"
timestamp="$(date --iso-8601=seconds)"
code="$(curl --silent --output /dev/null --write-out '%{http_code}' --max-time 5 "$URL" || true)"
if [ "$code" = "200" ]; then
  printf '%s status=UP http=%s url=%s\n' "$timestamp" "$code" "$URL" | tee -a "$LOG_FILE"
  exit 0
fi
printf '%s status=DOWN http=%s url=%s\n' "$timestamp" "${code:-000}" "$URL" | tee -a "$LOG_FILE"
exit 1
