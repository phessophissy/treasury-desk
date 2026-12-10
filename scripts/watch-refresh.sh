#!/usr/bin/env bash
# watch-refresh.sh — runs refresh-and-push.sh every 30 minutes, forever.
# Usage: nohup bash scripts/watch-refresh.sh > /tmp/td-watch.log 2>&1 &
set -uo pipefail
cd "$(dirname "$0")/.."
INTERVAL=${TD_REFRESH_INTERVAL:-1800}
echo "watcher started (pid $$, interval ${INTERVAL}s)"
while true; do
  bash scripts/refresh-and-push.sh || echo "[warn] cycle failed"
  sleep "$INTERVAL"
done