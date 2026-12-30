# TASKS.md: Open work

Only open work is here. [PROJECT_STATE.md](PROJECT_STATE.md) shows what is built. Finished work and longer descriptions are in [ARCHIVE.md](ARCHIVE.md).

An agent takes the first item of `Ready now`. When the wait of another item is over, the item moves there. Each item is ticked in the pull request that does it. Then `python scripts/archive_completed_tasks.py` moves it to the archive. `S-`, `A-` and `F` numbers are findings in the local, untracked folder `.handoff/audit/`.

## Ready now

Nothing is open.

## Owner: accounts

- [ ] Before the pull request with the new deploy order is merged: create the Vercel deploy hook for `main` and save it in GitHub as `VERCEL_DEPLOY_HOOK_URL` (`docs/DEV_SETUP.md`). The website is not published without it
- [ ] Connect Sentry to Vercel at vercel.com/integrations/sentry and link `hittiguess-frontend`. It sets the four `SENTRY` values. The Sentry project exists and a test error from the website arrived there. Errors on the phones of players are not recorded before that
- [ ] Set `TOTP_ENCRYPTION_KEY` in production. Keep `JWT_SECRET` unchanged until the next start has moved the stored secrets (`docs/DEV_SETUP.md`)
- [ ] Do the manual steps of S-H2 from the local report
- [ ] GitHub settings: turn on Dependabot security updates
- [ ] Neon and Azure: check the plan and the bill (A-B1, A-H1), turn on storage and compute notices, and add the cost anomaly alert

## Owner: songs in production

In this order:

- [ ] Queue the songs again that failed at the reconcile stage
- [ ] When there is time: recheck the whole catalog at `/admin/songs/recheck`, accept the correct years and fix the wrong ones. Note two or three songs that showed 2026
- [ ] When there is time: merge the 12 known duplicate pairs in the admin catalog

## Owner: checks with real people

- [ ] One online game on two computers in different networks: voice, the song sound for a whole game, and the results. Firefox and Safari show that they cannot share sound

## After the owner steps

- [ ] Alerts and error tracking: one test error for each service, the alert rules and uptime checks from `docs/ARCHITECTURE.md`, and one alert that arrives
  - Depends on: the Sentry connection in Vercel.
- [ ] Unique indexes on `songs(youtube_id)` and on open rows of `pending_imports(youtube_id)` in a new migration. A double insert gives a handled conflict
  - Depends on: the merge of the 12 pairs.
  - Tests: an integration test for two inserts at the same time.
- [ ] Rehearse the rollback and the restore of both databases with `docs/RUNBOOK.md`, and take a database dump
  - Depends on: the Neon step.

## After New Year

- [ ] Go through `docs/launch/checklist.md`, then edit and publish the LinkedIn post from `docs/launch/announcement.md`
- [ ] By 2027-02-01: update `jjwt` when a fixed release exists and delete the exception for `GHSA-j78m-9g88-c867` in `backend/osv-scanner.toml`. If none exists, check that the server still has no decryption key and move the date
