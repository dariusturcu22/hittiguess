# TASKS.md: Open work

Only open work is here. [PROJECT_STATE.md](PROJECT_STATE.md) shows what is built. Finished work and longer descriptions are in [ARCHIVE.md](ARCHIVE.md).

An agent takes the first item of `Ready now`. When the wait of another item is over, the item moves there. Each item is ticked in the pull request that does it. Then `python scripts/archive_completed_tasks.py` moves it to the archive. `S-`, `A-` and `F` numbers are findings in the local, untracked folder `.handoff/audit/`.

## Ready now

Nothing is open.

## Owner: songs in production

- [ ] When there is time: recheck the whole catalog at `/admin/songs/recheck`, accept the correct years and fix the wrong ones. Note two or three songs that showed 2026
- [ ] When there is time: merge the 12 known duplicate pairs in the admin catalog

## After the owner steps

- [ ] Alerts: check that the email of the test error arrives. The alerts and the website check exist (`docs/ARCHITECTURE.md`)
- [ ] Unique indexes on `songs(youtube_id)` and on open rows of `pending_imports(youtube_id)` in a new migration. A double insert gives a handled conflict
  - Depends on: the merge of the 12 pairs.
  - Tests: an integration test for two inserts at the same time.
- [ ] Run `scripts/rehearse-restore.sh` once against production. It passes on the local databases

## After New Year

- [ ] Go through `docs/launch/checklist.md`, then edit and publish the LinkedIn post from `docs/launch/announcement.md`
- [ ] By 2027-02-01: update `jjwt` when a fixed release exists and delete the exception for `GHSA-j78m-9g88-c867` in `backend/osv-scanner.toml`. If none exists, check that the server still has no decryption key and move the date
