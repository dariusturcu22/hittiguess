#!/usr/bin/env bash
# Starts the production deploy of the website on Vercel through its deploy hook.
# The hook address is a secret, so no message prints it.
# Usage: VERCEL_DEPLOY_HOOK_URL=... scripts/publish-website.sh

set -euo pipefail

MAXIMUM_ATTEMPTS="${MAXIMUM_ATTEMPTS:-3}"
RETRY_SECONDS="${RETRY_SECONDS:-10}"
REQUEST_TIMEOUT_SECONDS=30

if [ -z "${VERCEL_DEPLOY_HOOK_URL:-}" ]; then
  echo "::error::The secret VERCEL_DEPLOY_HOOK_URL is missing, so the website was not published. See docs/DEV_SETUP.md."
  exit 1
fi

for ((attempt = 1; attempt <= MAXIMUM_ATTEMPTS; attempt++)); do
  status_code="$(curl --silent --max-time "$REQUEST_TIMEOUT_SECONDS" --output /dev/null --write-out '%{http_code}' \
    --request POST "$VERCEL_DEPLOY_HOOK_URL" || true)"
  case "$status_code" in
    2??)
      echo "Vercel builds the website now."
      exit 0
      ;;
  esac
  echo "Vercel answered ${status_code:-nothing}, attempt $attempt of $MAXIMUM_ATTEMPTS."
  if [ "$attempt" -lt "$MAXIMUM_ATTEMPTS" ]; then sleep "$RETRY_SECONDS"; fi
done

echo "::error::Vercel did not accept the deploy. Run the workflow \"Deploy website\" again."
exit 1
