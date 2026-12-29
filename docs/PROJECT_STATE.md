# PROJECT_STATE.md: Story readiness

[TASKS.md](TASKS.md) owns unfinished requirements and tests. [ROADMAP.md](ROADMAP.md) sets the order. Completed and dropped work lives in [ARCHIVE.md](ARCHIVE.md); gaps in story IDs are expected.

`Ready` means tasks match the current code and feature work can start. `Needs Definition` requires a confirmed task breakdown first. `Deferred` work waits on its stated dependency and must become `Ready` before implementation starts.

| ID | Remaining scope | Status |
| --- | --- | --- |
| 7 | Cost alerts and shutdown with their test, production acceptance, password-reset email check, deployment reviewers | Ready |
| 8 | Neon validation, idle wake, backups, catalog import decision | Ready |
| 24 | Optional per-source gather timeout | Deferred until the latency budget needs it |
| 30 | Personalized difficulty training and monitoring | Deferred until enough real play data exists |
| 34 | Internal usage/abuse events, query surface, notice behavior | Needs Definition |
| 41 | Source-match confidence and uncertain-case review | Deferred until submission data supports tuning |
| 55 | Catalog accuracy: production recheck and year acceptance, duplicate merge, uniqueness constraints, per-tier song counts (the recheck page and bulk acceptance are built) | Ready |
| 56 | Public release readiness: legal pages and compliance, site basics, security audit, operations, product polish, launch | Ready; owner decisions listed in Release 1 |
| 57 | Gameplay acceptance: real-browser two-window test and TURN check (the gameplay fixes are built) | Ready |
| 58 | UI rebuild: game screens first, then every user-facing screen in batches 1 to 5 and the light theme map; the admin screens (batch 6) run last | Ready |
| 59 | Semi-remote play mode (in-room play): TV, controller screens, DJ screens, remote mode allowlist gate | Ready |
| 60 | Native mobile apps | Deferred until after the public launch |

The live system includes the main game (rotating and fixed DJ modes), song audio sharing on Chromium for Windows, ChromeOS, and recent macOS, the pre-game audio check, the catalog and import pipeline with its admin console and whole-catalog recheck, participant history and statistics, prepared global difficulty, voice and text chat, account settings with two-factor authentication, data export and deletion, retention sweepers, public about and credits pages with SEO metadata, and production hosting on Azure, Neon, and Vercel. The closed-beta gate ended on 2026-10-16, so anyone can register and play.

Under the security audit (story 56, Release 3), the authorization matrix, CSRF, CORS, rate limiting, input validation and injection, secrets handling, dependency and code scanning, security headers, WebSocket security, content reports, account suspension, chat mute, admin hardening, and the local ZAP baseline scan are built. Only the owner branch-protection, Dependabot, and backup-restore sign-off items remain open.

The redesign (story 58) and in-room play (story 59) are built and live. Remaining work covers phone checks and small fixes on the game screen, owner checks on real devices, catalog clean-up in production, alerts and backups, and the launch tasks of story 56. [TASKS.md](TASKS.md) sorts it by who can act. [ROADMAP.md](ROADMAP.md) defines the release milestone.

Curated metadata evidence needs definition before storage. Flutter is deprioritized. Genre enrichment and automatic Topic-upload upgrades are dropped. Product and API behavior belong in [GAME_DESIGN.md](GAME_DESIGN.md), [ARCHITECTURE.md](ARCHITECTURE.md), and [SYSTEM_REFERENCE.md](SYSTEM_REFERENCE.md); [DECISIONS.md](DECISIONS.md) preserves decision history.
