# TASKS.md: Active work

Only unfinished work belongs here. [PROJECT_STATE.md](PROJECT_STATE.md) defines story readiness; [ROADMAP.md](ROADMAP.md) sets the order and the release milestone. Finished work and its evidence are in [ARCHIVE.md](ARCHIVE.md).

## How to pick the next task

Take the first item under `Ready now`. The other sections name what they wait for: an answer, an account, another task or a later moment. When the wait is over, move the item to `Ready now`. Tick an item in the same pull request as the work, then run `python scripts/archive_completed_tasks.py`, which moves it to the archive.

Sub-bullets (`Where`, `Done when`, `Depends on`, `Tests`) belong to their task and are not separate tasks. Every task must be doable by one agent alone from its text; fix unclear task text first. The story or release of a task stands in brackets.

Feature work requires a Ready story and tasks checked against current code. Security tasks carry only the ID of the local, untracked `.handoff/audit/` folder: `S-` is `security.md`, `A-` is `architecture.md` and `F` is `frontend.md`.

## Ready now

An agent can do these today, in this order. Each needs no answer from the owner.

- [ ] TV mode. Mockup approved on 2026-12-29
  - Facts: a display-only view exists at `/sessions/{sessionId}/tv`, and the device chosen as the TV opens it. Room play works with no TV by default. A settings toggle turns TV mode on, the host picks which joined player is the TV, and that screen does not play. It shows what players see, with more information.
  - Sizes: the timeline uses one, two or three rows and the largest card that fits, up to 20 cards plus the hidden card, and the same with the betting spots. The player list uses two rows from 9 to 16 players. Many correct guesses show as pictures at the reveal. The end uses the shared places of the results task.
  - State: built, with integration tests, Vitest and pictures from mocked games at 960x540 to 3840x2160. Open: a local game with a real TV browser and three players. The box stays open until that game.
- [ ] Account menu for guests
  - Facts: a guest sees Settings, which sends the guest back to the lobby, and empty statistics.
  - Do: hide both for guests. Tests: Vitest for a guest and an account.
- [ ] Android Back button and pop-ups
  - Facts: with a pop-up or the account menu open in the lobby, the Back button of Android leaves the lobby and the pop-up stays open. After a game it shows the old results behind the pop-up.
  - Do: Back closes the open pop-up or menu first. A second Back leaves the page.
  - Tests: Vitest for one and two Back steps, and a check in Chrome in the Android emulator.
- [ ] Small phone fixes on the game screen, with its look unchanged
  - State: the held card stays off the clock at 375x667. The bar and the longer names are open.
  - Do: keep the held card off the turn clock at 375x667, drop the `Your turn: get ready` bar for the active player, and show longer names in the betting and reveal pills. Pull request 579 removed these fixes with the rest of the new layout.
  - Tests: overlap measurement at 375x667 and 390x844 from turn start to reveal.
- [ ] Open phone results on the ranking, show guests the short rules once in the lobby, and use one word for a game everywhere
  - Tests: Vitest for the default tab and the one-time rules.
- [ ] Make Play a full page and the first page after sign in
  - Built: the page, every sign-in route, the logo link, and every fallback link, with the game screen included. Left: a first sign in with the real backend is not checked.
  - Cause: sign in lands on `/playlists`, Play is a small popup in the sidebar, and the empty playlists page shows its own `Join` button, which takes a playlist invite. New players type the game code there.
  - Do: one page with two obvious choices, join with a code and start a lobby. Joining is the most visible. Every sign-in route, the logo link and the fallback links that now go to `/playlists` go there. Rename the playlist `Join` button so it names playlists.
  - Tests: Vitest for both choices, wrong codes and the redirects; a first sign in at 390x844 and 1440x900.
- [ ] Smooth and subtle animations in the whole app. `Mockup first`
  - State: the game screens, landing questions, pages, dialogs, menus, buttons and lobby players are done. Left: a check in Safari.
  - Cause: the questions on the landing page open with no motion. The placed card and a held token wobble without stopping. Game messages slide in and then vanish at once. The revealed card is squeezed flat and overshoots. Most controls use the weak built-in `ease`.
  - Do: one shared strong ease-out curve and durations below 300ms. Questions open and close smoothly, with a method that also works in Safari. A placed card settles once and stays still. Messages leave as smoothly as they arrive. Pages and new lobby players appear with a short rise. Buttons react to a press. Reduced motion removes the movement.
  - Tests: Vitest for the questions with a keyboard and for messages that leave; a check with reduced motion; a recording of the landing page and one game turn.
