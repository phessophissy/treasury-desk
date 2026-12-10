#!/usr/bin/env bash
# refresh-and-push.sh — one refresh cycle: pull latest CI data, snapshot,
# regenerate the brief, and push both remotes. Run every 30 min (watcher
# below or an external cron). Uses the existing gh keyring credentials —
# no extra secrets required.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "[$(date -u +%FT%TZ)] refresh cycle start"

# Keep the ledger in sync with anything CI committed.
git pull -q demo main --rebase || echo "pull demo failed (continuing)"
git pull -q origin main --rebase || echo "pull origin failed (continuing)"

npm run snapshot || echo "[warn] snapshot failed"
npm run brief || echo "[warn] brief failed"

if git diff --quiet HEAD -- public/data 2>/dev/null || [ -z "$(git status --porcelain public/data)" ]; then
  echo "no data change — nothing to push"
else
  git add public/data
  git commit -q -m "data: treasury snapshot $(date -u +%FT%TZ)"
  git push -q demo main && echo "pushed demo"
  git push -q origin main && echo "pushed origin"
fi

echo "[$(date -u +%FT%TZ)] refresh cycle done"