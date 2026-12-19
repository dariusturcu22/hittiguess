# ROADMAP.md: Remaining work order

[TASKS.md](TASKS.md) holds the requirements and tests in execution order. [PROJECT_STATE.md](PROJECT_STATE.md) tracks story readiness. Completed records and the historical documentation audit live in [ARCHIVE.md](ARCHIVE.md).

## Where the project stands

The core game, pre-game audio check, catalog pipeline with admin console, voice and text chat, game history, account settings with two-factor authentication, and production deployment (Vercel, Azure Container Apps, Neon) are live. Anyone can use the app. The release audit is complete, and its findings are tasks in [TASKS.md](TASKS.md).

## Release milestone

The next milestone is the public launch, when the owner announces `hittiguess` publicly (such as a LinkedIn post and other marketing). Launch readiness is reached when every task in [TASKS.md](TASKS.md) through Release 6 is ticked or waived by the owner in [DECISIONS.md](DECISIONS.md). Owner decisions recorded 2026-12-16 set the legal basics, the semi-remote mode rules, the disconnect and leave rule, the moderation policy, and the remote mode allowlist gate. The public launch offers in-room mode; remote mode stays limited to a closed allowlist and is not promoted.

## Order

1. Audit fixes: serious bugs, security, uptime, and cost.
2. UI rebuild (story 58): shared game card, gameplay, betting and reveal, lobby, results, then every user-facing screen in redesign batches 1 to 5 in [TASKS.md](TASKS.md). The light theme maps color for color from the dark theme and needs no mockups.
3. Semi-remote play mode (story 59), also called in-room play or party mode.
4. Catalog accuracy (story 55): production recheck and acceptance of proposed years, merging the known duplicate songs, and uniqueness constraints.
5. Production operations (stories 7, 8): cost alerts and shutdown, Neon backups and restore, and the owner's two-window and TURN checks.
6. Release 1 to 5 (story 56): legal basics and compliance work, site basics, security audit (input validation, secrets, scanning, remaining security headers and WebSocket items, moderation, admin hardening, ZAP scan), reliability and operations, and product polish.
7. Last: the admin screen rebuild (redesign batch 6) and the legal pages (privacy policy and terms rewrites, their approval, the published pages and the sign-up consent). The five current admin rail links stay reachable until then.
8. Release 6: launch tasks. The legal rewrites use the owner decisions recorded 2026-12-16.

Items under "Deferred from the Nov 2026 audit" in [TASKS.md](TASKS.md) run alongside Release 3 and Release 4.

## After the launch

Native mobile apps (story 60), usage analytics after definition (story 34), personalized difficulty after enough play data exists (story 30), safety-confidence tuning (story 41), a per-source gather timeout (story 24), and curated evidence storage. Genre enrichment and Topic-upload upgrades are dropped. Optional deployment reviewers and removed-item motion remain in [TASKS.md](TASKS.md).
