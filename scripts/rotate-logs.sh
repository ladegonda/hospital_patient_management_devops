#!/usr/bin/env bash
set -euo pipefail
LOG_DIR="${1:-/var/log/hospital-management}"
KEEP_DAYS="${KEEP_DAYS:-14}"
[ -d "$LOG_DIR" ] || { echo "No log directory: $LOG_DIR"; exit 0; }
find "$LOG_DIR" -type f -name '*.log.*' -mtime +"$KEEP_DAYS" -print -delete
find "$LOG_DIR" -type f -name '*.log' -size +10M -exec sh -c '
  for file do
    mv "$file" "$file.$(date +%Y%m%d-%H%M%S)"
    : > "$file"
  done
' sh {} +
echo "Log maintenance completed: $(date --iso-8601=seconds)"
