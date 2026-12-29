# ROADMAP.md: Remaining work order

[TASKS.md](TASKS.md) holds the requirements and tests in execution order. [PROJECT_STATE.md](PROJECT_STATE.md) tracks story readiness. Completed records and the historical documentation audit live in [ARCHIVE.md](ARCHIVE.md).

## Where the project stands

The core game, pre-game audio check, catalog pipeline with admin console, voice and text chat, game history, account settings with two-factor authentication, and production deployment (Vercel, Azure Container Apps, Neon) are live. Anyone can use the app. The release audit is complete, and its findings are tasks in [TASKS.md](TASKS.md).

## Release milestone

The next milestone is the public launch, when the owner announces `hittiguess` publicly (such as a LinkedIn post and other marketing). Launch readiness is reached when every task in [TASKS.md](TASKS.md) that is not under `Deferred` is ticked or waived by the owner in [DECISIONS.md](DECISIONS.md). Owner decisions recorded 2026-12-16 set the legal basics, the semi-remote mode rules, the disconnect and leave rule, the moderation policy, and the remote mode allowlist gate. The public launch offers in-room mode; remote mode stays limited to a closed allowlist and is not promoted.

## Order

1. The tasks under `Ready now` in [TASKS.md](TASKS.md), from top to bottom: checks in a real game and fixes for phones.
2. The tasks that need a short answer from the owner, as soon as the answer is there.
3. Catalog accuracy (story 55): production recheck and acceptance of proposed years, merging the known duplicate songs, then the uniqueness constraints.
4. Production operations (stories 7 and 8): cost alerts and shutdown, Neon backups and restore, error tracking and alerts, and the owner's two-window and TURN checks.
5. The admin screen rebuild (redesign batch 6). It has no tasks yet and does not block the launch.
6. Release 6: launch tasks.

The audit fixes, the redesign of every user-facing screen (story 58), in-room play (story 59) and the legal pages are built.

## After the launch

Native mobile apps (story 60), usage analytics after definition (story 34), personalized difficulty after enough play data exists (story 30), safety-confidence tuning (story 41), a per-source gather timeout (story 24), and curated evidence storage. Genre enrichment and Topic-upload upgrades are dropped. Optional deployment reviewers and removed-item motion remain in [TASKS.md](TASKS.md).
