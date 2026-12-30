# TASKS.md: Open work

Only open work is here. [PROJECT_STATE.md](PROJECT_STATE.md) shows what is built. Finished work and longer descriptions are in [ARCHIVE.md](ARCHIVE.md).

An agent takes the first item of `Ready now`. When the wait of another item is over, the item moves there. Each item is ticked in the pull request that does it. Then `python scripts/archive_completed_tasks.py` moves it to the archive. `S-`, `A-` and `F` numbers are findings in the local, untracked folder `.handoff/audit/`.

## Ready now

- [ ] How to play with a video and pictures
  - Do: a short video of a full round comes first, with captions, no sound needed and no copyrighted music. It loads after a tap. Below it, each step has a picture or a small animation. The song cards are the shared card. The menu, the first visit, the lobby and the landing page show the same content. The video also explains how to place a card and how to bet.
  - The owner approved the picture on 2026-12-30. The video waits for a yes before the merge.
  - Tests: Vitest for the order, captions, keyboard and reduced motion; pictures on a computer and a phone in both themes.
- [ ] Menu button at the bottom center in a game on phones
  - Facts: the bar opens at the bottom, and the button is at the top left.
  - Do: the button stands in the middle of the bottom row, on the results page too, and becomes the X. The row shows two player pictures and a number.
  - The owner approved the picture on 2026-12-30.
  - Tests: Vitest for open, close and Escape; `browsers-game.mjs` on all phone sizes.
- [ ] Sound bars that move with the music in the room
  - Facts: the song plays in YouTube on the phone of the DJ, so the app has no sound to measure.
  - Do: a player can allow the microphone for the bars. The sound stays on the phone.
  - The owner approved the picture, the question text and the line in the privacy policy on 2026-12-30.
  - Tests: Vitest for allow, refuse and leave; no sound data leaves the browser.
- [ ] Color of a card without a chosen color
  - Facts: the title on `#8B5CF6` has a contrast of 3.87 to 1. The accessibility rule asks for 4.5.
  - Do: `#A78BFA` takes its place, also on songs that were saved with the old default.
  - Tests: Vitest for the new and the saved default; the accessibility test has no exception left.
  - The owner approved the picture on 2026-12-30.

## Waits for a yes or an answer from the owner

- [ ] New text for the landing page
  - Waits for: the direction from the owner.
- [ ] The website waits for the server in a deploy
  - Facts: Vercel publishes a few minutes after a merge. The server can wait for hours until no game runs, so new pages can meet an old server.
  - Do: the workflow starts the Vercel deploy after the server is updated.
  - Waits for: a deploy hook in Vercel, stored as a secret by the owner.
- [ ] Choose if these small extras are wanted: usage statistics in the admin pages (story 34), saved raw answers of the song sources, and a fade for a row that leaves a list

## Owner: accounts

- [ ] Add a DMARC record for `hittiguess.com`, then send a test mail to Gmail, Outlook and iCloud. SPF and DKIM are in place
- [ ] Create the Sentry project for the website and set `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` in Vercel. Errors on the phones of players are not recorded before that
- [ ] Set `TOTP_ENCRYPTION_KEY` in production. Keep `JWT_SECRET` unchanged until the next start has moved the stored secrets (`docs/DEV_SETUP.md`)
- [ ] Do the manual steps of S-H2 from the local report
- [ ] GitHub settings: turn on Dependabot alerts and security updates, and make the security checks required for `main`
- [ ] Neon and Azure: check the plan and the bill (A-B1, A-H1), turn on storage and compute notices, and add the cost anomaly alert and the $12 shutdown group. An agent writes the script for the group

## Owner: songs in production

In this order:

- [ ] Queue the songs again that failed at the reconcile stage
- [ ] Recheck the whole catalog at `/admin/songs/recheck`, accept the correct years and fix the wrong ones. Note two or three songs that showed 2026
- [ ] Merge the 12 known duplicate pairs in the admin catalog
- [ ] Check that Easy, Medium and Hard each hold about 300 songs, and that Explore has a few good public playlists

## Owner: checks with real people

- [ ] One evening with real phones: the YouTube app opens, many phones share one network, a player who disconnects is skipped after 90 seconds, and the DJ role moves on when the DJ leaves
- [ ] One online game on two computers in different networks: voice, the song sound for a whole game, and the results. Firefox and Safari show that they cannot share sound
- [ ] A password reset email arrives from production

## After the owner steps

- [ ] Alerts and error tracking: one test error for each service, the alert rules and uptime checks from `docs/ARCHITECTURE.md`, and one alert that arrives
  - Depends on: the Sentry project.
- [ ] Unique indexes on `songs(youtube_id)` and on open rows of `pending_imports(youtube_id)` in a new migration. A double insert gives a handled conflict
  - Depends on: the merge of the 12 pairs.
  - Tests: an integration test for two inserts at the same time.
- [ ] Rehearse the rollback and the restore of both databases with `docs/RUNBOOK.md`, and take a database dump
  - Depends on: the Neon step.

## After New Year

- [ ] Go through `docs/launch/checklist.md`, then edit and publish the LinkedIn post from `docs/launch/announcement.md`
- [ ] By 2027-02-01: update `jjwt` when a fixed release exists and delete the exception for `GHSA-j78m-9g88-c867` in `backend/osv-scanner.toml`. If none exists, check that the server still has no decryption key and move the date
