#!/usr/bin/env bash
# vercel-deploy.sh — one-shot production deploy to Vercel using a token file.
# Usage: bash scripts/vercel-deploy.sh <path-to-vercel-token-file> [scope]
set -euo pipefail

TOKEN_FILE="${1:?usage: vercel-deploy.sh <token-file> [team-scope]}"
SCOPE="${2:-}"

cd "$(dirname "$0")/.."

if [[ ! -s "${TOKEN_FILE}" ]]; then
  echo "ERROR: ${TOKEN_FILE} is empty — write your Vercel token into it first." >&2
  exit 1
fi

echo "==> Vercel deploy (static site from public/, token from ${TOKEN_FILE})"
ARGS=(--prod --yes --token "$(cat "${TOKEN_FILE}")")
[[ -n "${SCOPE}" ]] && ARGS+=(--scope "${SCOPE}")

npx --yes vercel@latest "${ARGS[@]}"

echo "==> Live. Remember: pushes to main auto-redeploy once the Git integration is connected."