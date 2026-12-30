# Launch checklist

The launch waits for the open steps in [TASKS.md](../TASKS.md) and for the checks below. The proof of the finished release tasks is in [ARCHIVE.md](../ARCHIVE.md).

## Production smoke test

Run after the launch deploy and record the date and result.

- [ ] Health, HTTPS API, WebSocket handshake, login redirect, and core to AI: `scripts/smoke-test-production.sh` with an admin `AUTH_TOKEN`
- [ ] Sign up, verify by email, and log in
- [ ] Import a playlist
- [ ] Full two-device game with voice, from lobby to results
- [ ] DJ audio in a remote game on an allowlisted account

## Manual checks

- [ ] Landing page on a phone
- [ ] Final read-through of the privacy policy, terms, and copyright page
- [ ] Database dump taken ([RUNBOOK.md](../RUNBOOK.md))
- [ ] Alerts and uptime checks active