- [ ] Make every screen work with large text and page zoom. `Mockup first`
  - State: the game screens, results, Play, join, login, sign up, playlists, explore, history, lobby and settings are built for large text and zoom. The players panel, chat, song pop-up and pause screen are checked at 200% zoom. Left: the other dialogs at 200% zoom.
  - Cause: guests who use large text could hardly place a card. Measured in a local game with three players. At 200% zoom the title and the clock cover the timeline card and the card to drag is off screen, on phone and computer. At 150% on a phone the clock covers the timeline label. With text at 160% the DJ buttons run off the right edge and years on cards are cut. In the lobby the button row is cut at 150%.
  - Do: give the title, timeline, guess fields and bottom row their own space, so nothing is placed on top of the timeline. Cards grow with their text and a year never breaks. When space is short, use one compact header row and centre the timeline on the placed card. Other pages scroll.
  - Tests: Playwright checks for overlapping text and controls off screen at 100%, 130%, 150% and 200% zoom and with text at 130% and 160%, on the lobby, turn, placed, watching, DJ, betting and reveal screens, phone and computer; a card dragged and locked in at 200%.
- [ ] Accessibility pass: run a keyboard-only walkthrough of sign-up, playlist creation, lobby, a full game, and results. Provide a keyboard alternative for card drag placement, focus trapping and return in dialogs, live regions for phase changes, countdowns, and results, AA contrast in both themes, reduced-motion support everywhere, and names and roles on icon-only buttons. Add axe checks to the Playwright specs for every route and fix findings. (Release 5)
  - Done: axe checks for every route and the new dialogs, contrast, names, focus return, live announcements, reduced motion, keyboard card placement, and keyboard specs on fixtures.
  - Open: a keyboard-only walkthrough of a full game against a running stack, through betting, reveal and results, and a screen reader pass.
- [ ] Remove the Flutter app, which embeds a YouTube player (A-L4) (Story 60)
  - Where: `mobile/`, `AGENTS.md` stack list, `docs`.
  - Tests: CI passes with no reference to the folder.

## Needs a short answer from the owner

The work starts as soon as the owner answers. Each needs an approved text, mockup or choice.

- [ ] Say on screen how to place a card and how to bet
  - State: computers and the large text screens show the line. The normal phone screen does not.
  - Cause: the placing instruction exists only for screen readers and the tap areas beside the cards are invisible. The betting screen does not say that a tap on the circle spends one token and can win the card.
  - Do: one short line for placing until the first card is placed, and one for betting. Show the card target on the player's own turn. The owner approves the wording.
  - Tests: Vitest for when each line shows and hides.
- [ ] Menu button of the game at the bottom center on phones. Mockup waits for the owner
  - Facts: the button is at the top left and opens a bar at the bottom.
  - Do: put the button in the middle of the bottom row, also on the results page. The bar opens under it and the button becomes the X. The row shows two player pictures and a number. The text "Sitting out" goes away.
  - Tests: Vitest for open, close and Escape; `browsers-game.mjs` on all phone sizes.
- [ ] Use simpler text in the whole app
  - Built: every page outside the game screen, from the approved list. Left: the game screen.
  - Do: short instructions, no questions as headings, no technical words, and one name for each thing. The place to wait is a lobby and the thing to play is a game. The owner approves the list first. Legal pages stay as they are.
  - Tests: update the component tests that read the old text.
- [ ] More playful How to play, with a video first. Mockup first
  - Facts: the pop-up holds only plain text. The owner finds it too plain and boring.
  - Do: the first item is a short tutorial video of a full round. Below it, each step has a picture or a small animation, more color and short text. The song cards in it are the shared card of the game.
  - Video: a recording of the real app with short captions, so it also works without sound. It loads only after a tap. It plays no copyrighted music. The owner approves it before it goes live.
  - Show the same content wherever How to play opens: the menu, the first run, the lobby and the landing page.
  - Tests: Vitest for the order (video, then steps), captions, keyboard use and reduced motion; pictures on a computer and a phone in both themes.
- [ ] Write new text for the landing page. Later, the owner gives the direction first
- [ ] Use calmer proportions in the whole app. `Mockup first`
  - Do: smaller headings and buttons, thinner borders, lighter shadows and straight code boxes. Bungee stays for headings, years and main buttons. The song cards in a game stay exactly as they are in `song-card.tsx`: size, frame and text sizes. The Play page keeps larger text than the other pages.
  - Tests: screenshots at 375x667, 390x844, 1280x720 and 1440x900; tap areas of at least 44px.
