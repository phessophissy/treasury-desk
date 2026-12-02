#!/usr/bin/env bash
# gh-bootstrap.sh — create the GitHub repo under the PAT's account, wire the
# CoinGecko key as an Actions secret, enable Pages, push, and verify.
#
# Usage: bash scripts/gh-bootstrap.sh <path-to-pat-file> <repo-name>
set -euo pipefail

PAT_FILE="${1:?usage: gh-bootstrap.sh <pat-file> [repo-name]}"
REPO_NAME="${2:-treasury-desk}"

cd "$(dirname "$0")/.."

echo "==> Authenticating with token from ${PAT_FILE} (value never printed)"
export GH_TOKEN="$(cat "${PAT_FILE}")"
gh auth status || true

LOGIN=$(gh api user --jq .login)
echo "==> Active GitHub account: ${LOGIN}"
if [[ "${LOGIN}" != "phessophissy" ]]; then
  echo "ERROR: expected account phessophissy, got ${LOGIN}" >&2
  exit 1
fi

echo "==> Creating private repo ${LOGIN}/${REPO_NAME} and pushing"
if gh repo view "${LOGIN}/${REPO_NAME}" >/dev/null 2>&1; then
  echo "repo exists — adding remote and pushing"
  git remote remove origin 2>/dev/null || true
  git remote add origin "https://github.com/${LOGIN}/${REPO_NAME}.git"
else
  gh repo create "${REPO_NAME}" --private --source=. --remote=origin --push
fi
git push -u origin main

echo "==> Setting CG_API_KEY as an Actions secret (value piped via stdin)"
sed -n 's/^CG_API_KEY=//p' .env | tr -d '\r\n' | gh secret set CG_API_KEY --repo "${LOGIN}/${REPO_NAME}"

echo "==> Enabling GitHub Pages (workflow build type)"
gh api -X POST "repos/${LOGIN}/${REPO_NAME}/pages" -F build_type=workflow 2>/dev/null \
  && echo "pages enabled" \
  || echo "pages may already be enabled (continuing)"

echo "==> Kicking off the first data-refresh run"
gh workflow run refresh.yml --repo "${LOGIN}/${REPO_NAME}" || echo "workflow dispatch failed — check Actions tab"

echo "==> DONE. Repo: https://github.com/${LOGIN}/${REPO_NAME}"
echo "    Verify the run: gh run list --repo ${LOGIN}/${REPO_NAME}"