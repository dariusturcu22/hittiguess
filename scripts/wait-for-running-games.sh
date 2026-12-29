#!/usr/bin/env bash
# Waits until no game runs in production, so a restart interrupts nobody.
# Exit 0: the deploy can go on. Exit 1: games ran for the whole waiting time.
# Usage: CORE_API_URL=https://api.hittiguess.com scripts/wait-for-running-games.sh

set -euo pipefail

CORE_API_URL="${CORE_API_URL:-https://api.hittiguess.com}"
POLL_SECONDS="${POLL_SECONDS:-60}"
MAXIMUM_WAIT_SECONDS="${MAXIMUM_WAIT_SECONDS:-18000}"
# A sleeping server needs up to a minute to answer.
REQUEST_TIMEOUT_SECONDS="${REQUEST_TIMEOUT_SECONDS:-90}"
# A server that stays down for this many checks has no players to protect.
MAXIMUM_FAILED_CHECKS=5
READINESS_URL="${CORE_API_URL%/}/api/deployments/readiness"

failed_checks=0
deadline=$((SECONDS + MAXIMUM_WAIT_SECONDS))

while true; do
  answer="$(curl --silent --max-time "$REQUEST_TIMEOUT_SECONDS" --write-out '\n%{http_code}' "$READINESS_URL" || true)"
  status_code="${answer##*$'\n'}"
  body="${answer%$'\n'*}"

  case "$status_code:$body" in
    200:*'"gamesRunning":false'*)
      echo "No game is running. The deploy goes on."
      exit 0
      ;;
    200:*'"gamesRunning":true'*)
      failed_checks=0
      echo "A game is running. Next check in ${POLL_SECONDS}s."
      ;;
    401:* | 403:* | 404:*)
      echo "::warning::The running release cannot tell if a game runs. The deploy goes on."
      exit 0
      ;;
    429:*)
      echo "The server asked for fewer requests. Next check in ${POLL_SECONDS}s."
      ;;
    *)
      failed_checks=$((failed_checks + 1))
      echo "No usable answer (status ${status_code:-none}), check $failed_checks of $MAXIMUM_FAILED_CHECKS."
      if [ "$failed_checks" -ge "$MAXIMUM_FAILED_CHECKS" ]; then
        echo "::warning::The server does not answer, so nobody can play. The deploy goes on."
        exit 0
      fi
      ;;
  esac

  if [ "$SECONDS" -ge "$deadline" ]; then
    echo "::error::Games ran for the whole waiting time. Nothing was deployed. Run this workflow again later."
    exit 1
  fi
  sleep "$POLL_SECONDS"
done