- [ ] Owner: choose whether the waveform listens through the microphone when the music plays in the room
  - Facts: in this mode the song plays in YouTube on the phone of the DJ. The app gets no sound, so the bars only move gently.
  - Choice: each player can allow the microphone for the bars. The sound stays on the phone. This needs a permission question and a line in the privacy policy.
- [ ] Make the website wait for the server in a deploy
  - Facts: Vercel puts the website live a few minutes after a merge. A waiting server deploy can come hours later, so new pages can call an old server.
  - Do: start the Vercel production deploy from the workflow after core is updated. Owner: approve this change of the live setup and create the deploy hook.
- [ ] Owner: name two or three songs that showed 2026, so the cause can be confirmed

## Owner: accounts and consoles

Only the owner can do these, because they need an account, a secret or a payment.

- [ ] Owner: set `TOTP_ENCRYPTION_KEY` in production and keep `JWT_SECRET` unchanged until the next start has moved the stored secrets (see `docs/DEV_SETUP.md`)
- [ ] Owner: do the manual steps of finding S-H2, details in the local report
  - Depends on: the S-H2 task.
- [ ] Owner: create the Sentry project for the website and set its values in Vercel. Until then errors on players' phones are not recorded. Then an agent runs the error tracking task in Release 4
- [ ] Owner: check the database plan and compute use in the database console, and read the hosting bill (A-B1, A-H1). Then decide whether the move to Hetzner still happens. If it does, finish it before the public launch. Check current server prices in the provider console
- [ ] Owner: email deliverability for the sending domain used by Resend (verification and password reset mail): publish SPF, DKIM and a DMARC policy at the DNS provider, then send test mail to Gmail, Outlook and iCloud accounts and confirm it lands in the inbox (Release 2)
- [ ] Owner: after the first run of `security-checks.yml`, make its jobs and the code scanning results check required for `main` in the branch protection settings (Release 3)
- [ ] Owner: turn on Dependabot alerts and Dependabot security updates in the repository settings, so a fix for a new advisory arrives as a pull request (Release 3)
- [ ] Owner: configure Neon storage and compute notifications. Then document the backup export (point-in-time restore window, a scheduled logical dump) in `docs/DEV_SETUP.md` and rehearse restoring both databases into an isolated project; this is the restore test the Release 3 sign-off refers to (Story 8)
- [ ] Owner: add Azure cost anomaly alerts and a $12 shutdown Action Group that stops both Container Apps; the Log Analytics daily cap (0.25 GB, 30-day retention) and the $20 budget with email alerts are in place. An agent can write the script in `scripts/azure` once the Owner confirms what the action group does (Story 7)
  - Depends on: the hosting decision (A-H1) in the audit fixes.

## Owner: production data

These change the live song catalog.

- [ ] Owner: after the deploy, queue the songs again that failed at the reconcile stage
- [ ] Owner: run the whole-catalog recheck in production (the recheck page is at `/admin/songs/recheck`), then bulk accept the proposals that are correct and fix the remaining wrong years from the year audit by hand in the song drawer (Story 55)
- [ ] Owner: merge the 12 known duplicate song pairs in production with `POST /api/admin/songs/{keepId}/merge/{dropId}` (the endpoint exists; the duplicate list is in the admin catalog) (Story 55)
- [ ] Owner: run the per-tier eligible-song count query from PR 318 against the production database and confirm each tier holds enough verified songs (`sitelinks >= 5`) for the game sizes players use; if a tier is short, import more songs (Story 55)

## Owner: checks on real devices and in production

- [ ] Owner: play a real two-device test on real phones. Not covered by the scripts: the real iOS or Android keyboard, a real YouTube open in the app and in YouTube Music, several devices on one network, and the 90 second skip of a disconnected player. Confirm that moving the DJ role to another player when the DJ leaves the game is wanted
- [ ] Owner: two real Chrome windows with system audio, one DJ and one listener who never joined voice, over the course of a whole game, and report the result; an attempt from Firefox and Safari confirms they are shown the cannot-share warning (Story 57)
- [ ] Owner: Cloudflare TURN check. Both credentials are set on core; connect two devices on different networks with forced relay and confirm voice and the song stream still arrive. Add backend integration coverage if the HTTP-boundary tests leave gaps. (Story 57)
- [ ] Owner: confirm password-reset email arrives in production from the real sender domain (Google login, signup, verification, login, and the Resend domain and sender are working) (Story 7)
- [ ] Owner: production two-device acceptance of login, import, a full game, reconnect, voice, DJ audio, and results; do it after the audio check merges (Story 7)
- [ ] Owner: after the keep-awake deploy, confirm on production with core at 0 minimum replicas that a queue of about 100 songs finishes with no page open, and that core scales back to 0 afterwards (Story 7)

## Blocked by a task above

Each starts after the task that it names. Alerts and error tracking wait for the Sentry project and the hosting decision.

- [ ] Error tracking verified end to end for the frontend, core, and AI: release tagging, source maps uploaded for the frontend, personal data scrubbing (no default PII, no tokens, no chat text), sampling rates, and one alert rule per service. Test by triggering one error per service in a non-production environment. (Release 4)
  - Done: release tagging, scrubbing, sampling, and frontend source map upload in code. Core and AI errors reach a local stand-in ingest in tests, and a browser error was checked the same way by hand. Core now reports handled 500 errors.
  - Open: set `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, and `SENTRY_PROJECT` on Vercel, trigger one error per service against real non-production Sentry projects, check the release and the readable stack, and create the alert rules.
- [ ] Alert rules and an uptime monitor: define alerts for 5xx rate, p95 latency, core or AI container restarts, database connection failures, a stalled pipeline stage, YouTube quota near the daily limit, and LLM spend, plus external uptime checks for the site, the API health endpoint, and a WebSocket connect. Notifications go to the email address on the existing Grafana Cloud and Sentry accounts (`DECISIONS.md`, 2026-12-16). Configure the rules as code or document them in `docs/ARCHITECTURE.md`. (Release 4)
  - Done: the specifications are in `docs/ARCHITECTURE.md`, "Alerts and uptime checks", and core logs a line for a YouTube quota hold and an expired stage lease.
  - Open: create the Azure Monitor, Grafana, and Sentry rules and the uptime checks, approve the Azure alert cost, confirm that Grafana can alert on the latency query, and see one notification arrive.
- [ ] Add the uniqueness constraints once the duplicates are merged: a unique index on `songs(youtube_id)` and a partial unique index on `pending_imports(youtube_id)` for rows still pending or processing, in a new Flyway migration after V59 (Story 55)
  - Where: `backend/src/main/resources/db/migration`, `PendingImportStatus`, `SongCatalogService`, the import services that catch constraint violations.
  - Done when: the migration applies on a database with no duplicates, a concurrent double insert fails with a handled conflict instead of a 500, and an integration test proves that cleanup keeps playlist and alternate-ID links and that the indexes reject concurrent duplicates.
  - Depends on: the Owner merge task above, since the migration fails on a database that still has duplicate pairs.
- [ ] Owner: cost-control test, running the alerts and shutdown against an isolated resource group (Story 7)
- [ ] Catalog readiness: a launch needs enough verified songs for new groups. Set the target per tier (for example 300 songs each at Easy, Medium and Hard) with the Owner, import and verify until the counts are met, accept the proposed years, and check that the Explore page has at least a handful of good public playlists. Owner: curate the starter playlists. Depends on: the Catalog accuracy section. (Release 6)
- [ ] Rollback plan in `docs/RUNBOOK.md`: how to return core and AI to the previous Azure Container Apps revision, how to promote the previous Vercel deployment, why Flyway migrations are forward-only and the rule that a migration shipped in the launch release must be backward compatible with the previous app version, a database backup taken immediately before launch, and who decides to roll back. Rehearse the backend and frontend rollback once in the isolated environment. Depends on: the hosting decision in the audit fixes, which changes where the backend runs. (Release 6)
  - Done: the plan is in `docs/RUNBOOK.md`. Open: rehearse the backend and frontend rollback once, and take the database dump before launch.
- [ ] Owner: backups and restore are tracked under Story 8 (the Neon export and isolated restore rehearsal); sign off here that the restore worked and the recovery targets are acceptable before launch (Release 3)
- [ ] Incident runbook `docs/RUNBOOK.md`: restart a service, roll back a deploy, pause the pipeline, rotate each secret, restore a database, disable registration, and where each dashboard lives. Depends on: the tasks above and the rollback task in Release 6. (Release 4)
  - Done: `docs/RUNBOOK.md` is written. Open: check its steps during the rollback and restore rehearsals, and finish the alert task.
- [ ] Launch-day watch: a short written plan for the first 48 hours (who watches which dashboard, alert thresholds, the registration switch, where feedback arrives) added to the runbook. Owner: staff the watch. (Release 6)
  - Done: the 48 hour plan is in `docs/RUNBOOK.md`. Open: the owner confirms the thresholds and who watches, after the alerts exist.
- [ ] Pre-launch checklist `docs/launch/checklist.md`: one line for every task in Releases 1 to 5 with its proof (page URL, test name, or console screenshot), the production smoke test (health, HTTPS API, WSS, login, import, full two-device game with voice and DJ audio, results), a mobile check of the landing page, and a final read-through of the legal pages. Depends on: all other tasks above. (Release 6)
  - Done: `docs/launch/checklist.md` lists every Release 1 to 5 task with its state and proof. Open: the lines marked Open there, the production smoke test, the phone check, and the legal read-through.
- [ ] LinkedIn post and launch copy: draft the post, a short announcement for other channels, and a one-paragraph project description in `docs/launch/announcement.md`, in the plain style of the repo. Owner: edit and publish. Depends on: the marketing assets task. (Release 6)
  - Done: drafts are in `docs/launch/announcement.md` and the marketing assets are ready. Open: the owner edits and publishes.
- [ ] Owner: confirm the launch date and that the production environment is the one being announced (Release 6)

## Deferred

No work starts here before the named moment.

- [ ] Remove the `GHSA-j78m-9g88-c867` exception: upgrade `jjwt` to a fixed release, delete the entry in `backend/osv-scanner.toml` and run the security checks. If no fixed release exists by 2027-02-01, confirm that core still has no decryption key and move the expiry date. (Release 3)
- [ ] Owner: after launch, review the feedback channel and the issue templates in `.github/ISSUE_TEMPLATE` and decide what goes into the next roadmap round (Release 6)
- [ ] Owner: after launch, decide the platforms and toolkit for native apps. The Flutter app in `mobile/` is approved for removal (A-L4) (Story 60)
- [ ] Give native clients token responses and refresh by body or header, and skip CSRF only for requests that authenticate by header alone (Story 60)
  - Where: core `controller/AuthController`, `config/SecurityConfig`.
  - Depends on: the per device refresh token task (A-M7).
  - Tests: both client types, and that a cookie request without a CSRF token is still refused.
- [ ] Add stable error codes, an API version and a minimum app version (Story 60)
  - Where: core error handling and controllers, `docs/SYSTEM_REFERENCE.md`.
  - Tests: contract tests for the codes and the version answer.
- [ ] Owner: create the store and push accounts, and decide on Google and Apple sign-in for the apps (Story 60)
- [ ] Add ID token sign-in and push notifications, then build the first app screens (join, controller, playlists, add song) (Story 60)
  - Where: core `security`, a new app folder.
  - Depends on: the Owner tasks in this section, the token task and the error code task.
  - Tests: sign-in and notification integration tests and the app's own tests.
- [ ] Confirm event fields against current code. `AnalyticsEventRecorder` and the eight `AnalyticsEventType` values (session start and end, login, failed login, playlist created, song submitted, rate limit exceeded, report submitted) exist, but only abuse-visibility stubs call them; list for each type where it must be written and which fields it carries (Story 34)
- [ ] Implement approved event writes, replace abuse-event stubs, and build internal aggregates/repeated-abuse visibility (Story 34)
- [ ] Define and implement the reviewed notice or consent behavior (Story 34)
- [ ] Integration tests: event records and dashboard/query aggregates (Story 34)
- [ ] Story 30: after enough real research data exists, train personalized difficulty, schedule retraining, and monitor against the shipped aggregate baseline; test held-out predictions and retraining/staleness detection
- [ ] Story 41: tune source-match confidence using real submissions and route uncertain cases to manual review without rejecting niche tracks; define classifier/review tests with the approved thresholds
- [ ] Story 24: add a gather-boundary per-source timeout and unit tests when the latency budget requires it; request-level timeouts already exist
- [ ] Define curated metadata evidence fields, provenance, retention/refresh, access, and a Ready story with persistence/access/retention tests before populating metadataRaw
- [ ] Optional: removed-item exit motion beyond voice departure, with reduced-motion tests
