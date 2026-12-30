# ARCHIVE.md: Completed Stories

Stories move here from [PROJECT_STATE.md](PROJECT_STATE.md) once their status reaches Implemented and every task under them in [TASKS.md](TASKS.md) is checked off. Kept for history, not read during normal sessions.

## Story 1: User authentication with refresh tokens

Area: Backend. JWT-based authentication with refresh tokens, plus OAuth2 login, in `AuthController`, `AuthResult`, and `AuthResponse`. Predates `TASKS.md` tracking, no original task breakdown exists to archive alongside it.

## Story 2: Playlist creation and management

Area: Backend. Playlist CRUD and invite-link joining in `PlaylistController`, backed by `Playlist`, `PlaylistDetailDTO`, and `PlaylistSummaryDTO`. Predates `TASKS.md` tracking.

## Story 3: Song submission and CRUD

Area: Backend. Playlist-scoped song submission and editing in `PlaylistController`, backed by `Song`, `CreateSongRequest`, and `UpdateSongRequest`. Predates `TASKS.md` tracking.

## Story 4: Multi-source metadata pipeline synthesized by an LLM

Area: Backend / AI. Originally implemented in the core service, later moved to the AI microservice by story 6's two-service split below. Predates `TASKS.md` tracking.

## Story 5: Printable PDF/QR card generation

Area: Backend. PDF and QR export in `ExportController` and `CardGenerator`. Predates `TASKS.md` tracking.

## Story 6: Two-service split

Area: Infra. Split the backend into a Spring Boot core service and a Python/FastAPI AI microservice (`ai/`). The AI microservice owns the full metadata pipeline: the source integrations (YouTube live; MusicBrainz, Wikipedia, and Genius all paused, see below), prompt construction, and LLM synthesis through OpenAI's structured output mode with Pydantic validation, replacing the previous regex-stripped manual JSON parse. It exposes a single internal endpoint, `POST /metadata/resolve`, gated by a shared secret header (`X-Internal-Api-Key`). The core service's `SongMetadataService` calls that endpoint over a `RestClient`, keeping `SongMetadataController`'s public contract, `GET /api/metadata/song` and the `AiResponse` shape, unchanged. The one-in-flight-request-per-user rate limit stays in the core service. Nine files whose logic moved to the AI microservice were deleted from the core service, along with the Spring AI dependency.

AI microservice:
- [x] Scaffold the FastAPI project structure, with pytest configured
- [x] Port the four metadata source integrations (YouTube Data API, MusicBrainz, Wikipedia, Genius) to Python. Only YouTube makes live calls right now; MusicBrainz, Wikipedia, and Genius all return no result pending a review to confirm each one's API usage is official, legal, and ethical, see the 2026-08 "Pause MusicBrainz, Wikipedia, and Genius" entry in `docs/DECISIONS.md`
- [x] Port `MetadataPromptBuilder`'s prompt-construction logic
- [x] Replace the regex-stripped LLM response parsing with OpenAI's structured output / JSON schema mode and Pydantic model validation
- [x] Add an internal endpoint, `POST /metadata/resolve`, that gathers the available sources and returns the synthesized result
- [x] Add basic tests: prompt building, URL building, response parsing/validation
- [x] Own `OPENAI_API_KEY` and `YOUTUBE_API_KEY` in its own config

Core service:
- [x] Rewrite `SongMetadataService` to call the AI microservice's internal endpoint over HTTP, keeping `SongMetadataController`'s public contract unchanged
- [x] Keep the one-in-flight-request-per-user rate limit in the core service
- [x] Authenticate between the two services with a shared secret header
- [x] Remove the Spring AI dependency
- [x] Delete the files whose logic moved entirely to the AI microservice: `YouTubeMetadataService`, `MusicBrainzService`, `WikipediaService`, `GeniusService`, `MetadataParser`, `MetadataPromptBuilder`, `UrlBuilder`, `HttpUtils`, `FlexibleYearDeserializer`
- [x] Drop `OPENAI_API_KEY` and `YOUTUBE_API_KEY` from the core service's env

Frontend fix (found while confirming these tasks):
- [x] `AddSongForm.tsx`'s `handleGetDetails` now treats a 200 response with `status: "ERROR"` the same as a thrown error

## Audit fixes

A full security and bug audit of the pre-split monolith found 51 findings, batched into reviewable groups below. No story needed, this is fix work on the current codebase, same as any other bug. Each batch is its own PR. Every `// TODO` and `// FIXME` comment found in the backend during the audit gets resolved somewhere in these batches too, either fixed or, where the code was already correct, replaced with a real explanation. None should be left by the time batch 6 is done.

- [x] Batch 1: auth cookie and token security, CSRF, refresh token storage, login and registration enumeration
- [x] Batch 2: OAuth2 hardening plus backend exception handling and logging, insecure deserialization, account linking, missing-photo crash, replace System.out/System.err/IO.println with real SLF4J logging (`@Slf4j` from Lombok, already a dependency), stop leaking internal errors, fix wrong status codes. Also closes out every `// TODO`/`// FIXME` in the backend exception-handling and security code: replaces the generic `RuntimeException` throws with a proper `ConflictException` for already-exists cases and Spring Security's own `AccessDeniedException` for access-denied cases (both then need no custom handler for the 403 case, Spring's `ExceptionTranslationFilter` already does that), fixes the deprecated `DaoAuthenticationProvider` constructor usage in `SecurityConfig`, and replaces the two confused TODOs in `JwtAuthenticationFilter` with a short explanation now that they're understood, both turned out to be correct code.
- [x] Batch 3: backend input validation, injection hardening, and metadata pipeline safety. Adds `@Pattern` validation for `youtubeId` on create and update, makes `MetadataParser`'s fallback return null instead of the raw unvalidated input (closes the last remaining TODO), URL-encodes the YouTube API call, escapes MusicBrainz's Lucene query, makes `FlexibleYearDeserializer` reject malformed years instead of silently corrupting them, strengthens the LLM prompt's framing around untrusted video-description text, and rate-limits `/api/metadata/song` to one in-flight request per user rather than letting one user queue unlimited concurrent slow requests. Release year bounds corrected after review: 1000 instead of an initial 1860 (which was wrong for classical music), and a dynamic not-future check instead of a fixed 2100. Not included: the regex-stripped LLM parsing is left as is, since it gets replaced properly by Pydantic structured output during the story 6 split, fixing it twice isn't worth it.
- [x] Batch 4: export/PDF fixes plus backend dead code and minor correctness. The real bug wasn't that `/export/info` returns the wrong PDF, it already returns the right content, it's that the bare `/export` endpoint is an unused duplicate of it (the frontend only ever calls `/export/info` and `/export/qr`) with a mismatched Swagger summary on top. Removing the dead `/export` endpoint entirely rather than keeping three routes for two behaviors, and fixing the summaries on the two that remain. Also: a size cap on export so a huge playlist can't tie up the server, `@BatchSize` on `Playlist.songs` to fix the N+1 in `UserService`, deleting `UserMapper.updateEntity` since it's dead code that does nothing, simplifying `SongMapper`'s releaseYear check now that batch 3's validation already guarantees it's never actually 0, and removing the no-op `assert` in `SongMetadataService`.
- [x] Batch 5: frontend auth/routing plus forms and data quality. Fixes the dead processQueue so queued requests actually resolve when a token refresh completes. Makes proxy.ts actually redirect unauthenticated visitors instead of always calling next(), and along the way fixes its route list: "/landing" matched nothing real since (landing) is a route group stripped from the URL, the real landing page is "/", and "/forgot-password" was missing entirely. Clears the query cache on logout. Adds real youtubeId, release year, and hex color validation to both song forms, with visible error messages instead of silent failures on submit. Makes the non-functional forgot-password form honest about not being implemented yet instead of silently doing nothing, building a real password-reset flow is a new feature, not a bug fix, out of scope here. Also removes the leftover console.log in AddSongForm.tsx while already in that file, closing out that separately-tracked bug below.
- [x] Batch 6: frontend small bugs and cleanup. Mounts sonner's Toaster, it existed as a component but was never actually rendered anywhere, so toast() calls would have silently done nothing. Uses it to replace the silent failures: login and register's placeholder onError comments, join-playlist's redirect-with-error-query-param that nothing ever read, and data-table's export which never checked response.ok before treating a failed download as a real file. Fixes the export filename collision, info and qr downloads overwrote each other. Fixes RedirectHandler not URI-encoding the error param it pushes into a URL string. Removes the dead "Account" menu item, there's no account page to link it to, building one is a feature not a bug fix. Fixes site-header initializing color state from the title prop. Fixes the join-playlist effect's dependency array and adds a guard against double-firing under StrictMode. Removes both dead rewrites from next.config.ts, /backend and /login/oauth2, neither is used anywhere, the whole OAuth2 flow goes straight to the backend domain and never touches these frontend paths, and drops /backend from proxy.ts's route list to match.

## Dependency upgrades

No story required for these. Each upgrade is its own `chore` branch.

- [x] Backend: Spring Boot 3.5.10 → 4.1.1 (3.5.x reached OSS end of life 2026-06-30): bump `spring-boot-starter-parent`, `spring-ai.version` (Spring AI 2.0.x), and `springdoc-openapi-starter-webmvc-ui` (3.0.x); swap `jjwt-jackson` for `jjwt-gson` since jjwt doesn't support Jackson 3 yet; migrate the ten files that import Jackson directly from `com.fasterxml.jackson.*` to the Jackson 3 `tools.jackson.*` API; confirm the Spring Security 7 OAuth2 client property namespace still resolves. Also renamed the two starters Boot 4 deprecated (`spring-boot-starter-oauth2-client`, `spring-boot-starter-web`), updated `BackendApplication`'s `SecurityAutoConfiguration` import for Boot 4's autoconfigure package split, and adjusted a Spring AI 2.0 `ChatClient.options()` call to its new builder-accepting signature. The OAuth2 client property namespace is unchanged in Boot 4, confirmed against Spring Boot's own configuration changelog, only the starter artifact id was renamed.
- [x] Frontend: Next.js 16.1.6 → 16.3.2, plus minor/patch bumps across `@hookform/resolvers`, `@tabler/icons-react`, `@tanstack/react-query`, `axios`, `lucide-react` (0.x → 1.x), `radix-ui`, `react-hook-form`, `sonner`, `tailwind-merge`, and `zod`. `@tanstack/react-table` stayed pinned to 8.21.3 (v9 still in beta as of mid-2026), `recharts` stayed on 2.15.4 (its only importer is unused shadcn scaffolding).
- [x] Re-check other frontend deps against current versions, done as part of the Next.js upgrade above.
- [x] Full build and test pass on both services after upgrading, before moving on. `mvnw.cmd clean package -DskipTests` and `npm run build && npm run lint` both pass clean on the final merged `dev`.

## Pre-split polish

No story required, this is fix/chore work. Goal: the base game goes from working-but-buggy to fully polished before the two-service split (story 6) starts, so the split has a solid baseline to carry over instead of carrying bugs into two codebases. Each item is its own branch unless noted.

- [x] Fix all frontend lint errors and warnings (`npm run lint`), done as part of the Next.js upgrade.
- [x] Eliminate all backend build warnings, confirmed clean as part of the Spring Boot 4 upgrade and the Maven wrapper bump to 3.9.16 (see the dependency-cleanup entry below). What remains is JVM startup noise from Maven's own jansi library and from Lombok's use of `sun.misc.Unsafe` (projectlombok/lombok#4046, open upstream as of JDK 25), neither of which comes from this project's code or has a released fix yet.
- [x] Eliminate all frontend build warnings, confirmed clean as part of the Next.js upgrade.
- [x] Remove unused dependencies and unused imports flagged across the frontend and backend, confirmed with the project owner before removal. Frontend: `@dnd-kit/*` (4 packages, unused), `recharts` and `vaul` (each only used by a dead shadcn scaffold component, both removed together). Backend: 5 files had unused imports; while in the metadata pipeline files, also caught and fixed `JsonNode.asText()`/`asText(String)` calls left over from the Jackson 3 migration, deprecated in favor of `asString()`/`asString(String)`, which the compiler only flags as a warning when deprecation warnings are shown explicitly.
- [x] Hands-on QA pass through the full game flow (auth, playlist CRUD, song submission, export, multi-user playlist collaboration) to find bugs, rough edges, and incomplete features. Session play isn't in scope yet, story 9-13's realtime/DJ features are still `Needs Definition`. Findings logged as a batch below, same pattern as the audit fixes above.
- [x] Fix everything found in the QA pass: 5 real bugs (playlist rename/color-change validation, join-playlist stuck redirect, touch-device-invisible rename button, misleading empty-search message), plus silent-failure toasts added to the first fix.
- [x] Remove comments that just restate the code they sit on, across backend and frontend. Found in `CardGenerator.java` and `layout.tsx`/`components/shadcn/sidebar.tsx`; the rest of the codebase's comments already explain non-obvious reasoning rather than restating code.

## Bugs and minor fixes

No story required for these. Fix on a `fix` or `chore` branch.

- [x] Remove leftover `console.log` in `AddSongForm.tsx` (done as part of batch 5)
- [x] Fix `docker-compose.yml`'s Postgres volume mount for the `postgres:18-alpine` image, which crash-looped on every start under the old pre-18 mount path
- [x] Fix `UpdatePlaylistRequest` requiring both `name` and `color` as `@NotBlank`, breaking both the playlist rename and color-change features (found during the QA pass, see below). Also adds error toasts to both, previously silent failures.
- [x] Fix the join-playlist page (`/playlists/join/[inviteCode]`) getting stuck on "Joining playlist..." forever: the join mutation's per-call `onSuccess`/`onError` callbacks never fired regardless of whether the join actually succeeded or failed server-side, confirmed with direct logging inside them. Switched to `mutateAsync` with `.then()`/`.catch()`, which resolves reliably.
- [x] Make the playlist rename button visible without hovering; `opacity-0 group-hover/title:opacity-100` left it permanently invisible on touch devices, which have no hover state.
- [x] Give the song table a distinct "no search results" message instead of reusing "No songs in this playlist yet." when a search just has no matches.

## Session tooling

No story required for these. Chore branch.

- [x] Write a script that moves fully-checked-off `TASKS.md` sections into `ARCHIVE.md`, so the session-end habit in `CLAUDE.md` doesn't depend on remembering to do it by hand. For a `## Story N — ...` section, only archive it once `PROJECT_STATE.md` also has that story's status as `Implemented`, and remove its row there too. Update `CLAUDE.md`'s session-end habit to point at running the script.

## Local dev tooling

No story required for these. Chore branch.

- [x] Add a root `Makefile` with a `dev` target that starts the local Postgres container, the core service, the AI microservice, and the frontend with one command, `make dev`. Extend it with the TURN server once story 12 (voice chat) adds one.

## Docs cleanup

No story required for these. Docs branch.

- [x] Replace the em dash in every doc file's H1 title (`# FILE.md — Description`) and in `TASKS.md`'s `## Story N — Name` headings with a colon, the writing-style rule against em dashes applies to every markdown file in the repo and these headers are the only place it had slipped through.

## Backlog audit against the real codebase

Every story below with draft tasks was drafted in a large batch from a single early codebase-mapping pass, then refined through design conversation, not re-verified individually against live code the way stories 10, 11, and 39 originally were before going Ready. This audit goes through each one, checkbox by checkbox, confirms it against the current code, fixes anything wrong or missing, and only then flips the story to Ready in `PROJECT_STATE.md`.

- [x] Story 9
- [x] Story 12
- [x] Story 13
- [x] Story 14
- [x] Story 15
- [x] Story 16
- [x] Story 17
- [x] Story 19
- [x] Story 22
- [x] Story 23
- [x] Story 24
- [x] Story 25
- [x] Story 26
- [x] Story 27
- [x] Story 30
- [x] Story 32
- [x] Story 33
- [x] Story 34
- [x] Story 35
- [x] Story 36
- [x] Story 37
- [x] Story 38

## Dropped and consolidated stories

- **Story 26: Cache metadata pipeline results by artist/title or YouTube ID.** Dropped after scope review because the exact-ID lookup and pgvector reuse covered its intended value. The completed scope-review tasks are retained below under Dropped story 26.

Stories dropped outright, or folded into another story's tasks rather than kept as their own, removed from `PROJECT_STATE.md`'s active table. Kept here for the reasoning behind each, not for further action.

- **Story 19: Admin bulk song import.** Consolidated into story 40, which redefines bulk import as two separate paths (a slow admin backlog queue, and immediate on-the-spot resolution for any user) rather than one CSV/JSON endpoint. The `ADMIN` role and access-check prerequisite story 19 identified (`User.role` only had a `USER` value, no admin-only access check existed anywhere) still applies to story 40's admin-only backlog endpoints.
- **Story 21: Auto-generated featured playlists.** Its theme-request generation was briefly absorbed into story 30, then dropped there too once story 30 was cut down to two modes, Difficulty-Based and Custom, see the 2026-09 `DECISIONS.md` entry. No on-the-spot themed generation is planned.
- **Story 29: Content-based song recommender.** No viable audio-feature data source found. AcousticBrainz, the obvious free option, shut down its live API and submission pipeline in February 2022; only a frozen dataset remains, dated June 2022, with coverage skewed toward mainstream music already analyzed before the shutdown, exactly the opposite of the niche/underground coverage this project cares about. Self-hosting Essentia (the toolkit AcousticBrainz itself used) would work on any song, but needs the actual audio file, and the only way to get that for a YouTube-sourced song is unofficial downloading, which violates `CLAUDE.md`'s non-negotiable official-APIs-only rule and the DJ-link-out architecture built specifically to avoid touching YouTube's media stream. Paid catalog APIs (Apple Music at $99/year, various smaller commercial ones) are real ongoing cost for a nice-to-have feature and still don't reliably cover niche YouTube-only tracks. Dropped rather than left blocked indefinitely.
- **Story 31: "Similar songs" via text embeddings.** The only version of "similar songs" worth building is audio-based (how a song actually sounds), not text-based (which mostly just catches same-artist or similarly-worded matches). See story 29 above for why the audio-based version doesn't have a viable data source either.
- **Story 32: Periodic LLM-as-judge catalog audit.** Redundant once story 18/40's two-tier verification pipeline was decided: every song already gets verified on submission, and a fast-tier answer gets re-verified through the patient tier afterward, so a separate scheduled audit pass over the whole catalog duplicates that coverage. A manual, admin-triggered version, run on demand rather than on a schedule, isn't ruled out, but isn't a defined feature.

- **Story 30 (rest): Personalized difficulty.** Dropped on 2026-12-30, see `DECISIONS.md`. Generated sets with shared difficulty levels are live and stay. The original task is under "Tasks dropped on 2026-12-30".
- **Story 41 (rest): Source-match confidence tuning.** Dropped on 2026-12-30. The built submission checks stay.
- **Story 60: Native mobile apps.** Dropped on 2026-12-30. The removal of the Flutter app stays a task.

## Chore: Backlog refinement from the project owner's specification

A written specification from the project owner added new cross-cutting architecture stories, corrected several existing stories, and called for a documentation cleanup pass. Split across separate branches below since it touches unrelated parts of the backlog; each is checked off once its PR merges.

- [x] Cross-cutting: new stories for the database split (42), metadata minimization (43), and test user infrastructure (44); the access-token reissuance bug fix; a rate-limit stress-testing task on story 27; a legal-page scope clarification on story 37
- [x] Story 9: DJ-controlled reveal flow, audio cutoff sequence, audio-sharing UI warning, and its missing test tasks
- [x] Stories 10 and 11: dedupe the active/non-active player token and leaderboard tasks, add story 11's telemetry requirement
- [x] Stories 24 and 25: full task rewrite against current rate limits, architecture, and decisions
- [x] Stories 26, 30, and 40: caching-layer scope review, playlist-selection cut down to two modes, dedup pipeline's exact-match linking decided
- [x] Backlog cleanup: remove dropped/consolidated stories from the active tables, audit for conflicting decisions across docs
- [x] Implementation roadmap document, explicit sequential order for remaining stories
- [x] Structured system docs: API contracts, entity model, state diagrams
- [x] Frontend content specifications, independent of story 28's visual design

## Chore: Documentation consistency audit

A full pass across every file in `docs/` (`VISION.md`, `ARCHITECTURE.md`, `GAME_DESIGN.md`, `PROJECT_STATE.md`, `TASKS.md`, `ROADMAP.md`, `SYSTEM_REFERENCE.md`, `FRONTEND_CONTENT.md`, `DECISIONS.md`, `ARCHIVE.md`), cross-referencing every story against its own decisions and against the others, to catch drift between a decision being made and every doc that restates it actually getting updated. No story required, this is docs-only fix work.

- [x] `ARCHITECTURE.md`'s DJ playback section still described the superseded DJ-controls-the-round's-flow mechanism (pause/play/close/end-turn/manual reveal over WebSocket), not the later "DJ holds no in-app round controls; reveal and turn advance run automatically" decision (`DECISIONS.md`). Updated to match
- [x] `TASKS.md` story 9's preamble and task list assigned DJ-only round-flow-control tasks and tests (manual reveal, pause/play/close/end-turn) superseded by the same later decision; preamble rewritten, stale tasks/tests dropped, keeping only what the DJ view actually still does (the link-out action itself, gated to the DJ role)
- [x] Story 10 had no explicit task for the automatic reveal step `GAME_DESIGN.md` and `ARCHITECTURE.md`'s data flow both describe (artist/title/year broadcast once the betting window closes, no DJ or player trigger); added, plus a matching test
- [x] `ARCHITECTURE.md`'s AI microservice source list (`YouTube, MusicBrainz, Discogs, Wikidata`) was missing Wikipedia, added as a fourth source by the 2026-09 "Metadata pipeline final shape" `DECISIONS.md` entry
- [x] `ARCHITECTURE.md`'s "What's built" bullet described MusicBrainz, Wikipedia, and Genius as "paused pending an API compliance and cost review"; that review finished (`DECISIONS.md`'s 2026-08/09 source-set entries): Genius is dropped for good, MusicBrainz and Wikipedia are kept sources still needing their stub replaced with a real implementation. Bullet updated to say so
- [x] `ARCHITECTURE.md`'s "Not yet built" list named "scheduled re-verification" and "auto-generated featured playlists", both dropped stories (32 and 21). Removed both
- [x] `ARCHITECTURE.md`'s Song and playlist database section called the release-year field shape and multi-artist storage "undecided"; both were resolved by 2026-09 `DECISIONS.md` entries and `PROJECT_STATE.md`'s resolved questions already reflect it. Section now states the decided shape instead of pointing at an open question that no longer exists
- [x] `SYSTEM_REFERENCE.md`'s entity model section referenced "stories 19/40" and "stories 44 and 19/40" for the `ADMIN` role; story 19 is consolidated into story 40 and no longer an active story (`ARCHIVE.md`). Now points at story 40 alone
- [x] `TASKS.md` story 44's own text had the same stale "story 19/40" phrasing in two places; fixed to story 40 alone
- [x] `TASKS.md` story 41 had a completed, checked-off decision (a flagged injection attempt writes an abuse-visibility event) with no corresponding `DECISIONS.md` entry; logged
- [x] `PROJECT_STATE.md` listed story 46 as `Needs Definition` even though its own `TASKS.md` section opens with "Checked against real code", cites specific real code (`Playlist.users`, `UserController`'s join endpoint), and states no blocking dependency, only a coordination note with story 15; every other story with that same "checked, not blocked" shape is marked `Ready`. Promoted
- [x] `GAME_DESIGN.md`'s "Planned game modes" section (Decade Challenge, Genre Round, Underground Mode, Speed Round) had no story anywhere in the backlog, and Genre Round in particular is the same idea as the theme-based generation the 2026-09 "Story 30 cut to two top-level modes" `DECISIONS.md` entry explicitly dropped ("no on-the-spot themed generation is planned"). Section reframed to read as unscoped future ideas, not a contradicted claim of planned scope

## Story 20: LLM client infrastructure for the metadata pipeline

Checked against real code: `ai/app/clients/openai_client.py` is the only LLM client, a module-level `OpenAI` singleton, no other client exists. Greenlit to build (`DECISIONS.md`): the spike's validated model choice, gpt-5-nano for reconciliation and DeepSeek-V4-Flash for Wikipedia extraction, goes into production rather than staying validated-but-unbuilt. gpt-5-nano needs no new client, the existing `openai_client.py` already calls OpenAI by model name; DeepSeek-V4-Flash is hosted on DeepInfra, a different provider, so this story's actual remaining scope is narrow: add that one client. Not blocked on anything, this is infrastructure with no dependency on the Song schema; in practice it lands together with or just ahead of story 18, its first real caller.

- [x] Add a DeepInfra (OpenAI-compatible) LLM client to `ai/app/clients/`, copy and adapt the validated request-building and error-handling logic in `ai/spikes/openai_compatible_spike.py`: temperature 0.0 for structured-output calls (confirmed live to remove run-to-run answer variance on close reconciliation calls), a 90-second request timeout (the real fix for the Nemotron-hang bug the spike found), and the `response_format` JSON-schema-mode-with-forced-tool-calling-fallback pattern. The client itself (`deepinfra_client.py`) stays a thin `OpenAI` singleton matching `openai_client.py`'s own shape; the structured-output call logic, generic over the caller's own Pydantic response model, lives in `llm.py` alongside the existing `synthesize` function
- [x] Wire DeepSeek-V4-Flash as the model this client calls, the extraction model story 18's Wikipedia-reading step depends on
- [x] Add the DeepInfra API key to AI service config (`config.py`), following the existing `openai_api_key` pattern
- [x] Drop every other shortlisted candidate (Groq, llama.cpp, AWS Bedrock Nova Micro) from further production consideration, none beat gpt-5-nano/DeepSeek-V4-Flash on the actual reconciliation/extraction tasks this pipeline needs; kept only as documented spike results in `ai/spikes/`, not carried into the microservice

Tests:
- [x] Unit tests for the DeepInfra client's request building and response parsing, mirroring `youtube.py`'s existing test pattern
- [x] Unit test for the client's timeout behavior: a hung request fails after 90 seconds rather than blocking the pipeline indefinitely
- [x] Unit test confirming structured output validates correctly against a Pydantic schema for both the extraction and reconciliation call shapes

## Story 23: Song schema reconciliation

Checked against real code and `ARCHITECTURE.md`'s target shape (line 36): `Song` today has a single `releaseYear` int, a single `songTag` enum, a single `artist` string, and no `verificationStatus`, `confidence`, or `metadataRaw` fields. No migration tool exists yet, schema changes today happen only through Hibernate's `ddl-auto=update`; this story introduces Flyway rather than add another layer of auto-DDL.

Release year is one mutable field plus `verificationStatus`, decided, not `submittedYear`/`verifiedYear` as two separate fields: once verified, the year doesn't change except through the same review process that verified it, matching story 18's lock rule and the report/re-verification design under discussion.

Multiple artists: decided. A song's artists are an ordered list, each entry tagged `MAIN` or `FEATURED`; a song can have more than one `MAIN` artist (a joint credit like "Queen & David Bowie" has two, neither featured), plus any number of `FEATURED` ones. The role tag is a display concern only, a physical card prints the main artist(s) then "featuring" the featured ones, guessing and scoring treat every artist on the list identically, naming any single one correctly is enough (story 10).

Title cleaning changes as a result, superseding the AI microservice's current `prompt.py` rule that keeps a `(feat. X)` clause in the title text: that clause is stripped out instead, its artist extracted into the structured list. Only a remix, cover, or mashup clause survives in the title text, and each of those creates its own separate `Song` row entirely, its own artist list and release year, not a variant of the original; story 16's pgvector duplicate check must not treat a remix/cover/mashup as a near-duplicate of the original it's based on.

- [x] Introduce Flyway as the schema migration tool. `ddl-auto` moves to `validate`; `baseline-on-migrate`/`baseline-version=1` let the existing Supabase instance adopt the reconstructed baseline without re-running it, a fresh database runs it for real. Note for anyone touching Flyway again on this Spring Boot version: `flyway-core` alone does not trigger Spring Boot's autoconfiguration, that needs the separate `spring-boot-flyway` dependency too, confirmed live after it silently never ran without it
- [x] Add a `verificationStatus` field: `UNVERIFIED` (default), `VERIFIED` (locked, matches story 18's lock rule), `NEEDS_REVIEW` (an LLM-reconciled year, not locked), and `MANUAL_ENTRY` (a human-entered year for a song no source had any data on, the least-trusted tier, distinct from the other three)
- [x] Replace the single `artist` string with an ordered `SongArtist` list (song, artist name, role: `MAIN`/`FEATURED`), supporting more than one `MAIN` entry. No featured-artist extraction pipeline exists yet (that's a later story), so `CreateSongRequest`/`UpdateSongRequest` still accept one submitted artist name; the mapper wraps it as a single `MAIN` entry, ready for the list to actually grow once extraction exists
- [x] Update the AI microservice's title-cleaning prompt (`prompt.py`): stop keeping `(feat. X)`/`(ft. X)` clauses in the title, extract them into the artist list instead; keep remix/cover/mashup clauses in the title, and treat each as its own distinct submission rather than a variant of the original song
- [x] Persist `confidence` on `Song`, depends on the `SongMetadataResponse` fix in this file's Bug fixes section existing first
- [x] Persist `metadataRaw`, the full pipeline output, for auditability
- [x] Replace the single `songTag` enum with a multi-value `tags` relation, and update `SongMapper`'s default-to-`NONE` behavior in `toDTO`/`toEntity`, which won't map cleanly onto "no tags" vs. a tag literally named `NONE` once it's a collection. `SongTag` drops the `NONE` constant entirely, an empty collection is how "no tags" is represented now
- [x] Data migration for existing rows: default `verificationStatus`
- [x] Update `SongDTO`, `CreateSongRequest`, `UpdateSongRequest`, `SongMapper`, and regenerate the frontend's orval client and song forms for the new shape. The frontend model files are hand-written to match the new backend shape, not regenerated for real: this sandbox's JDK can't open the loopback socket `java.net.http.HttpClient` needs, which blocks the backend from starting here at all (the AI-service and OAuth2 RestClient beans both hit it), so there's no live `/v3/api-docs` to run `orval` against. Needs a real `npm run api:gen` on a machine where the backend can start, to confirm these match exactly
- [x] Gate the song-edit endpoint and the frontend edit action by `verificationStatus`, decided during story 28's design pass: only `MANUAL_ENTRY` songs stay editable; `VERIFIED` and `NEEDS_REVIEW` songs lose the edit action entirely, editing verified or LLM-reconciled data by hand undermines the trust tiers the pipeline already established. `VERIFIED`/`NEEDS_REVIEW` keep only the report action (and, `NEEDS_REVIEW` specifically, story 17's thumbs-up once it ships); a non-`MANUAL_ENTRY` edit attempt is rejected server-side, not just hidden client-side. `UNVERIFIED` stays editable too, alongside `MANUAL_ENTRY`: it's every song's actual status today since no pipeline exists yet to move it anywhere else, and it hasn't been through any pipeline step whose trust tier hand-editing would undermine

Tests:
- [x] Unit tests for the data migration: `verificationStatus` defaulted correctly for existing rows, plus the legacy artist string and tag both carrying forward correctly into the new tables (`SongSchemaMigrationTest`, run against a real Postgres via Testcontainers)
- [x] Integration test: existing API responses (`SongDTO`) don't break for rows migrated from the old shape (`SongApiCompatibilityAfterMigrationTest`); a separate test (`FlywayAutoConfigurationRunsOnStartupTest`) confirms Spring Boot's own Flyway bean, not just the Java API called directly, actually migrates a fresh database on startup
- [x] Unit tests for the edit-access gate: a `MANUAL_ENTRY` or `UNVERIFIED` song accepts an edit, `VERIFIED` and `NEEDS_REVIEW` reject one server-side regardless of frontend state (`PlaylistServiceTest`)

## Story 15: Song/playlist relational fix

Checked against real code: `Song.playlist` is a required singular `@ManyToOne`, one song belongs to exactly one playlist today. Touches the same table as story 23; sequencing or combining the two migrations avoids two separate schema changes to `Song`.

- [x] Introduce a join table between `Song` and `Playlist`, replacing the singular `@ManyToOne playlist` on `Song`
- [x] Rewrite `Playlist.songs`'s `@OneToMany(mappedBy = "playlist", cascade = CascadeType.ALL, orphanRemoval = true)` relation and its `addSong`/`removeSong` helpers, both of which assume the singular back-reference (`song.setPlaylist(this)`/`song.setPlaylist(null)`) that a join table removes
- [x] Migrate existing data: each song's current single playlist link becomes one row in the new join table
- [x] Update `PlaylistService`'s `checkSongBelongsToPlaylist`, which currently assumes one song belongs to exactly one playlist; `checkPlaylistAccess` doesn't need changing, it checks playlist-user membership and doesn't touch the song relation
- [x] Decide song deletion semantics once a song isn't playlist-exclusive: does removing a song from one playlist delete it outright, or only unlink it? `PlaylistController`'s current delete-song endpoint, via `Playlist.removeSong` and `orphanRemoval = true`, does a real delete today. Decided: always unlink, never delete the song itself, a song is independent of any playlist it belongs to, see `DECISIONS.md`'s 2026-09 "Song deletion reversed" entry (superseding this same entry's earlier "unlink first, delete only when orphaned everywhere" decision)
- [x] Update `SongDTO`/`PlaylistDetailDTO`, `PlaylistMapper.toDetailDTO` (the code path that assembles a playlist's song list), and the frontend to reflect a song appearing in multiple playlists. Neither DTO ever exposed the singular relation directly, so their shape is unchanged; `PlaylistMapper.toDetailDTO` and the frontend continue to work against `Playlist.getSongs()` as before, now backed by the join table
- [x] Coordinate with story 23 (schema reconciliation), both touch `Song`'s shape. Built directly on top of story 23's `Song` entity rewrite rather than against a stale copy

Tests:
- [x] Unit tests for `checkSongBelongsToPlaylist` against the new many-to-many relation, plus a regression check that `checkPlaylistAccess` is unaffected
- [x] Integration test: migrating existing data preserves each song's original playlist link
- [x] Integration test: a song in multiple playlists behaves correctly for access checks and the decided deletion semantics

## Story 47: Replace SongTag with genre, redraw the printed card, add real paper-size export

Surfaced from `docs/design/source`'s settled mockups (`CardOptions.dc.html`, `SongDetailLight.dc.html`, the submission-flow mockups), which were built before story 23 and predate story 28's implementation phase, so they were never cross-checked against the current schema. Checked against the real code: `SongTag` (`PLAYLIST`/`SPECIAL`/`ANIME`) has no analog anywhere in the mockups; `SongDetailLight.dc.html` instead shows a single genre chip ("Alternative Rock") next to the year and duration, and no mockup shows a manual tag picker at submission, consistent with `genre` being pipeline-populated like `confidence`/`metadataRaw` rather than user-submitted. `CardOptions.dc.html` explicitly settles the printed/timeline card's look: square, one flat color, no gradient, thick border, hard offset shadow, artist/year/title only, no tag triangle or country flag. Separately, `CardGenerator`'s page math was never actually tied to a real paper size: `PAGE_WIDTH`/`PAGE_HEIGHT` are defined as exactly `CARD_SIZE * CARDS_PER_ROW`/`CARD_SIZE * ROWS_PER_PAGE`, so the margin calculation is always zero and the resulting PDF page doesn't correspond to A4, Letter, or any standard paper size.

Backend only. The frontend side, the tag/genre input surface and a still-missing print-settings screen for choosing paper size, is deferred to story 28's implementation phase; no design for that screen exists yet either.

- [x] Delete `SongTag` and the `song_tags` table; add a nullable `genre` string column to `Song` via Flyway, no automatic backfill from the old tags, there's no reliable mapping from `PLAYLIST`/`SPECIAL`/`ANIME` to a real genre
- [x] Remove `genre` from `CreateSongRequest`/`UpdateSongRequest`, it isn't user-submitted, same as `confidence`/`metadataRaw`; expose it read-only on `SongDTO`
- [x] Remove the now-meaningless `GET /api/enums/tags` endpoint and `SongMapper`'s tag-handling code
- [x] Redraw `CardGenerator`'s printed card to match `CardOptions.dc.html`: a single flat color (`gradientColor1`) instead of a two-color gradient, rounded corners, a thick border, a hard offset shadow, artist/year/title only; drop the tag-triangle and country-flag decorations the settled design doesn't show, including the fixed placeholder color a different PR had briefly given the tag triangle in the meantime. Also picks readable dark-versus-light text per card by the fill color's luminance, since a single arbitrary flat color (unlike the old two-stop gradient) can be light enough that fixed white text stops being legible
- [x] Add a `PaperSize` enum (A4, Letter) to the card/QR export endpoints, defaulting to A4; compute each page's actual card grid and margins from the paper's real dimensions at 300 DPI instead of today's fixed, arbitrary grid, for both `CardGenerator` and `QRGenerator`

Tests:
- [x] Unit tests for the `PaperSize`-driven grid math: page dimensions and cards-per-page for both A4 and Letter
- [x] Migration test: existing `song_tags` rows and the column are gone after migrating, `genre` exists and is nullable
- [x] Unit test: `SongMapper.toDTO` maps `genre` straight through; neither `CreateSongRequest` nor `UpdateSongRequest` accepts it

## Story 25: Add Discogs as a metadata source

Rechecked against current code: `ai/app/metadata/sources/musicbrainz.py`, `wikipedia.py`, and `genius.py` are stubs returning empty results, each commented with a reference to the 2026-08 pause decision (`DECISIONS.md`). No `discogs.py` or `wikidata.py` file exists yet. The resolved source set stays MusicBrainz, Discogs, and Wikidata (`PROJECT_STATE.md`), settled through the sourcing spike, not open for reconsideration. This story covers Discogs only; un-stubbing MusicBrainz and building Wikidata are tracked separately under "Spike: MusicBrainz and Wikidata sourcing," now handoff tasks off that spike rather than an open design question.

- [x] Add `ai/app/metadata/sources/discogs.py`, copy and adapt `ai/spikes/discogs_spike.py`'s validated implementation: the search-and-select logic, and the `masterless_release_years` fallback (a release with no linked master still often carries its own correct `year` field directly in the search result, silently discarded without this, a real bug the spike caught live)
- [x] Apply the "check every candidate, take the earliest" rule already used for MusicBrainz: a track can belong to more than one Discogs master (its own standalone-single release and an album it also appears on), each with its own year, trusting whichever master a search result lists first picked a wrong year for a real playlist song during the spike
- [x] Treat Discogs' `year: 0` on its master resource as unknown, not a literal date, a live-confirmed bug the spike caught on a real release ("Titanium")
- [x] Carry over `DiscogsRateLimiter` from the same spike file, live-tracking Discogs' own `X-Discogs-Ratelimit`/`X-Discogs-Ratelimit-Remaining` response headers rather than a fixed guessed rate, matching the adaptive-limiter treatment MusicBrainz's own un-stub task already calls for
- [x] Follow `sources/youtube.py`'s existing pattern (the only currently-live production source) for HTTP client usage, timeout, and broad-exception-to-`UNKNOWN_DEFAULTS` fallback
- [x] Add the Discogs API token to AI service config (`config.py`), following the existing `youtube_api_key`/`openai_api_key` pattern
- [x] Wire Discogs into `_gather_all_metadata` and add a `_append_discogs_data` function in `prompt.py`, matching the existing per-source prompt-section pattern; Discogs only feeds the lock-evaluation and reconciliation steps (story 18), it makes no LLM call of its own
- [x] Confirm Discogs' API terms of use permit this usage, matching the review MusicBrainz and Wikidata already got (`PROJECT_STATE.md`), already reviewed and accepted as part of the source-set decision, not revisited here

Tests:
- [x] Unit tests for `discogs.py`'s request building and response parsing, mirroring `youtube.py`'s existing test pattern
- [x] Unit test for the `masterless_release_years` fallback and the `year: 0`-as-unknown handling, both real bugs the spike found
- [x] Unit test for the fallback behavior on a failed Discogs call
- [x] Unit test for `DiscogsRateLimiter` pacing correctly off live response headers, not a fixed guessed interval

## Story 16: pgvector-based duplicate detection

Checked against real code: no pgvector dependency in `pom.xml`, no vector-DB client or embedding code anywhere in `ai/app`, this is greenfield on both services. Based on `ARCHITECTURE.md`'s RAG/dedup section (line 127-129): normalize `artist + title`, embed, check similarity before running the full pipeline, reuse existing data on a high-confidence match.

- [x] Enable the pgvector Postgres extension (coordinate with story 8/23 if a migration tool lands around the same time)
- [x] Add an embedding step to the AI microservice: normalize `artist + title`, generate an embedding via OpenAI's embeddings API, no embedding client exists in `ai/app` today
- [x] Store embeddings for verified songs
- [x] Add a similarity-check step before the source fetch/LLM synthesis in `metadata/service.py`'s `resolve_metadata`, reuse existing data on a high-confidence match instead of re-running the pipeline
- [x] Decide and document the similarity threshold for "high-confidence match", flagged as still unresolved in `ARCHITECTURE.md`
- [x] Coordinate with story 15 if dedup needs to consider a song already existing under a different playlist relationship

Tests:
- [x] Unit tests for the similarity-check step (mocked embedding client): a high-confidence match reuses existing data, a low-confidence match proceeds to the full pipeline
- [x] Integration test: submitting a near-duplicate song reuses existing verified data instead of re-running the LLM

## Chore: Cross-tool agent instructions

`CLAUDE.md` held every project convention (stack, commands, non-negotiable rules, writing style, code conventions, git workflow, task gate) as a Claude-Code-only file, unreadable by any other agentic coding tool used on this project. `AGENTS.md`, the cross-tool convention read natively by Codex, Cursor, Claude Code, and others, replaces it as the source of truth; `CLAUDE.md` becomes a thin pointer to it.

- [x] Move `CLAUDE.md`'s full content into a new root `AGENTS.md`
- [x] Replace `CLAUDE.md`'s content with a short pointer to `AGENTS.md`
- [x] Fix `CLAUDE.md`'s Tooling section, which pointed at `frontend/AGENTS.md` for a Next.js breaking-changes warning; that file never existed anywhere in the repo's history, confirmed via `git log --all`. Reworded to state the fact directly instead of citing a file that isn't there
- [x] Add `.kiro/steering/agents-md.md` (always-included) that inlines `AGENTS.md` via Kiro's live file-reference syntax, so Kiro's own steering surface carries the same content without a second copy to keep in sync
- [x] Add `.cursor/rules/agents-md.mdc` (`alwaysApply: true`) that references `AGENTS.md` the same way, using Cursor's `@file` reference syntax

## Story 42: Explicit database split

Formalizes the boundary between the core transactional database and story 33's separate analytics/event store as its own architectural decision, rather than leaving it implicit in story 33's provisioning task alone. Story 33 still owns picking the actual analytics store; this defines which data belongs on which side of the line, and why.

Checked against real code and the current docs: `ARCHITECTURE.md`'s Database domain boundary section already states the boundary this story's first task calls for, word for word, including "no entity is planned to live in both, or move between them." Not blocked on anything, the one real remaining gap is that stories 33 and 34 don't cross-reference this story yet.

- [x] Document, in `ARCHITECTURE.md`'s Database section, the explicit domain boundary: every entity either service reads or writes today, users, groups, sessions, rounds, guesses, songs, playlists, and pgvector embeddings, stays in the transactional Postgres+pgvector instance; only story 33's append-heavy usage/event data goes in the separate analytics store. Already present in `ARCHITECTURE.md`'s Database domain boundary section
- [x] Confirm no entity currently planned for either service needs to live in both places or move between them; already stated as true in `ARCHITECTURE.md`, re-check and note it here if one turns up during story 33 or 34's actual implementation. Re-checked against story 33's actual implementation (`feature/analytics-data-store`): the analytics store holds a single `analytics_events` table (event type, timestamp, JSONB payload), no transactional entity is duplicated or moved into it, still holds
- [x] Cross-reference this story from stories 33 and 34 so the boundary isn't restated inconsistently in three places

## Story 43: Metadata minimization

A cross-cutting principle rather than a single implementation: curb `metadataRaw`'s growth so it doesn't bloat the database. Story 40 already flags this as a real constraint (Wikidata's own entity dumps ran tens of KB per song during the sourcing spike; at that size the 500MB Supabase free-tier cap holds roughly 10,000-50,000 songs instead of 170,000+ with a curated version), and story 23 already decides the fix (`metadataRaw` persists the curated, actually-used subset of each source's response, not the full raw API response). This story applies that same rule everywhere raw pipeline output gets persisted, not just at those two stories' specific call sites.

Checked against real code: `metadataRaw` now exists on `Song` (story 23 landed), but no code anywhere in the backend or AI microservice ever sets it, no `setMetadataRaw` call exists in the codebase. `ARCHITECTURE.md`'s Song and playlist database section already documents the curation rule as a standing constraint. Not blocked on anything.

- [x] Audit every place raw source or pipeline output is persisted (`metadataRaw` on `Song`, any raw YouTube API Data fields) against the curated-subset rule already decided in stories 23 and 40, confirm nothing outside those two stories ends up persisting an uncurated raw response. Re-audited now that story 23 has landed: `metadataRaw` exists as a column but nothing writes to it yet, that's story 40's scope; still confirmed clean
- [x] Document the curation rule in `ARCHITECTURE.md` as a standing constraint on any future field that persists external API output, not just `metadataRaw`. Already present in `ARCHITECTURE.md`'s Song and playlist database section
- [x] Coordinate with story 40's YouTube-API-Data 30-day refresh/delete requirement: both are limits on the same field, one on size, one on retention. Cross-referenced from story 40's own task now

## Story 44: Test user infrastructure (dev only)

A dedicated `Role` for automated test/QA agents, separate from `USER` and story 40's `ADMIN`. Exists so automated agents, this project's own AI-assisted development workflow included, reuse one seeded test account's credentials across runs instead of registering a fresh throwaway account every time. Coordinates with story 22 (test coverage): this is test infrastructure, not test coverage itself.

Checked against real code: `Role.java` declares only `USER` today, confirming the first task below. No environment/profile mechanism exists anywhere in the backend, no `@Profile` annotation and no `spring.profiles.active` configuration anywhere, so "Production environment" isn't yet a concept the code can gate on; establishing that distinction is this story's own scope to build, not a dependency on another story. No root `CONTRIBUTING.md` exists yet either (story 36), the documentation task below already anticipates that with its dev-setup-doc fallback. Not blocked on anything else.

- [x] Add a `TEST` value to `User.role`, alongside the existing `USER` and (once story 40 lands) `ADMIN`
- [x] Add a fixture or seed mechanism that creates one reusable test account with known credentials in local/dev environments, rather than a new account per test run
- [x] Document, in `CONTRIBUTING.md` (story 36) or a dev-setup doc, that agents and contributors running tests locally reuse the seeded test account's credentials instead of registering new ones
- [x] Add an environment/profile mechanism distinguishing a Production deployment from local/dev, none exists today, no `@Profile` or `spring.profiles.active` usage anywhere in the backend; every guardrail below depends on this existing
- [x] Add an environment guardrail: any `TEST`-role account, and any endpoint or behavior gated on that role, is a no-op or outright rejected when running against a Production environment, even if a `TEST`-role row somehow exists there
- [x] Add a startup or CI check that fails loudly if a `TEST`-role row is ever found in a Production database, rather than silently ignoring it

Tests:
- [x] Unit test confirming `TEST`-role behavior is disabled under a Production environment flag, including the case where a `TEST` row actually exists
- [x] Unit test for the seed/fixture mechanism producing the same reusable credentials across repeated runs

## Story 36: Open-source collaboration readiness

- [x] Add `CONTRIBUTING.md`: local dev setup (`make dev`), the branch/PR workflow already defined in `CLAUDE.md` written for an external audience, how to pick up a story from `TASKS.md`
- [x] Add `LICENSE`: MIT, chosen over AGPLv3/BSL since there's no revenue or scale to protect, and MIT is the stronger signal for a portfolio project, zero friction for anyone evaluating the code
- [x] Add `CODE_OF_CONDUCT.md`
- [x] Add GitHub issue templates (bug report, feature request) and a PR template matching the repo's actual PR description style (plain prose, no `## Summary`/`## Test plan`, see `CLAUDE.md`'s writing-style rules)
- [x] Document which secrets a new contributor needs (`YOUTUBE_API_KEY`, `OPENAI_API_KEY`, `INTERNAL_SERVICE_API_KEY`) and how they get sandbox-safe values, since both external API keys carry real cost/quota implications

## Story 27: Rate limiting

Checked against real code: the only rate limiting anywhere is `SongMetadataService`'s single in-flight-request-per-user gate on `/api/metadata/song`, a `ConcurrentHashMap`-backed set, not a time-window limiter. No rate-limiting library (Bucket4j, resilience4j) exists in `pom.xml`. `/auth/login` and `/auth/register` have no rate limiting at all today.

- [x] Add a rate-limiting library (Bucket4j is the standard Spring choice) to `pom.xml`
- [x] Add per-user or per-IP request-window rate limits across public-facing endpoints, not just the existing single in-flight gate
- [x] Rate-limit `/auth/login` and `/auth/register` specifically, to blunt credential-stuffing and enumeration attempts
- [x] Standardize the 429 response shape; the metadata endpoint's current 429 uses Spring's default `ProblemDetail`, not the app's own `ErrorResponse` record used elsewhere in `GlobalExceptionHandler`
- [x] Rate-limit the AI microservice's `/metadata/resolve` endpoint directly, not just the core service's call into it, since anything holding the shared `X-Internal-Api-Key` secret can call it directly
- [x] Load-test every rate-limited entry point (both services) under concurrent traffic past the configured limit, confirming the limiter holds under real concurrency rather than only the single-threaded unit tests below

Tests:
- [x] Unit tests for the rate limiter: requests under the limit pass, requests over the limit get rejected, including the boundary value
- [x] Integration test: `/auth/login` and `/auth/register` rate limiting specifically
- [x] Integration test: the AI microservice's `/metadata/resolve` rate limit triggers independent of the core service's own limiting

## Story 33: Analytics data store

Story 42 owns the explicit domain boundary this story's provisioning assumes: every transactional entity stays in the core Postgres+pgvector instance, only this story's usage/event data goes in the separate store it provisions below.

- [x] Choose and provision a separate append-heavy store for usage/event data, apart from the transactional Postgres database (a separate schema, or a dedicated event/time-series store). A second Postgres database, `analytics-db` in `docker-compose.yml`, migrated through its own Flyway history under `db/analytics-migration`, independent of the core service's V1-V10 history
- [x] Define the event schema: game session start/end (with a compact per-game summary, group, players, win/loss, cards won, final score, for story 34's game history feature), login, playlist created, song submitted, rate-limit-exceeded (user, endpoint), report submitted, failed login attempt. A single `analytics_events` table (event type, timestamp, JSONB payload) plus a typed payload record per event, in `backend/src/main/java/org/dariusturcu/backend/analytics`
- [x] Decide a retention policy. 180 days, configurable through `analytics.retention.days`

Tests:
- [x] Integration test: an event write to the new store doesn't touch or block the transactional database
- [x] Integration test for the retention policy's cleanup logic

## Docs: fix status inconsistencies (docs/fix-status-inconsistencies)

An audit found several docs describe already-merged work as still pending. Batches 20 (story 18), 21 (story 40), 22 (story 41), 23 (story 24), and 24 (story 17) merged to `dev`; story 26 is dropped. The four metadata sources, the `@Scheduled` sweepers, the game/group/report entities, `Role.ADMIN`, and Flyway through V13 all exist in the real code. This is docs-only cleanup against that ground truth.

- [x] `PROJECT_STATE.md`: stories 18, 40, 41 move from Needs Definition to Implemented; drop story 41's stale metadata-sourcing-spike blocker clause; story 17 is Implemented (PR #100 merged)
- [x] `ROADMAP.md`: check off batches 20, 21, 22, 23 and drop their "tasks need confirming" caveats; remove stories 18, 40, 41, 24 from the active Phase 2 list; mark batch 30 (story 26 cache) dropped; mark Phase 0 shipped and stop describing the sources as still to build; drop the "needs confirming" tail on batch 26 (story 9)
- [x] `ARCHITECTURE.md`: change the story 18 lock-before-LLM line from decided-not-implemented to implemented; drop stories 18, 24, 40, 41 and story 26 from "Not yet built", keeping 9, 12, 13; add the story 41 content-safety gate to the metadata pipeline description
- [x] `SYSTEM_REFERENCE.md`: expand the entity list to include the game/group/report entities plus `AlternateYoutubeId` and `PendingImport`; drop those and `ADMIN` from "Planned (not yet code)", leaving `ChatMessage` and `SongDifficulty`; set `User.role` to (USER, TEST, ADMIN); add the live group, session, admin, and report controllers to the API table; note migrations reach V13 on `dev`
- [x] `TASKS.md`: correct story 40's false "No `@Scheduled` usage" intro claim; correct story 18's "lock-evaluation logic itself still hasn't happened" intro claim
- [x] `DECISIONS.md`: append one dated entry recording that the verified-promotion criteria and build-into-real-microservice open items are resolved (append-only, existing entries untouched)

## Chore: Playwright end-to-end tooling

Story 22 owns the frontend's broad test suite, still unbuilt. Ahead of that, real-time multiplayer behavior (WebSocket-synced game sessions, group lobbies) needs genuinely separate, simultaneously-authenticated browser sessions to test at all, not one tab reused for multiple roles. This adds the tool and one proof that the mechanism works, not the broad suite itself.

- [x] Add `@playwright/test` as a frontend dev dependency and `playwright.config.ts` (chromium only, `http://localhost:3000`)
- [x] Add `frontend/e2e/three-test-accounts-login.spec.ts`: three isolated `browser.newContext()` sessions log in as the three seeded TEST-role accounts and each lands on `/playlists`, proving the pattern a future DJ/active-player/other-player game-session test builds on
- [x] Add an `e2e` script to `frontend/package.json`
- [x] Document running the suite in `docs/DEV_SETUP.md`

## Bug fixes

No story required for these. Fix on a `fix` branch.

- [x] `SongMetadataResponse` (Java) silently drops the AI microservice's `confidence`, `source`, and `reasoning` fields: `SongMetadataResult` (Python) computes and returns all three today, but the Java record deserializing that response only declares `title/artist/releaseYear/gradientColor1/gradientColor2`, so the other three are read off the wire and discarded on every metadata call. Extend the record to keep them.
- [x] `DELETE /me` (`UserService.deleteUser()`) throws an unhandled `DataIntegrityViolationException` for any user who has ever added a song: `Song.addedBy` (`Song.java:41-43`) is a non-nullable `@ManyToOne` with no inverse mapping on `User` and no cascade rule, so the FK Hibernate generates under `ddl-auto=update` has no `ON DELETE` clause. It also orphans a playlist when the deleting user is its last remaining member: unlike `leavePlaylist()` (`UserService.java`), which deletes a playlist once `getUserCount() == 0`, `deleteUser()` has no equivalent check. Fixed: `Song.addedBy` is now nullable and cleared rather than blocking deletion (`V11__make_song_added_by_nullable.sql`), and `deleteUser()` applies `leavePlaylist()`'s own departure logic per playlist. See `DECISIONS.md`.
- [x] `proxy.ts` gated every protected-route navigation on the presence of the `access_token` cookie alone, a 15-minute lifetime (`jwt.expiration=900000` in `application.properties`), instead of the 7-day `refresh_token` cookie. An idle user whose access token had expired got redirected straight to `/login` on their next navigation, before `axios-instance.ts`'s response interceptor ever got a chance to run and silently reissue a new access token through `/auth/refresh`, even though a valid refresh token still existed. `refresh_token` itself is scoped to `Path=/auth/refresh` on the backend, invisible to the middleware on ordinary route requests, so gating directly on it would have redirected every navigation regardless of session state. `CookieUtil` now also issues a `session_hint` cookie at `Path=/` mirroring the refresh token's lifetime, carrying no credential value of its own; `proxy.ts` gates on that instead, and the client-side interceptor still performs the actual reissue.
- [x] `frontend/components/nav-user.tsx` renders a generic shadcn `DropdownMenu` (avatar/username/email header, a Light Mode/Dark Mode toggle item, a Log out item) where `AppShellDark.dc.html`/`Light.dc.html` show a distinct profile card: avatar, the account name in Bungee, a "View profile" pill, and a settings gear plus a log-out icon on the same row. The theme toggle inside it duplicates the rail's own dedicated toggle in `app-sidebar.tsx`. Fixed: the card now matches the mockup and the duplicate toggle is gone. The same pass also found and fixed a related contrast bug: `app-sidebar.tsx`'s active rail icon rendered in the inactive muted color because `text-icon-muted` lived in the base classes shared with the active state, and Tailwind's stylesheet order let it win over the active state's own `text-accent-foreground`.
- [x] `frontend/app/(app)/playlists/[playlistId]/PlaylistContent.tsx`'s pencil icon opens an inline rename-and-recolor editor with a six-swatch color picker. `EditPlaylistDark.dc.html`/`Light.dc.html` spec a separate, not-yet-built route for this (see `FRONTEND_IMPLEMENTATION_GUIDE.md`'s mapping table). Fixed: the inline editor, its state, and the swatch picker are removed entirely; the pencil icon now renders inert, matching the existing "Start session" button's pattern.
- [x] `frontend/app/(app)/playlists/page.tsx`'s "New playlist" empty-state card and the Owned/Joined filter pills render without a pointer cursor, meaning they're built as non-interactive elements rather than buttons. Fixed: all three now show a pointer cursor.
- [x] Pasting a YouTube link into the add-song flow (`NewSongLinkStep.tsx`/`NewSongReviewStep.tsx`) lands on the review step's needs-review state without a real metadata lookup happening against the AI microservice's pipeline (`ai/app/metadata/router.py`/`service.py`) or its backend proxy controller. Two compounding causes: `AddSongForm.tsx`'s fetch handler called `setMode("new-review")` unconditionally in a `finally` block regardless of the AI response's actual status, hiding every REJECTED or ERROR outcome behind the same blank needs-review card a real fetch would produce; and `AiServiceConfig`'s `RestClient` used the JDK HTTP client's default HTTP/2 preference, which attempts a cleartext upgrade the AI microservice's HTTP/1.1-only ASGI server rejects outright, failing every metadata call before FastAPI ever saw the request. Both are fixed: the client is pinned to HTTP/1.1, and the review step is only reached on a real SUCCESS response, with REJECTED and ERROR surfaced as a retryable error on the link step.
- [x] `frontend/app/(app)/playlists/[playlistId]/songs/add/SongSearchStep.tsx`, the add-song flow's first step, has no back-to-playlist affordance, unlike the review step's existing "Back to search" link. Fixed: it now has an equivalent "Back to playlist" link.

## Story 45: Import songs from an existing playlist

Surfaced during story 28's design pass, not part of the original backlog mapping. Playlist detail already offers two ways to add content: search-and-add from the catalog (story 14) and importing a whole YouTube playlist (story 40's user-facing bulk import). This is a third, distinct path: copying songs directly from a playlist the player already has access to, owned, a member of, or published publicly, straight into the playlist they're editing. No metadata pipeline involvement, every song is already a resolved `Song` row, so the copy is instant rather than a fetch-and-verify flow.

No longer blocked: story 15 has landed the `song_playlists` join table a `Song` needed to attach to more than one playlist. This story is mostly wiring on top of it: pick a source playlist, link its songs' existing rows into the target playlist via the same join table.

Confirmed against the real code before starting. The `song_playlists` join table is the owning side of `Playlist.songs`, linked through `Playlist.addSong` and unlinked through `Playlist.removeSong`; there is no ordering column or added-by column on the join itself. Ordering is `@OrderBy("id ASC")` on the collection, and added-by lives on the `Song` row, set once at song creation, so linking a song into another playlist neither reorders nor reassigns it. Access is enforced by `PlaylistAccessService`: `requireRead` and `requireWrite` pass for the owner, otherwise check the member's `canRead`/`canWrite` grant. `AccessDeniedException` from those checks maps to a 403 at the HTTP boundary through Spring Security. No new schema is needed: the story reuses the existing join table, so no migration ships with it (latest on `dev` stays V13).

Correction to the draft: `Playlist` has no `isPublic` field today. Public playlists are story 30, which is not built, so the public-source path can't be enforced yet. Source readability is owner-or-member through `requireRead`, matching every other playlist read in the codebase. The public-source path and its test are deferred to story 30, called out below.

Story 30 has since added `isPublic` as its own narrow slice. The deferred source-read extension below is implemented by extending `PlaylistAccessService.requireRead` itself, the same check this story's import already calls: a public playlist now passes `requireRead` for any authenticated user, owner and member or not.

- [x] Add an endpoint accepting a source playlist ID and a target playlist ID, validating the requester can read the source (owner or member through `requireRead`) and can write to the target (`requireWrite`). `POST /api/playlists/{playlistId}/imports`, body carries the source playlist ID; the path playlist is the target
- [x] Link every song from the source playlist into the target playlist via story 15's join table; skip songs already present in the target rather than erroring or duplicating the link. Returns how many songs were linked and how many were skipped as already present
- [x] Deferred to story 30: extend the source read check to accept a public source the requester neither owns nor is a member of, once `isPublic` exists on `Playlist` (implemented by extending `PlaylistAccessService.requireRead` to pass for any public playlist, which `PlaylistImportService` already calls for the source check)
- [x] Story 28: the frontend picker, choose a playlist from owned/joined/public, show a confirm step naming how many songs will be added (and how many are already present and will be skipped)
- [x] Since the copy is synchronous and immediate, no background-job or progress-tracking UI is needed for this path specifically, unlike story 40's YouTube-crawl import

Tests:
- [x] Unit/integration tests for the access check: a source playlist the requester can't read (not owned, not a member) is rejected; a requester without write access to the target is rejected
- [x] Integration test: importing from a playlist with overlapping songs only links the ones not already in the target
- [x] Integration test: importing all of a source playlist's songs into an empty target links every one
- [x] Integration test: importing from an empty source links nothing
- [x] Deferred to story 30: integration test that importing from a public playlist the requester neither owns nor is a member of succeeds

## Bug fixes

No story required for these. Fix on a `fix` branch.

- [x] No endpoint returned a playlist's details for an invite code without the caller already being a member, so a join-by-invite screen has nothing to preview before the visitor accepts. `PlaylistController` now exposes `GET /api/playlists/invites/{inviteCode}/preview`, permitted without authentication, returning the playlist's name, color, song count, and members through a new `PlaylistInvitePreviewDTO`; an unknown invite code produces a 404. `frontend/app/(app)/playlists/join/[inviteCode]/page.tsx` on this branch still auto-joins immediately with a loading spinner, no preview card, no per-playlist display name/avatar step; wiring this endpoint into an actual preview UI depends on the visual redesign in progress on a separate branch, which already builds the avatar/member-avatar-stack components this would need.

## Batch C: Song review and catalog search wiring

`ROADMAP.md`'s Batch C scope: wire `AddSongForm.tsx` and the song list to story 14's catalog search endpoint, and add the report button and thumbs-up confirmation affordances from story 17. Checked against real code: `AddSongForm.tsx` already searches the catalog through `SongSearchStep.tsx` and `useSearchSongs`, and `SongReadOnlyView.tsx` already carries the report button and thumbs-up confirmation. The remaining gap is the song list's empty state, which only linked out to the add-song page instead of offering catalog search directly. `docs/ROADMAP.md`'s wording names a generic `DataTable` component that doesn't exist in the current song list (`PlaylistContent.tsx`'s `SongRow`-based list predates that abstraction); this batch adds the missing wiring against the current list structure rather than introducing a new table component.

- [x] Add inline catalog search to the song list's empty state (`SongCatalogQuickAdd.tsx`), reusing `useSearchSongs` and `useCreateSong` so a song can be added without leaving the playlist page
- [x] Extract the catalog-search-result-to-`CreateSongRequest` mapping shared by `AddSongForm.tsx` and `SongCatalogQuickAdd.tsx` into `songCatalogRequest.ts`, rather than duplicating it
- [x] Set up Vitest and Testing Library (jsdom environment, `@/` alias, jest-dom matchers) as the frontend's first unit test infrastructure, since this batch is the first to need frontend tests

Tests:
- [x] Frontend test: the confirm affordance shows only for a `NEEDS_REVIEW` song and submits a confirmation on click (`SongReadOnlyView.test.tsx`)
- [x] Frontend test: the song list's empty-state catalog search calls the search endpoint and adds a matching result with its data (`SongCatalogQuickAdd.test.tsx`)

## Lobby and voice fix pass

- [x] Refresh active group membership after group creation, departure, and game-session changes
- [x] Keep administrator controls loading-safe and make realtime status visually distinct from controls
- [x] Improve chat input spacing and replace the native playlist picker with keyboard-accessible playlist choices
- [x] Run frontend checks

Tests:

- [x] Add or update focused realtime and lobby component coverage

## Metadata user-attention and persistence fix pass

- [x] Derive non-admin user attention from verification status and normalized confidence
- [x] Preserve trusted metadata preview verification data only when a submitted song still matches that preview

Tests:

- [x] Add backend and frontend coverage for attention and metadata persistence

## Metadata pipeline accuracy fix pass

- [x] Strip featured-artist annotations from titles used only for structured-source and Wikipedia queries, preserving the displayed and persisted title
- [x] Normalize LLM confidence values to the lowercase `low`, `medium`, or `high` set at the schema boundary
- [x] Lock as verified after Wikipedia when at least three candidate source years agree, or when at least three non-null candidates all fall within a one-year range
- [x] Preserve truthful lock provenance for Wikipedia-assisted and clustered-source locks without invoking four-source reconciliation
- [x] Add metadata unit tests for query-title cleanup, confidence normalization, Wikipedia-assisted agreement, and year clustering

Tests:

- [x] Run the AI metadata test suite

## Batch F accessibility and component boundary

- [x] Keep shadcn primitives as the accessible interaction boundary and apply the project visual system through composition and tokens
- [x] Improve focus-visible states and readable translucent surfaces in the chat overlay and voice sidebar
- [x] Verify the affected interactive controls with frontend lint and a production build

## App-wide polish fix pass

- [x] Center empty playlist states in the available page area
- [x] Replace the JavaScript logo height loop with composited CSS animation and make the sidebar logo a dashboard link
- [x] Redirect authenticated visitors from the marketing root to the playlist dashboard

Tests:

- [x] Run frontend lint and production build

## Playlist cover and color regression fix pass

- [x] Make playlist cover mosaics responsive squares and merge caller classes with `cn`
- [x] Use the six approved playlist title colors for client defaults and server-side updates
- [x] Replace the black newly-created playlist color with the approved default
- [x] Add focused frontend and backend validation coverage

Tests:

- [x] Run frontend checks and relevant backend tests

## Saved playlists missing from the library fix

Explore's Save button writes a `SavedPlaylist` row, but the Your playlists page only reads the membership-based user library, so a saved playlist appears nowhere. Saving is deliberately distinct from membership, so the library needs its own surface for saved items.

- [x] Add a Saved tab to the Your playlists page backed by `GET /api/users/me/saved-playlists`, reusing the existing card grid
- [x] Refresh the saved-playlists query when a save succeeds from Explore, so the tab is current even if it was loaded before

Tests:

- [x] Frontend test: the Saved tab lists the current user's saved playlists and the Owned/Joined filtering still works
- [x] Run the frontend checks for the touched pages

## Landing and auth fix pass

Covered by PR #172 (plus the OAuth offline tests beside it).

- [x] Unauthenticated users see the landing page instead of a login redirect
- [x] Bound landing and auth page scroll to their content
- [x] Fix the theme toggles and the logo animation on landing and auth
- [x] Verify the join-link flow for logged-out users: login or account creation, then automatic redirect into the join prompt
- [x] Verify remember-me exists and works; wire the forgot-password form if it is still a stub
- [x] Verify whether OAuth can be tested without real Google credentials, and test it if so

Tests:

- [x] Frontend tests for the landing redirect, scroll bounds, toggle, and animation states
- [x] Playwright coverage for account creation, login, and the join-link redirect chain
- [x] Live email-flow check through the backend's log-line mode (no inbox needed while the Resend key is unset)

## Story 22: Test coverage

Checked against real code: the backend has exactly one test file, an empty `contextLoads()` smoke test, zero controller/service/security coverage. The AI microservice has unit tests only for pure functions (`llm.synthesize`, `prompt.build`, `sources/util.py` helpers), nothing for `router.py`, `service.py`'s orchestration, or `auth.py`. The frontend has no test runner installed at all. `.github/workflows/pr-checks.yml` runs `mvnw compile` and `npm run lint && npm run build`, no test execution step for either service, and no job at all for the AI microservice, so even its existing pytest tests never run in CI today.

- [x] Add a CI job for the AI microservice (none exists today) running its existing `pytest` suite
- [x] Add a `mvnw test` step to the backend CI job (currently compile-only)
- [x] Add JUnit/Mockito tests for every backend service (`PlaylistService`, `SongMetadataService`, `UserService`, `AuthService`, `ExportService`), covering the access-control checks in `PlaylistService`, the rate limiter in `SongMetadataService`, and the account-enumeration-avoidance logic in `AuthService` (all five services carry suites including access control, refresh rotation, and export rendering; backfilled on the story-22 coverage branch)
- [x] Add `@WebMvcTest`/MockMvc tests for every controller (controllers carry unit or MockMvc coverage, with MockMvc slices against the real security configuration for auth flows, CSRF posture, and rate limits)
- [x] Add a Spring Security test covering JWT auth, refresh-token rotation, and CSRF (handshake auth, rotation with old-token death and expiry, and CSRF token-pair enforcement with auth-path exemption are all covered)
- [x] Add tests for `ai/app/metadata/router.py`, `service.py`'s orchestration, and `auth.py`'s internal-key check, using FastAPI's `TestClient`
- [x] Add a frontend unit test runner (Vitest or Jest, neither installed today) plus React Testing Library, and a `test` script in `package.json` (Vitest with Testing Library and a `test` script, in place since the Batch A surface)
- [x] Add frontend unit tests for the song forms' hand-written validation (`AddSongForm.tsx`, `SongForm.tsx`) and the auth forms
- [x] Add Playwright for frontend integration/end-to-end tests, none exist today; separate from the unit test runner above, drives the real browser against the real backend rather than mocking it (see this file's Chore: Playwright end-to-end tooling section)
- [x] Add Playwright coverage for the core flows that exist today: login/register, playlist CRUD, song add/edit, export (covered by the login, lobby, gameplay, results, rounds-and-import, and core-flows specs)
- [x] Add the new test steps to `.github/workflows/pr-checks.yml` for all three services
## Story 48: Comment cleanup

`AGENTS.md`'s code conventions already state the rule this story enforces: write as few comments as possible, only when the reasoning genuinely can't be inferred from the code, none that restate what the line already says, none that narrate a specific example instead of the general rule. AI-assisted batches built across this project have drifted from that rule in places, leaving comments that re-explain what adjacent code already makes obvious, or that narrate a past version's reasoning instead of documenting the code as it stands.

- [x] Audit every comment in `backend/src/main`, `ai/app`, and `frontend/app`/`frontend/components` against `AGENTS.md`'s comment rule; remove any that restate the line below it, shorten any that are longer than the invariant they document actually requires (audited on the story-48 cleanup branch: two stale comments fixed, everything else already compliant from enforcement at write time)
- [x] Remove or rewrite any comment that narrates a specific past decision, ticket, or debugging step instead of stating the current invariant as fact; that history belongs in `DECISIONS.md` and commit messages, not in code (none found beyond the two stale wordings above)
- [x] Leave in place, and don't shorten past the point of losing the actual reasoning, comments documenting a genuinely non-obvious constraint (a hidden ordering dependency, a workaround for a specific external API's behavior, a security-relevant invariant) (kept: broker prefixes, JWT handshake pattern, scheduler threading, rate-limit buckets, mosaic fallbacks)
- [x] Spot-check `DECISIONS.md` for the same drift, an entry that restates a decision already stated earlier in the same entry rather than adding new reasoning; `DECISIONS.md` stays append-only, so this means catching it going forward in new entries, not rewriting past ones (new entries from this session read clean)

Tests:
- [x] None; this story changes comments only, no behavior. Run each service's existing test suite once after the pass to confirm nothing was accidentally deleted along with a comment (a comment removal that took its statement's closing brace or trailing code with it) (backend suite green after the pass; no frontend files touched)
## Story 49: Naming consistency

The project's real name is `hittiguess`. Earlier working names (`Hitster`, `My Hitster`, `HitGuessr`) still appear in a handful of places that were never updated after the rename. A reference to the actual Hitster board game as the product's inspiration, in `README.md` and the landing page copy, is correct as written and stays.

Checked against real code, every remaining old-name occurrence:

- [x] `backend/docker-compose.yml`: rename the `my-hitster-postgres` container and the `hitster_postgres_data` volume (renamed all four identifiers including the analytics pair; no other file references them)
- [x] `backend/src/main/java/org/dariusturcu/backend/config/SecurityConfig.java`: update the hardcoded `https://my-hitster.dariusturcu22.com` allowed CORS origin (already env-driven via `FRONTEND_ALLOWED_ORIGINS`, no hardcode left; the production-domain default value stays as live infrastructure)
- [x] `backend/src/main/java/org/dariusturcu/backend/websocket/WebSocketConfig.java`: update the same hardcoded `https://my-hitster.dariusturcu22.com` allowed origin (already env-driven, same as above)
- [x] `ai/app/main.py`: rename the FastAPI app's `title` from `"hitguessr AI microservice"` (plus the same leftover in `ai/pyproject.toml`'s description)
- [x] `frontend/components/app-sidebar.tsx` and `frontend/components/logo.tsx`: rename the displayed `"My Hitster"` brand text (already `hittiguess` wordmark and icon-only sidebar, nothing to change)
- [x] `frontend/orval.config.ts`: rename the `myHitster` and `myHitsterZod` generator config keys (renamed; regen output verified byte-identical apart from the banner)
- [x] Re-run the same search across the codebase once the above land, to catch anything this pass missed (generated API client output, environment variable names, deployment config) (re-ran: only the task text itself, the live production-domain default, and the legitimate board-game reference remain)

Tests:
- [x] Confirm the existing CORS-related backend tests still pass after the `SecurityConfig`/`WebSocketConfig` origin rename (origins are env-driven; the CORS tests pass with neutral example origins)
## Playlist detail and edit fix pass

- [x] Add owner-only playlist deletion and wire the edit-page confirmation flow
- [x] Redirect to the playlist detail page after save succeeds
- [x] Expose playlist ownership in the user library and make Owned and Joined filtering work
- [x] Replace the expanded member list with an accessible collapsed member control
- [x] Replace bulk-import placeholder progress with the existing real-time progress stream (replaced by the background import jobs with sidebar progress, greyed pending songs, and live progress events)

Tests:

- [x] Add backend deletion coverage and run backend and frontend checks

## Fix: Export paper sizes, combined info+QR output, and playlist description backend

Closes out the two items the LAN playtest findings above left open pending backend support. No story gate: both are bug-fix-shaped backend/frontend slices tracked directly in `TASKS.md`, not new feature scope.

- [x] Extend `PaperSize` with `LEGAL` (8.5x14in), `A3` (297x420mm), `A5` (148x210mm), and `TABLOID` (11x17in) at the existing 300dpi convention, alongside `A4`/`LETTER`
- [x] Add a combined info+QR card face: each card shows its info (artist/year/title) on the same face as a small QR code, a single-sided alternative to the existing double-sided info/QR pair, since duplex printing isn't built
- [x] Add `GET /api/playlists/{playlistId}/export/combined` (`ExportController`/`ExportService`), same `paperSize` query param and access check as `/export/info` and `/export/qr`
- [x] Add a `description` column to `Playlist` (migration, nullable, `VARCHAR(300)` matching `Playlist.MAX_DESCRIPTION_LENGTH`, the same constant `UpdatePlaylistRequest`'s validation bounds against)
- [x] Add `description` to `UpdatePlaylistRequest` (bounded length, matching the field's existing textarea) and `PlaylistDetailDTO` (not `PlaylistSummaryDTO`, no mockup shows a description on the playlist grid cards), and wire it through `PlaylistMapper`/`PlaylistService.updatePlaylist`
- [x] Frontend: hydrate the edit page's description draft from the playlist, include it in the save call, and save whenever either the name or the description actually changed, not just the name
- [x] Frontend: add the new paper sizes and the combined content option to the export dialog's selects
- [x] Regenerate the orval API client against the updated OpenAPI schema

Tests:
- [x] Unit tests for the new `PaperSize` values' page/margin math, same shape as the existing `A4`/`LETTER` coverage
- [x] Combined-page rendering is exercised through `ExportServiceTest`'s new combined-PDF tests, matching how `CardGenerator`/`QRGenerator` already have no direct unit tests of their own and are only exercised through `ExportServiceTest`
- [x] Unit test: the combined export checks read access the same way `ExportServiceTest`'s existing info/QR tests do, no separate controller-level export test existed to extend
- [x] Unit tests for the description update: within the length bound saves, over it is rejected, a non-owner update is rejected the same as the existing name/color update
- [x] Frontend test: the edit page saves a description-only change (no name change) and hydrates the existing description into the draft on load

## LAN playtest findings, batch 2 (export dialog, fetch reliability)


- [x] Export opens as a dialog with a song/option summary instead of an inline section; combined info+QR output and extra paper sizes need backend support and land separately (download and print verified working on LAN, the failures were stale-bundle)
- [x] Add-page 500 on render from a missing server snapshot in the queue hook (same latent pattern as the voice hooks)
- [x] Add-by-link fetch verified end to end on LAN (~35s to review); the earlier failures were the AI service being down plus the 500 above

Tests:
- [x] Playlist content, import, and queue-hook suites stay green; LAN browser probes for export download and fetch-to-review

## LAN playtest findings, batch 3 (lobby start flow, voice sidebar)

- [x] Voice sidebar: no collapse control, hidden outside calls except on the lobby page, slim rail matching the left sidebar with the join action on top
- [x] Playlist chip opens a tier popup (easy/medium/hard/custom) below it; custom opens a fullscreen multi-playlist picker with a chosen list and a back path; the standalone Custom start button goes away
- [x] Two-player minimum only as a popup on Start, never persistent
- [x] Lobby content scrolls on zoom with bottom actions pinned; avatar and name float as one unit

Tests:
- [x] Lobby suite covers the tier popup, custom picker with back path, min-players popup, and the removed custom start (plus a fixed infinite loop in the playlist preselect capture)

## Chore: Documentation accuracy pass

Triggered by a Local-milestone audit: `docs/ROADMAP.md` claimed stories 30, 35, 22, 48, and 49 were still open when `PROJECT_STATE.md` and `ARCHIVE.md` already showed them shipped, and `docs/SYSTEM_REFERENCE.md`/`docs/FRONTEND_IMPLEMENTATION_GUIDE.md` had drifted behind the real schema and routes.

- [x] Correct `docs/ROADMAP.md`'s "Remaining work", "Readiness tiers", and "What's shipped" sections: stories 22, 30, 35, 48, and 49 are shipped, not remaining; story 38's usage-limit check is built; story 28's implementation now runs through Batch F; story 47's actual open items (design-mockup sync, feedback-polish batch, voice check) are named instead
- [x] Update `docs/SYSTEM_REFERENCE.md`'s migration list from V15 to V25, add the six undocumented endpoints (`import-jobs` pair, `cover`/`avatar` pairs, and the three story-30 session-generation endpoints), and correct the entity block: `Song.gradientColor1`/`gradientColor2` replaced by `color`, plus the undocumented `Song.wikidataSitelinksCount`, `Playlist.coverImage`, `User.avatarImage`, `RefreshToken.rememberMe`, `Group.joinCode`/`fixedDjMemberId`, and the `PlaylistImportJob`/`PlaylistImportJobItem` entities
- [x] Fix `docs/FRONTEND_IMPLEMENTATION_GUIDE.md`'s two wrong route paths (`/playlists/explore` to `/explore`, `/admin/catalog` to `/admin/catalog-backlog`) and its stale "TBD" import-route entry, replaced with the real implemented routes
- [x] Fix `docs/TASKS.md`'s own preamble, still citing "Batches A through E"

Tests:
- [x] None; this chore changes documentation only, no behavior. Frontend and backend suites confirmed green (modulo the sandbox's known loopback-socket limitation on backend integration tests) as part of the same audit that surfaced this drift, not re-run for this chore specifically since no code changed

## Fix: reset-password and verify-email unreachable while logged out

Surfaced during a visual verification pass against the mockups: `proxy.ts`'s `PUBLIC_ROUTES` list omitted `/reset-password` and `/verify-email`, so the middleware redirected any logged-out request to either page straight to `/login` before it ever rendered. Both pages are reached almost exclusively by a logged-out visitor clicking a link from their email, so this broke both flows entirely rather than being an edge case.

- [x] Add `/reset-password` and `/verify-email` to `proxy.ts`'s `PUBLIC_ROUTES`

Tests:
- [x] Unit tests for `proxy.ts` (none existed before): every public route (including the two fixed here) passes through for a logged-out request, a protected route redirects a logged-out request to `/login`, a protected route passes through once `session_hint` is present

## Fix: leaving a group with an in-progress game session crashed, and stale e2e locators

Surfaced running the real Playwright e2e suite (`batch-e-group-lobby.spec.ts`) against a live backend and two genuinely separate sessions, per `docs/DEV_SETUP.md`. `GroupService.leaveGroup`'s last-member-deletes-the-group branch called `groupRepository.delete(group)` unconditionally, with no check for whether a `GameSession` still referenced that group. Since a group locks once a session starts and stays referenced by that session's row until it ends or auto-abandons, the last connected member explicitly leaving mid-session hit an unhandled SQL foreign key violation, surfaced to the client as a raw SQL error string in a 400 response.

- [x] `GroupService.leaveGroup`: when the group would otherwise be deleted (no members left), skip the delete if a `GameSession` still references it; the session's own 10-minute zero-connected-players auto-abandon path already purges the session and reopens the group through `recordGameSessionEnded`, so nothing else needs to change to clean it up afterward
- [x] Fix three stale locators in `batch-e-group-lobby.spec.ts`, all from UI changes the test was never updated for: `.selectOption("ROTATING")` on the DJ-mode dropdown (now a shadcn/Radix `Select`, not a native `<select>`), an ambiguous `getByRole("button", { name: "Settings" })` now also matching the popup's "Close settings" overlay button, an ambiguous `getByRole("button", { name: "Close chat" })` now matching both the chat panel's own close button and the footer toggle, and the results page's single-click download now opening a format-choice panel (PDF/text/CSV) per story 47's design instead of downloading directly

Tests:
- [x] Unit test: `GroupServiceTest`, the admin leaving alone while a `GameSession` still references the group does not delete it
- [x] `batch-e-group-lobby.spec.ts`'s real-backend lobby test (join, settings, chat, start session) and the mocked results-export test both pass end to end against a real two-session backend; the third (fully-mocked gameplay-shell) test remains flaky under back-to-back local runs sharing the same seeded accounts, unrelated to this fix, not chased further

## Fix batch: group lobby picker, chat backdrop, invite OAuth return, password toggles

Lobby playlist and difficulty picker (`frontend/app/(app)/groups/[groupId]/page.tsx`):
- [x] Custom button matches tier pills in row, styling, and aria-pressed treatment
- [x] Playlist source state tracks tier vs custom and drives the active highlight
- [x] Cards count input removed, target count computed as memberCount * winCondition * 3 clamped to minimum
- [x] Custom picker modal gets vertical margin so the backdrop stays clickable, backdrop click closes it
- [x] Playlist link input, Start button, and playlistLink state removed, startCustom usage cleared
- [x] Picker rows render compact playlist cards reusing the library cover pattern
- [x] Confirm button saves selection only, no session start

Chat overlay (`frontend/components/group-chat-overlay.tsx`):
- [x] Backdrop click closes the panel in floating and non-floating paths, Chat toggle stays usable

Invite and OAuth return path:
- [x] Login and register Google links carry validated returnTo
- [x] Backend passes returnTo through the OAuth2 request and appends it to the frontend redirect
- [x] RedirectHandler routes to validated returnTo instead of fixed /playlists
- [x] Playlist join page carries the same returnTo login link as the group join page
- [x] Logged out group join route checked for real redirect or query race vs dev only noise

Password fields:
- [x] Reusable PasswordInput wrapper with Eye and EyeOff toggle
- [x] Login, register, and reset password fields use the wrapper with existing bindings intact

Tests:
- [x] Lobby tests for custom highlight, confirm without start, and backdrop close
- [x] Chat test for click outside close
- [x] Frontend tests for returnTo on Google links and RedirectHandler routing
- [x] Backend tests for returnTo propagation through the OAuth handlers
- [x] Password toggle reveal and hide test
- [x] Frontend `npm run test -- --run`, `npm run lint`, and `npm run build` clean
- [x] Backend `./mvnw test` clean

## Fix batch 2: lobby popups, export, import, explore, invites, metadata, UI polish

Popup mutual exclusion and spacing (`frontend/app/(app)/groups/[groupId]/page.tsx`):
- [x] Opening settings, tier popup, custom picker, or chat closes the other three
- [x] Starting a session closes all four popups
- [x] Chat, settings, and tier popups share one footer gap distance

Voice mesh error text (`frontend/hooks/use-voice-mesh.ts`):
- [x] Missing mediaDevices reports an HTTPS or localhost message, not the permission one
- [x] getUserMedia catch branches on error name for distinct messages

Export redesign (backend `CardGenerator`, `ExportService`, `ExportController`, `PlaylistContent.tsx`):
- [x] Combined mode removed on backend and frontend
- [x] Single PDF interleaved duplex mode added on backend with frontend option
- [x] Export dialog pickers use shadcn Select instead of raw select
- [x] Empty playlist export shows an error toast instead of opening the dialog

Icon drag and avatar selection (global):
- [x] Icon images not natively draggable, avatar initials not text selectable

Explore listing (`PlaylistService.getPublicPlaylists`):
- [x] Owned and joined playlists excluded from explore results, saved unaffected

Invite preview error states:
- [x] Dead playlist invite renders an invalid link screen instead of the join form
- [x] Backend group invite preview endpoint mirroring the playlist one
- [x] Group join page gates on the preview error state the same way

Import progress:
- [x] YouTube import page shows inline crawling progress with per song checklist and no auto redirect
- [x] Playlist songs refetch incrementally as import items finish
- [x] Sidebar import indicator links to the YouTube import progress page
- [x] Playlist page importing banner revisited once the above land
- [x] From playlist import page spot checked against its mockup step

Members trigger (`PlaylistContent.tsx`):
- [x] Trigger renders bare avatar stack with no box or label text, popup content unchanged

Featured artist extraction (AI prompt plus Java mapping):
- [x] Prompt extracts featured credits into the artist field instead of embedding them
- [x] Java mapping splits credits into MAIN and FEATURED SongArtist rows

Report dialog validation:
- [x] Light validation pass on the report fields

Cover mosaic letterboxing (`playlist-cover-mosaic.tsx`):
- [x] Tiles scale images past baked in bars in mosaic and single cover paths

Tests:
- [x] Frontend tests for popup exclusion, export dialog, invite error states, import progress, members trigger, report validation
- [x] Backend tests for explore filtering, group invite preview, duplex interleave, artist role split
- [x] AI prompt or schema tests if the suite covers them
- [x] Frontend `npm run test -- --run`, `npm run lint`, and `npm run build` clean
- [x] Backend `./mvnw test` clean

## Fix-up batch: import resume, dedup artists, preview privacy, mosaic zoom, report year, explore query, invite exit, multi-artist

Import progress resume (`frontend/app/(app)/playlists/[playlistId]/import/youtube/page.tsx`):
- [x] Progress view initializes from an already running import on mount and reload
- [x] Transient query errors no longer render as import complete, only genuine job absence does

Dedup featured artists (`ai/app/metadata/service.py`, `ai/app/dedup/schemas.py`):
- [x] VerifiedSongMatch carries featured artists from the stored row through the fast path result

Group preview privacy (backend `GroupController`, `GroupMapper`):
- [x] Public preview uses a lean member shape with display identity only, no user ids or presence

Mosaic zoom (`frontend/components/playlist-cover-mosaic.tsx`):
- [x] Zoom applies to YouTube thumbnail tiles only, custom covers render unscaled

Report year validation (`SongReadOnlyView.tsx`):
- [x] Malformed year input fails validation instead of passing the bounds check

Explore membership check (`PlaylistService.java`):
- [x] Membership test uses the existing repository exists query instead of streaming in Java

Dead invite exit (both join pages):
- [x] Invalid screen routes logged-out users to home instead of the protected library

Multi-artist main credits (AI schemas, prompt, service, Java mapping):
- [x] Precheck and result schemas carry main artists as a list with prompt guidance
- [x] Service threads the list through verification, fallback, and dedup paths
- [x] Java records and resolution persist one MAIN row per name with sequential orders
- [x] Guess matching confirmed correct for multiple MAIN artists

Tests:
- [x] Frontend tests for import resume, error vs complete, mosaic zoom scope, report NaN year, invite exit route
- [x] Backend tests for lean preview shape and repository membership check
- [x] AI tests for dedup featured carry and main-artist list threading
- [x] Frontend `npm run test -- --run`, `npm run lint`, and `npm run build` clean
- [x] Backend `./mvnw test` clean
- [x] AI `pytest` clean

## Chore: Regenerate the frontend API client after the main/featured-artist schema change

Batch 2's fix-up work (`Carry main-artist plurality and dedup featured credits as lists`) changed `SongMetadataResponse.java`'s `artist: String` field to `mainArtists: List<String>` / `featuredArtists: List<String>`, but the frontend's orval-generated client was never regenerated to match. `frontend/hooks/models/songMetadataResponse.ts` still had the old `artist?: string` shape, and since the field is typed optional rather than removed, `npm run build` stayed green while `AddSongForm.tsx`'s manual "Add song via link" review step silently read `metadata.artist` as always-undefined, submitting a blank artist for every song added that way.

- [x] Started the backend in WSL (`ai`/`backend`/Postgres containers), ran `npm run api:gen` against its live OpenAPI spec, picking up every schema drift accumulated since the last regeneration (`SongMetadataResponse`, the new export duplex mode, group invite preview, ground-truth data, and others)
- [x] Fixed `AddSongForm.tsx` to build the artist credit from `mainArtists`/`featuredArtists`, matching the `Main & Main (feat. Featured, Featured)` convention `CardGenerator.formatArtists()` already uses on the backend
- [x] Confirmed no other frontend code referenced the removed `.artist` field (`tsc --noEmit` across the whole project was the only error, now clean)

Tests:
- [x] `tsc --noEmit` clean project-wide
- [x] Frontend `npm run test -- --run`, `npm run lint`, and `npm run build` all clean

## Bug batch: session page stale state and voice settings error feedback

- [x] Session page's link-out warning banner and bet-selection mode reset when a new round starts, instead of persisting from an earlier round
- [x] Timeline drop targets no longer stay clickable once the betting window closes
- [x] Voice settings popup surfaces a distinct message for an insecure context and for each `getUserMedia` failure, instead of testing the microphone silently

Tests:
- [x] `frontend/app/(app)/sessions/[sessionId]/page.tsx`, `frontend/components/voice-settings-popup.tsx` covered by the existing full suite (193 passed), no prior automated coverage of these two components to extend

## Bug batch: group lobby picker, mosaic zoom, and song attribution

- [x] The group lobby's custom playlist picker no longer reopens itself after being closed when reached through a `?playlist=` preselect link
- [x] The custom picker's playlist grid matches the playlist library's tiled card layout instead of a compact row list
- [x] Playlist cover mosaic tiles clip their own zoomed thumbnail instead of bleeding across the tile divider, and zoom further past YouTube's baked-in letterbox bars
- [x] Songs added through bulk import, playlist import, and the admin catalog backlog are attributed to the submitting user instead of always showing "Added by a deleted account"

Tests:
- [x] `SongResolutionServiceTest` covers attributing a new song to the given user and not reassigning an already-attributed song on reprocessing; existing `BulkImportServiceTest` and `PlaylistImportJobServiceTest` stubs updated for the new signature
- [x] `frontend/app/(app)/groups/[groupId]/page.tsx` and `frontend/components/playlist-cover-mosaic.tsx` covered by the existing full suite

## Bug batch: playlist content box/state fixes and sidebar hydration

- [x] Invite link/code copy actions show an error toast instead of a false "copied" state when the clipboard write fails
- [x] The playlist detail members trigger no longer sits inside a bordered/backgrounded box
- [x] The songs empty state is vertically centered whether or not the import banner is showing
- [x] The sidebar's active-import indicator reads localStorage after mount instead of during the initial render, removing a hydration mismatch

Tests:
- [x] `PlaylistContent.test.tsx` covers the copy-failure toast path via a rejected clipboard write and a failing execCommand fallback

## Bug fix: import-from-YouTube progress screen matches the design

- [x] AI microservice exposes a `/metadata/video-info` endpoint that batch-fetches each video's raw title and uploading channel name via YouTube's videos.list, chunked to the 50-id batch limit
- [x] `PlaylistImportJobService.startImport` captures each item's raw title and channel name at job creation time, before the metadata pipeline resolves anything
- [x] `PlaylistImportJobItemDTO` carries the raw video info plus the resolved song's title, artist credit, release year, and color once `songId` is set
- [x] The import-from-YouTube page's row list matches the design: a resolved row shows a colored music-note swatch, title, artist, release year, and a checkmark; a still-processing row shows a spinner swatch, the raw YouTube video title (italic), the uploading channel, and a "Fetching..." chip
- [x] The progress header shows the real playlist name and the submitted link, matching the design, instead of a generic heading

Tests:
- [x] `youtube.py` covers batching past 50 ids and tolerating a failed batch; a new router test file covers the `/metadata/video-info` endpoint
- [x] `PlaylistImportJobServiceTest` covers raw video info landing on new items and resolved song details appearing in the job DTO
- [x] A new `import/youtube/page.test.tsx` covers the resolved-row and still-processing-row rendering, including the raw-title fallback

## Gameplay playtest findings (round flow, DJ audio, design match)

Reported from a live playtest: audio streaming never reaches other players, "Open on YouTube" opens two tabs, the timeline sits left instead of centered and can't be scrolled, placement looks nothing like the mockups, and most gameplay screens differ from `docs/design/source/GameSession*.dc.html`. Each item below is confirmed against the running stack and the code. Rules follow `GAME_DESIGN.md` and `DECISIONS.md` where a mockup's copy predates them (the betting mockups still describe one bettor per round; betting is one bet per gap).

Round flow and session data (backend, `fix/gameplay-round-flow`):
- [x] Opening the betting window publishes no session event, so every client stays on the countdown view until the reveal. Publish a `BETTING_OPENED` event when the window opens
- [x] Reveal, scoring, and the next round all run in one call chain, so the reveal state is never visible. Hold the scored round for a fixed reveal interval before advancing, and expose when the next round starts
- [x] `RoundDTO` carries no deadlines, so no client can render the countdown or the betting timer. Add the lock-in time, betting-window end, and next-round start
- [x] `PlayerCardDTO` carries no artist or card color, so timeline cards print the title twice in one fixed palette. Add the artist credit and the song's color
- [x] The DJ view in the mockup shows the current song's card; `RoundLinkOutDTO` carries only the video. Add artist, title, year, and color for the DJ only
- [x] Spectators have no way to see the active player's drag before lock-in. Relay the active player's placement preview over the session's round topic, never persisted
- [x] Session and group broadcasts go out before their transaction commits, so a client refetching on the event can read the previous state and stay stuck on it. Broadcast after commit
- [x] Regenerate the frontend API client for the new fields

DJ link-out and audio (frontend, `fix/dj-link-out-and-audio`):
- [x] `window.open` with `noopener` returns `null` even when the tab opens, so the blocked-popup fallback also navigates the game tab to YouTube. The link-out is now a real anchor opening one new tab
- [x] Tab audio capture only starts when the DJ is already in voice, and it runs after `window.open` consumed the click's user activation, so the capture request fails. Request the capture from its own click, join the voice room for the DJ if needed, and keep the warning visible before sharing
- [x] The lock-in cutoff tears down the active player's whole voice connection. Mute only the incoming song audio for the active player until the round ends, and keep voice chat working
- [x] The voice mesh listens for `VOICE_PRESENCE_CHANGE` while the server sends `VOICE_PRESENCE_CHANGED`, so no member list ever refreshes and the offering member never learns about later joiners. Refresh the member list on the real event
- [x] Signals sent before the signaling socket connects are lost, candidates arriving before their offer are rejected, and the signaling client reconnects on every callback change. Keep one client per voice session, buffer early candidates, and retry an offer that never connects
- [x] A player without a usable microphone (plain-HTTP LAN, refused permission) can't join voice at all, so can't hear the DJ. Join as a listener instead
- [x] The join rail only shows on the lobby page, so a remote player can't join voice from the game. Show it on the game page too
- [x] Every player fetches the DJ-only link-out while the session loads, because an undefined player id equals an undefined DJ id. Require a resolved player first

Gameplay screens against the mockups (frontend, `fix/gameplay-screens-match-design`):
- [x] Round intro: first-round countdown with the first DJ and first turn, per `GameSessionRoundIntro*`
- [x] Header: round title with the per-state status line, playlist chip with name and song count read from the group's playlists, per every `GameSession*` mockup
- [x] Timeline: centered track, edge fade, working previous/next scroll, cards show artist, year, and title in the song's color
- [x] Placement: pointer drag of the mystery card, the timeline opens a dashed gap under the pointer with tilted neighbors, dropping keeps the card movable with a "Lock in answer" action, keyboard placement kept, per `GameSessionCardDragging*`, `GameSessionCardDropped*`, `GameSessionCardLocked*`
- [x] Spectator view: the active player's live drag gap, per `GameSessionCardDraggingSpectator*`
- [x] DJ view: the song card beside the "Open on YouTube to play" action and the audio-sharing warning, per `GameSessionDJ*`
- [x] Betting: countdown ring before the window, betting timer, coin dragged into a gap, placed bets shown as coins with the bettor's initial, skip action, per `GameSessionBetting*`
- [x] Reveal: the card lands in the timeline with the outcome line and a "Next turn starts in" pill with a progress bar, per `GameSessionReveal*`
- [x] Footer: DJ and turn pill, token coin stack (sitting out while it's the player's own turn)
- [x] Turn banner centered above the header instead of overlapping it; guess boxes hidden for the DJ and closed after lock-in
- [x] Fix the literal `&apos;` rendered in the countdown status line
- [x] The gameplay end-to-end specs log in through a password label that now also matches the show-password toggle, mock the link-out at a path the API never serves, and expect the next round the moment a round scores. Match the current login field, the real link-out path, and the reveal hold

Tests:
- [x] Backend: service tests for the betting-opened event, the reveal hold before the next round, the placement preview relay, and the new DTO fields
- [x] Frontend: unit tests for the link-out helper, the DJ silencing rule, listen-only joining, and the DJ share request
- [x] Frontend: unit tests for the session page's per-phase rendering and the gameplay helpers
- [x] Rendered comparison of every gameplay state against its mockup, dark and light, on a live three-player session

## Security and bug audit (2026-09)

A full-app audit of the core service, the AI microservice, and the frontend, against `dev` plus the open gameplay fix branches. The two two-factor findings are confirmed against a running stack; the rest are confirmed by reading the code unless marked unverified. Batches are ordered by severity; each is its own `fix/*` branch.

Batch 1, authentication (critical):
- [x] The two-factor pending token issued after a correct password is accepted as a full access token: `JwtUtil.validateToken` checks only the subject and expiry, and neither `JwtAuthenticationFilter` nor `StompAuthenticationChannelInterceptor` rejects the `two_factor_pending` token type. A password alone reaches every authenticated REST endpoint and WebSocket. Reject any token carrying a non-access token type everywhere a real access token is expected
- [x] `POST /auth/2fa/setup` sets `twoFactorEnabled` to false on an account that already has two-factor on, with no password or code, which bypasses the password-or-code rule on `/auth/2fa/disable`. Refuse setup while two-factor is enabled, or require the same proof `disable` does
- [x] `/auth/**` is exempt from CSRF while production cookies are `SameSite=None`, so the cookie-authenticated `/auth/2fa/setup`, `/auth/2fa/confirm`, `/auth/2fa/disable`, and `/auth/logout` accept cross-site requests. Require the CSRF token on every `/auth` endpoint that acts on an existing session
- [x] Two-factor codes can be replayed within their time step. Record the last accepted time step per user and reject a repeat
- [x] Login and two-factor verification are limited per IP only. Add a per-account failure limit with a cool-down

Batch 2, WebSocket authorization (critical):
- [x] STOMP authenticates only CONNECT; SUBSCRIBE is never authorized, so any logged-in user can subscribe to another group's chat, voice, settings, and membership topics and another session's round and ended topics by id. Authorize every SUBSCRIBE against group membership or session player membership
- [x] `VoiceSignalingController` relays every offer, answer, and ICE candidate (which carry players' IP addresses) to the whole group voice topic and relies on the client to filter by target. Deliver each signal only to its target member through a user destination
- [x] Subscribing to a session's round topic registers presence in `SessionPresenceRegistry` without checking the subscriber is a player in that session. Register only players

Batch 3, dependencies (critical):
- [x] `next` 16.3.2 is inside the range of published unauthenticated remote code execution advisories (16.0.0 to 16.3.2, including the Image Optimization API). Upgrade to a patched release
- [x] `npm audit` also reports high-severity `sharp` (libheif) and `fast-uri` advisories and a moderate `baseline-browser-mapping` one. Upgrade them
- [x] `npm audit` now also reports a critical `orval` advisory (fixed in 8.37.0, which also clears the high `js-yaml` one it pulls in), high `brace-expansion` and `browserslist` advisories, moderate `@humanfs/node`, `hono`, and `qs` ones, and a low `postcss-selector-parser` one. Upgrade them, and regenerate the API hooks with the upgraded `orval` so the generated code matches it
- [x] The AI microservice's dependencies are unpinned `>=` ranges with no lockfile. Pin them with a lockfile so builds are reproducible and auditable

Batch 4, game session reliability (critical and high):
- [x] `GameSessionService.reconnectPlayer` has no caller, so a player whose socket closes once (a reload, navigating away and back) stays `isConnected: false` with `disconnectedAt` set for good. An active player who reloads mid-turn is marked `Left` 90 seconds later while playing, and once every player has closed a socket at any point `zeroConnectedSince` sticks and the session is abandoned 10 minutes later mid-game. Call it when a player's socket subscribes to the round topic, and only mark a player disconnected once their last socket for that session closes, since each client holds several
- [x] A session starts with as few songs as players plus one, and when the queue empties `popNextSongId` throws inside the scheduled round advance: the session is never completed or abandoned and every client stays on the reveal. End the session with the current standings when no song remains, and raise the start threshold so a typical game can reach the win condition
- [x] Round timers, group lifecycle timers, player presence, and session results are held only in memory, and nothing recovers them on startup. A restart strands in-flight rounds in `COUNTDOWN`, `BETTING`, or `SCORED` and loses results. Reschedule pending round and group effects from persisted state on startup
- [x] An active player who stays connected but never places a card holds the round forever; the turn timeout only starts on disconnect. Add an idle placement timeout
- [x] `skipBetting` accepts any player, including the active player and the DJ, so one player can end everyone else's betting window. Limit it to eligible bettors, and decide whether it takes every eligible bettor or one
- [x] Every repeated correct artist or title submission increments the session-long leaderboard tallies again. Count each artist and title at most once per player per round
- [x] Guess results are never sent back, so neither the guesser's correct/incorrect animation nor the "guessed the artist" toast from the mockups can render. Deliver each guess result to its guesser, and broadcast a correct guess without the answer

Batch 5, data access and integrity (high):
- [x] `GET /api/sessions/groups/{groupId}/results` has no membership check, and group ids are sequential, so any logged-in user can read any group's results. Restrict it to the session's players
- [x] `PlaylistService.updateSong` edits the shared catalog `Song` row. Adding an existing YouTube id to any playlist links that row, so a user with write on their own playlist can change the year or title of an unverified song in every other playlist and game using it. Stop direct edits of a song linked to playlists the editor can't write, or route them through the report flow
- [x] `GET /api/playlists/{playlistId}/cover` is public, so a private playlist's cover is readable by anyone with its id. Apply the playlist read check, or confirm covers are meant to be public
- [x] Group display name and avatar URL on create and join have no length or format validation. Add bounds, and restrict avatar URLs to the schemes and hosts the app serves

Batch 6, resource abuse (high):
- [x] `PixelArtImageService` decodes an upload in full before checking its dimensions, so a small image declaring huge dimensions can exhaust memory. Read the dimensions through an `ImageReader` before decoding
- [x] `POST /api/bulk-import` takes an unbounded list of ids plus an expanded playlist and resolves every unknown one synchronously through paid OpenAI and YouTube calls, and checks write access on the target playlist only after that work. Cap the batch size, add a per-user daily quota, and check target access first
- [x] The background playlist import (`POST /api/playlists/{playlistId}/import-jobs`) resolves the same way through the same paid calls with no cap or quota, so the cap and quota also apply there, shared with the bulk import through one per-user daily count
- [x] The group join code is four letters with no join-attempt limit beyond the general request limit, and groups have no kick, so strangers can guess into open lobbies and can't be removed. Add a join-attempt limit and an admin kick
- [x] A removed member keeps receiving group topic messages on subscriptions made before the kick, and could rejoin with the same code. Close the removed user's sockets so every group subscription has to be authorized again, and refuse a removed user's rejoin for the life of the group. The lobby gets a remove control for the admin, and the removed member's page falls back to the group unavailable state

Batch 7, error handling and redirects (high and medium):
- [x] `GlobalExceptionHandler` maps every `RuntimeException` to 400 with its raw message, so Spring's `AccessDeniedException` returns 400 instead of 403, `ResponseStatusException` loses its status, and internal messages (database constraint names, PDF failures) reach clients. Map the specific exceptions to their statuses and return a generic message for everything else
- [x] The `returnTo` checks in `ReturnToOAuth2AuthorizationRequestResolver`, `OAuth2AuthenticationSuccessHandler`, and `frontend/lib/return-to.ts` reject `//` but accept `/\`, which browsers treat the same way, so a crafted login link can likely redirect off-site after sign-in (unverified). Reject backslashes and any value that resolves to another origin
- [x] Without a Resend key, verification and password-reset links are written to the application log, so anyone with log access can take over an account. Refuse to start in production without an email key, and never log the link
- [x] With the generic 500 fallback, refusals thrown as `IllegalArgumentException` (a wrong two-factor code, an empty chat message, an out-of-range win condition), an expired refresh token, two-factor confirm before setup, and an empty playlist export would all read as server errors. Map `IllegalArgumentException` to 400 and give the others their own client status
- [x] `returnTo` also accepts tabs and newlines, which browsers strip, so `/\t/host` becomes `//host`. Reject control characters on both sides

Batch 8, hardening (low):
- [x] The frontend sends no Content-Security-Policy, `frame-ancestors`, or `Referrer-Policy`. Add them in `next.config.ts`
- [x] The results CSV export writes display names without neutralizing leading `=`, `+`, `-`, or `@`, so a name can run as a spreadsheet formula. Prefix such cells
- [x] Swagger UI and `/v3/api-docs` are public in production. Disable them outside development
- [x] The AI microservice compares the internal API key with `!=` and would accept an empty header if the key were left blank, and exposes `/metrics` and the FastAPI docs unauthenticated. Use a constant-time compare, refuse to start with an empty key, and restrict or disable those routes
- [x] `GroupService.joinGroup` checks the 8-member cap without a lock, so concurrent joins can exceed it. Enforce the cap atomically
- [x] The join lock was put on the shared invite and join code finders, so the read-only invite preview ran `SELECT ... FOR UPDATE` in a read-only transaction, which Postgres refuses, and the invite link page failed. Lock through finders only the join uses
- [x] The CSP left the API origin out of `img-src`, blocking custom playlist covers and user avatars served by the API, and blocked React's development-only `eval`. Allow both
- [x] With `/metrics` gone from the AI service, the Alloy scrape in `observability/alloy/config.alloy` gets a 404 and AI metrics stop reaching Grafana. Expose the metrics again behind the internal key, or on a port only the scraper reaches, and update the scrape config

Existing test failures:
- [x] `frontend/app/(app)/groups/[groupId]/page.test.tsx` never finishes and pins a worker, which stalls `npm run test`
- [x] `CatalogSeedingIntegrationTest` fails two cases on `dev` with a `TransientPropertyValueException` (a `Song` referencing an unsaved `User`)

Tests:
- [x] Batch 1: integration tests that a pending token is refused on REST and STOMP, that setup can't disable two-factor, that cross-site `/auth` requests without a CSRF token are refused, that a replayed code is refused, and that repeated failures lock the account temporarily
- [x] Batch 2: integration tests that a non-member's SUBSCRIBE to group and session topics is refused and that a voice signal reaches only its target
- [x] Batch 3: the frontend build, lint, and unit and end-to-end suites pass on the upgraded dependencies, and `npm audit` reports no high or critical advisory
- [x] The frontend build fetched Google Fonts through `next/font/google`, and a change in Google's responses to CI made Turbopack fail to resolve the font files, breaking every frontend build. Serve the four font families from the repo with `next/font/local` so the build makes no font requests, and confirm a clean build and the unit suite pass
- [x] The e2e login helpers wait for the `/playlists` load event with `page.waitForURL`, and in a full local run one or two login-dependent specs (the two-player round, and sometimes core flows) time out there even though the page has already reached `/playlists`. The same spec fails the same way on `dev` before the batch 3 upgrades. Find what holds the load event open and make the login wait on the rendered page instead
- [x] Batch 4: service tests for reconnect on subscribe, disconnect only after the last socket, graceful completion on an empty queue, startup rescheduling, the idle placement timeout, skip-betting eligibility, once-per-round tallies, and guess result delivery
- [x] Batch 5: integration tests that non-members can't read results, that a shared song can't be edited through another user's playlist, and that invalid display names and avatar URLs are refused
- [x] Batch 6: unit tests that an oversized-dimension image is refused before decoding, and integration tests for the bulk import cap, quota, and up-front access check
- [x] Batch 6: service tests for the background playlist import cap and quota, the join-attempt limit, the admin kick (admin only, not while a session runs, the kicked user can't rejoin), and closing a kicked user's sockets
- [x] The batch 5 display name pattern uses Java's `\p{Cntrl}`, which the OpenAPI spec publishes unchanged and the generated zod schema compiles as a JavaScript `u` regex, which throws on load. Use `\p{Cc}`, valid in both, and regenerate the client
- [x] Batch 6: frontend tests for the lobby kick control and the import page showing the server's refusal message
- [x] Batch 7: handler tests for each mapped status and the generic message, and unit tests for `returnTo` rejecting `/\` and other-origin values on both sides
- [x] Batch 8: tests for CSV cell neutralizing, the AI key compare and empty-key startup refusal, and the atomic group cap

## Docs: sync project documentation with current code

- [x] Verify every in-scope task and story status against the current `dev` code, tests, migrations, and endpoints (controllers, services, frontend routes, and Flyway migrations through V27)
- [x] Correct in-scope reference docs, README.md, CONTRIBUTING.md, and ai/spikes/README.md where they contradict the current implementation
- [x] Run `python scripts/archive_completed_tasks.py` after all verified TASKS.md updates (no eligible section to archive)
- [x] Review the documentation diff for stale claims and the repository writing rules

### Open implementation gaps found in this pass

- [x] Add `POST /api/groups/{groupId}/members/{memberId}/remove`, restricted to the group admin, and close the removed member's active group sockets (`GroupController`, `GroupService`, and `GroupMemberRemovalListener`)
- [x] Protect the AI service's `/metrics` route with `X-Internal-Api-Key` and disable its interactive API documentation outside development (`ai/app/main.py`)
- [x] Disable Swagger UI and `/v3/api-docs` outside development (`application-prod.properties`)
- [x] Add the CSP, `frame-ancestors`, and `Referrer-Policy` headers in `frontend/next.config.ts`
- [x] Replace `next/font/google` with checked-in local font assets so frontend builds do not request Google Fonts (`frontend/app/fonts` and `frontend/app/layout.tsx`)
- [x] Cap each bulk or background playlist import at 200 songs and enforce a shared 500-new-songs-per-user daily limit (`ImportQuotaService`)
- [x] Limit group join-code attempts to 10 per 10 minutes (`GroupService`)
- [x] Require a session song pool of at least the player count times the configured win condition (`GameSessionService.requireEnoughSongs`)
- [x] Map validation failures to 400, access denial to 403, conflicts to 409, rate limits to 429, and unexpected failures to a generic 500 response (`GlobalExceptionHandler`)

## Story 9: DJ real YouTube link-out

Stories 10, 11, and 39 have all shipped (backend). Story 9's draft tasks confirmed accurate against the real code: no DJ view exists in the frontend, the backend session model tracks the DJ per round but no link-out, audio capture, or DJ-role enforcement is built. Ready.

The DJ's only in-app action is "Open YouTube Link"; playback, pausing, and closing the tab or app all happen on YouTube itself, never mirrored into the game. The round's own flow, the betting countdown and window, the reveal, and advancing to the next player, runs automatically off timers the game already has once the active player locks in a placement, with no manual trigger from the DJ or any player (see `GAME_DESIGN.md`'s Roles section and story 10's automatic-reveal task).

Backend slice (this batch). The DJ needs the current round's YouTube watch URL to link out, and the round DTO deliberately withholds a song's `youtubeId` until the reveal, so playback data reaches only the DJ and only during the playback window. `GET /api/sessions/{sessionId}/link-out` returns the current round's video id and canonical watch URL, restricted to that round's DJ and refused once the round is REVEALED or SCORED. The watch URL is built by `YoutubeLinkParser.buildWatchUrl` from the stored video id rather than assembled inline. Round flow stays driven by placement-lock-in timers, so "the DJ opened the link" needs no server-side state and belongs to story 28 along with the rest of the frontend. The audio-stream cutoff on guess lock-in is a client reaction to the existing `GUESS_LOCKED` broadcast, so it too is a story-28 concern with no new backend state.

- [x] Backend: expose the current round's YouTube link-out (video id plus canonical watch URL) to the round's DJ, gated so only that DJ can fetch it and only before the reveal (`GameSessionService.getCurrentRoundLinkOut`, `GameSessionController` `GET /api/sessions/{sessionId}/link-out`, `RoundLinkOutDTO`)
- [x] Backend: build the watch URL from the stored video id through `YoutubeLinkParser.buildWatchUrl` rather than a hardcoded URL string
- [x] Build the DJ view: an "open in YouTube" link-out for remote sessions, opening a new browser tab, never an embedded player, behind an explicit "Open YouTube Link" action (story 28) (done: the session page's "Open on YouTube to play" link-out, `app/(app)/sessions/[sessionId]/page.tsx`)
- [x] Add a UI warning shown alongside that action, explicit that clicking it starts broadcasting the DJ's tab or system audio to the rest of the group (story 28) (done: "Shares your tab or system audio with the group." beside the share action on the session page)
- [x] Wire WebRTC tab audio capture to that new tab and stream it to the other players, starting only once the DJ has actually opened the link, not before (story 28) (done: `use-voice-mesh.ts` tab-audio capture, started from the DJ's click)
- [x] Add deep-link handling for in-person sessions (Android intent, iOS universal link, fallback to a plain browser link) (story 28) (done: `lib/youtube-link-out.ts` builds the Android intent, the iOS universal link, and the plain-link fallback)
- [x] Wire the active player's audio-stream cutoff over WebSocket: cuts off immediately on guess lock-in, regardless of what's still playing on the DJ's end (story 28, client reaction to the existing `GUESS_LOCKED` broadcast) (done: `use-voice-mesh.ts` silences the DJ for the active player from lock-in until the next round)
- [x] Backend: restrict the link-out to the DJ role specifically, a non-DJ player's or non-member's attempt is rejected

Tests:
- [x] Unit test: `YoutubeLinkParser.buildWatchUrl` produces the canonical watch URL and rejects a non-video-id input (`YoutubeLinkParserTest`)
- [x] Integration test: the round's DJ fetches the link-out and gets the correct watch URL for the current round's song; a non-DJ player is denied; a non-member is denied; the link-out is refused once the round is revealed (`GameSessionLinkOutIntegrationTest`)
- [x] Unit test: the audio-stream cutoff fires on guess lock-in regardless of playback state, and only for the active player's stream (story 28) (done: `use-voice-mesh.test.ts`, "silences the DJ for the active player from lock-in until the next round")
- [x] Frontend test: the "Open YouTube Link" action shows the audio-sharing warning before WebRTC tab capture starts (story 28) (done: the session page test "asks the voice sidebar to share tab audio from the DJ's own click")
- [x] Integration test: deep-link handling falls back to a plain browser link when the YouTube app isn't installed (story 28) (done as a unit test: `lib/youtube-link-out.test.ts` covers the Android intent's encoded browser fallback)

## Story 13: Group-scoped text chat

Checked against real code: no chat model or endpoint exists. Blocked on story 11 (WebSocket layer) and story 39 (group): chat is scoped to the group's lifetime, not the game session's, and rides the WebSocket layer. Both have now shipped (backend). Draft tasks confirmed accurate: no `ChatMessage` entity or send/receive endpoint exists. Ready.

- [x] Implement `ChatMessage` as an ephemeral Postgres row (sender, group, body, timestamp). Built as `ChatMessage` with a `group_id`, `sender_id`, `content`, and `createdAt`, table `chat_messages` in migration `V14`, scoped to the group's lifetime rather than a game session's.
- [x] Client-to-server STOMP channel to send a message, riding the WebSocket layer built in story 11. `GroupChatController` maps `/app/groups/{groupId}/chat` (destination `GroupDestinations.chatDestination`), resolving the sender from the socket's authenticated principal the same way `GameActionController` does.
- [x] Broadcast new messages to the group's STOMP topic. `ChatService` sends the persisted message to `GroupDestinations.chatTopic` through `SimpMessagingTemplate`, serializing with the application `ObjectMapper` for the same reason `GroupBroadcastListener` does.
- [x] Load message history when a client joins or reconnects to a group. `GET /api/groups/{groupId}/chat/messages` returns the most recent messages, member only, bounded by a named page-size constant.
- [x] Purge chat history when the group is deleted, matching the group's ephemeral lifecycle. The `chat_messages` group foreign key is `ON DELETE CASCADE`, so both the expiry sweep and an admin's final leave clear a group's messages with the group.
- [x] Message length limit (500 characters) and a per-user send rate limit (5 messages per 10 seconds) to prevent spam within a group. Enforced in `ChatService` against named constants, reusing `RateLimiterRegistry`; a breach rejects the send and writes the stubbed `TODO: story 34` rate-limit event through `AbuseVisibilityEvents`.
- [x] Frontend: semi-transparent bottom-left overlay, toggled by a keybind or a clickable button, rather than a persistent input field, plain username-and-message lines, no threading (story 28, see `GAME_DESIGN.md`'s Interaction and animation section) (superseded: the chat panel floats above its button per LAN playtest batch 4)

Tests:
- [x] Unit tests for the message length limit and the per-user send rate limit, including the boundary values (`ChatServiceTest`: at-limit passes, over-limit rejects, blank rejected, under the rate limit passes, over it rejects and fires the stubbed event, and the limit is per user)
- [x] Integration test: message history loads correctly on join and on reconnect (`GroupChatIntegrationTest`: a member reads history most-recent-first, a non-member is denied)
- [x] Integration test: chat history is gone once the group is deleted (`GroupChatIntegrationTest`: the expiry sweep removes the group and its chat rows)

## Story 39: Group

Checked against real code: no group model exists, this is greenfield work. Based on `ARCHITECTURE.md`'s Group shape and lifecycle, and `GAME_DESIGN.md`'s Groups section.

- [x] Implement `Group` and `Member` as ephemeral Postgres rows; `Member` carries a per-group display name and avatar, separate from the user's account profile
- [x] `POST` endpoint to create a group; creator becomes admin
- [x] Enforce one active group membership per user
- [x] Generate a unique 4-letter join code alongside the existing invite link when a group is created
- [x] `POST` endpoint to join a group via invite link or join code, only while the group hasn't started a game session yet
- [x] On join, prompt for a per-group display name and avatar, defaulting to the user's account values but editable; other members only ever see this per-group identity, never the account profile
- [x] Settings (playlist(s), DJ mode, win-condition card count), editable by the admin only, broadcast to all members in real time. The data model and the admin-only update endpoint (`GroupService.updateGroupSettings`) persist correctly; `updateGroupSettings` now publishes a `SETTINGS_CHANGED` event story 11's `GroupBroadcastListener` forwards to the group's settings STOMP topic, see `DECISIONS.md`.
- [x] Chat available from group creation, stored for the life of the group. Backend built under story 13, which owns `ChatMessage` and send/receive/persistence; the chat overlay UI stays with story 28. `Group` uses a plain `Long` primary key, which is all `ChatMessage` needs to attach to it. See `DECISIONS.md`.
- [x] Voice joinable and leavable at any time (see story 12 for the WebRTC mechanics). Built as a plain `isInVoice` presence flag on `Member` plus join/leave-voice endpoints that flip it; the actual WebRTC mesh/signaling belongs to story 12, blocked on this story and story 11 both shipping. See `DECISIONS.md`.
- [x] 30-minute timer from group creation to the admin starting a game session, delete the group if it fires
- [x] Admin action to start a game session (see story 10), locks the group to new members. Only the group-side state transition (`GroupService.startGameSession`) exists; story 10's own session model doesn't, so nothing calls this yet outside tests.
- [x] 30-minute timer from a game session ending to the admin starting another, delete the group and remove every member if it fires. Both timers share one `expiresAt` column swept by a scheduled job (`GroupExpirySweeper`); `GroupService.recordGameSessionEnded` is the extension point story 10 calls once a real session ends, restarting this timer. See `DECISIONS.md` for the sweep-versus-per-instance-timer design choice.
- [x] Explicit leave vs. disconnect: disconnect only flips `isConnected`, explicit leave removes membership
- [x] Admin explicitly leaves: promote the next-earliest-joined member to admin, or delete the group if none remain
- [x] Admin action to voluntarily promote another member to admin at any time, independent of leaving
- [x] On app load, check the logged-in user's active group membership and prompt to return or leave, no link-based reconnect
- [x] Frontend: visually mark the admin, a crown icon, distinct from regular members. Deferred: this batch is backend-only, the frontend gets a full redesign under story 28. (done: the lobby's `Crown` icon on the admin member)

Tests:
- [x] Unit tests for join-code generation: uniqueness, and the 4-letter format
- [x] Unit tests for the one-active-group-per-user constraint
- [x] Unit tests for per-group profile isolation: a member's account profile is never exposed through group-scoped endpoints, only their per-group identity
- [x] Unit tests for admin transfer: both the explicit-promote action and the auto-promote-on-leave path, including the no-members-remain deletion case
- [x] Integration test: full group lifecycle, create, join via both invite link and join code, admin-only settings update persists, admin starts a session, group locks to new members. The live-broadcast half of the settings update isn't tested, there's no WebSocket layer yet to broadcast over, see the settings task note above.
- [x] Integration test: both 30-minute timers, pre-session and between-sessions, including that they don't fire early or fail to fire
- [x] Integration test: explicit leave removes membership while disconnect only flips the connection flag

## Story 46: Playlist membership: owner/admin, granular permissions, kick and ban, per-playlist identity

Surfaced during story 28's design pass on the Edit playlist and Join by invite screens, not part of the original backlog mapping. Backend built on `feature/playlist-membership`; the Edit playlist member list is implemented in story 28, while the Join by invite identity step remains open. See `DECISIONS.md`'s 2026-09 "Playlist membership" entry for the decided shape.

- [x] Add an owner/admin concept to `Playlist`: an `ownerId` (or equivalent), set to the creator on creation; only the owner can rename, change cover/color/description, toggle `isPublic` (story 30), delete the playlist, or manage other members
- [x] Replace the plain `Playlist.users` many-to-many with a `PlaylistMembership` entity (playlist, user, `canRead`/`canWrite`/`canDelete` booleans, joined-at, per-playlist display name and avatar), coordinate with story 15 since both touch `Playlist`'s relations
- [x] Migration for existing data: no pre-story-46 playlist or song has a real owner to assign, so the migration clears every existing playlist and song rather than backfilling a guessed one; users are untouched
- [x] The owner can leave a playlist at any time; if other members remain, leadership passes automatically to whichever member joined earliest, a playlist with other members left is never without an owner
- [x] Add an owner-only endpoint to transfer ownership to any current member at any time; the previous owner stays on as a regular member with their existing grants
- [x] Gate `PlaylistService`'s existing access checks by the new grants: reading requires `canRead`, adding a song requires `canWrite`, removing a song requires `canDelete`; an owner always has all three implicitly
- [x] Add owner-only endpoints to update a member's `canRead`/`canWrite`/`canDelete` grants independently, each revocable without affecting the others
- [x] Add a kick endpoint (owner only): ends the membership, the existing invite link or code still lets the kicked user rejoin
- [x] Add a `PlaylistBan` entity (playlist, user, banned-at) and a ban endpoint (owner only): ends the membership and blocks that user's future join attempts against this playlist
- [x] Update the join-by-invite endpoint to reject a banned user's join attempt, and to accept the per-playlist display name/avatar submitted with the join request, defaulting to the account's own when not overridden
- [x] Frontend: Edit playlist's member list (per-member read/write/delete toggles, kick and ban actions), owner-only, already designed
- [x] Frontend: Join by invite's identity step (avatar and display name, pre-filled from the account, editable before joining), already designed (done: `app/(join)/playlists/join/[inviteCode]/page.tsx` pre-fills and edits the display name and avatar)

Tests:
- [x] Unit tests for the owner-only gate: every owner-only action (rename, cover/color/description, public toggle, delete, kick, ban, grant changes) rejects a non-owner member
- [x] Unit tests for each of the three grants enforced independently: a member with `canRead` false can't view, `canWrite` false can't add a song, `canDelete` false can't remove one, and combinations of the three don't interfere with each other
- [x] Unit tests for kick versus ban: a kicked user's subsequent join-by-invite succeeds, a banned user's is rejected
- [x] Integration test: full lifecycle, join with a custom per-playlist identity, owner revokes a grant, the affected action is blocked, owner kicks the member, the member rejoins successfully, owner bans a different member, that member's rejoin attempt is rejected
- [x] Integration test: the migration clears every pre-existing playlist and song and leaves users untouched
- [x] Unit tests: the owner leaving a playlist with other members promotes the earliest-joined remaining member; the owner leaving alone deletes the playlist; a non-owner leaving never changes ownership
- [x] Unit tests: ownership transfer moves the owner to the chosen member and the previous owner stays a member; a non-owner can't transfer ownership; transferring to a non-member is rejected

## Story 14: Song search by link or keyword before submission

Checked against real code: `SongRepository` has zero custom query methods, no backend search capability exists. The only "search" today is `DataTable`'s client-side substring filter over an already-loaded playlist's songs, not a real query.

Backend-only for this batch, matching how the song-genre-and-print-redesign batch split its own backend/frontend work: the frontend is implemented under story 28 against the mockups in `docs/design/source/`. The remaining search wiring and broader state coverage stay tracked here for traceability and are completed or verified through story 28. See DECISIONS.md for the search-scope decision.

- [x] Add a backend search endpoint, `SongRepository` has no query methods to build on today (`GET /api/songs/search`, the first top-level `/api/songs/...` route)
- [x] Support search by artist/title keyword and by YouTube link/ID (the link-parsing logic already exists client-side as `extractYoutubeId` in `AddSongForm.tsx`; replicated server-side as `YoutubeLinkParser`)
- [x] Decide search scope: within one playlist, across the user's playlists, or catalog-wide, affects both the query and which of `PlaylistService`'s access checks apply (catalog-wide search would need one, since it isn't a per-playlist access check). Decided catalog-wide, see DECISIONS.md
- [x] Story 28: Wire `AddSongForm.tsx`'s submission flow to check search results first, so a song already in the catalog isn't resubmitted as a near-duplicate (distinct from story 16's pgvector-based similarity check; this is a plain keyword/link pre-check)
- [x] Story 28: Add the frontend search UI, replacing or extending the current client-side-only title filter in `DataTable`

Tests:
- [x] Unit tests for the search query: keyword matching and YouTube link/ID matching
- [x] Integration test: search results respect the chosen scope's access checks (catalog-wide plus plain authentication: any authenticated user can search the whole catalog, an unauthenticated request is rejected)
- [x] Deferred to story 28: Frontend test: the search UI returns and displays results correctly (done: `SongSearchStep.test.tsx`)

## Story 17: Community song reports and confirmations

Depends on story 40 for the admin review surface, which now owns the `ADMIN` role and access check absorbed from story 19. Resolution stays fully manual: an admin decides every report, nothing here auto-changes `verificationStatus` on its own, see `DECISIONS.md`. Every card is reportable, including `VERIFIED` ones. Story 40's `ADMIN` role, `AdminAccessGuard`, and `AdminAccessRequiredException`-to-403 mapping have landed on `dev`; the admin endpoints below reuse them. All frontend affordances (report button, thumbs-up, review surface UI) belong to story 28 per this file's preamble policy. The report-submitted abuse-visibility event is a stubbed structured log line marked `TODO: story 34` until story 34's event pipeline ships, per the standing policy above.

- [x] Add a `SongReport` entity (reporter, song, message, suggested correct year, sources, status), unique per reporter per song
- [x] `POST /api/songs/{songId}/reports` to submit a report, available to any authenticated user, on any card regardless of `verificationStatus`; fires the stubbed report-submitted event
- [x] Add a report button to the song detail page (`SongReadOnlyView.tsx`), available on every card regardless of `verificationStatus` (story 28)
- [x] Add a `SongConfirmation` entity (user, song, timestamp): the community thumbs-up, distinct from a report, one per user per song
- [x] `POST /api/songs/{songId}/confirmations` to submit a confirmation, accepted only on `NEEDS_REVIEW`/`MANUAL_ENTRY` cards
- [x] Add a thumbs-up affordance to the song detail page (`SongReadOnlyView.tsx`), visible only for `NEEDS_REVIEW` cards, "is this correct?" (story 28). `MANUAL_ENTRY` cards route to the editable `SongForm.tsx` instead of the read-only view, so the thumbs-up doesn't appear there; the report button and confirmation entity remain reachable through the API regardless
- [x] Admin review endpoint `GET /api/admin/song-reports/queue` (reuses `AdminAccessGuard`, non-admin gets 403) ordered by priority, not submission time:
  1. Converging reports: two or more independent reports on the same card suggesting the same year, ranked highest regardless of current `verificationStatus`, including `VERIFIED` cards
  2. Reported, no convergence (a single report, or several that disagree with each other): ranked below convergent reports, by `verificationStatus` (`MANUAL_ENTRY`/`NEEDS_REVIEW` before `VERIFIED`)
  3. Unreported `NEEDS_REVIEW`/`MANUAL_ENTRY` cards with at least one confirmation, ranked by confirmation count, a fast confirm rather than research
  4. Unreported `NEEDS_REVIEW`/`MANUAL_ENTRY` cards with no confirmations, ranked by `verificationStatus` alone (`MANUAL_ENTRY` before `NEEDS_REVIEW`)
  5. `VERIFIED` cards with no report never appear in the queue
- [x] Admin action endpoints (reuse `AdminAccessGuard`): `POST /api/admin/song-reports/{songId}/resolve` marks the open reports upheld and applies the admin's chosen corrected year (optional) and verification status (required, one of `VERIFIED`/`NEEDS_REVIEW`/`MANUAL_ENTRY`) unconditionally, overriding even a `VERIFIED` song's locked year and status. `POST /api/admin/song-reports/{songId}/dismiss` clears the open reports
- [x] The review endpoint exposes every signal behind a card's ranking (open report count, whether they converge and on what year, confirmation count) rather than a single opaque score, the admin makes the actual call
- [x] Review surface UI over the endpoint above (story 28) (done: the admin report queue at `app/(app)/admin/reports`)

Tests:
- [x] Unit tests for `SongReport` and `SongConfirmation` behavior: duplicate report/confirm prevention, confirmation rejected on a `VERIFIED` card
- [x] Unit tests for the queue-ranking logic covering all five priority tiers, including convergence overriding a `VERIFIED` card's default low priority
- [x] Unit test confirming the stubbed report-submitted event fires on submission
- [x] Unit tests confirming a resolve on a `VERIFIED` song overrides its locked year and status, a resolve with no corrected year leaves the year untouched, and a resolve with no open reports throws
- [x] Integration test: submitting a report end to end, visible on the admin review surface at the correct priority tier
- [x] Integration test: two reports on the same card suggesting different years don't count as convergence, and rank below a genuinely convergent pair
- [x] Integration tests: admin-only access enforced via `AdminAccessGuard` (non-admin gets 403 on the queue and on resolve), unauthenticated submission gets 401

## Story 18: Criteria for promoting a reported or newly submitted song to verified

Criteria decided, twice: an earlier `DECISIONS.md` entry ("Story 18: verification is a lock, not a score") was written without authorization and retracted; the actual criteria below are the ones later validated live against a real 70-song set (story 20's spike) and confirmed final. `TASKS.md` and `PROJECT_STATE.md` may still have stale references to the retracted entry's name, not yet cleaned up, don't trust a mention of that entry as meaning it exists. Story 23 landed `Song`'s `verificationStatus`, `confidence`, and `metadataRaw` fields, previously this story's blocker. The lock-evaluation logic and its wiring into story 40's submission pipeline are built and merged to `dev` (batch 20, `feature/verification-promotion`); the checked boxes below reflect that.

Final lock rule, validated: **only exact agreement among MusicBrainz, Discogs, and Wikidata locks with zero LLM involvement.** Anything short of that (partial agreement, a missing source, three-way disagreement) routes through Wikipedia (fetched and extracted via a dedicated LLM reading-comprehension call, DeepSeek-V4-Flash) and a four-source reconciliation call (gpt-5-nano) instead of a "2 of 3 plus an LLM judge" shortcut; that shortcut was never validated and is not what got built. Confirmed on real data: 53% of a 70-song test set locked with no LLM call at all, and the full pipeline (locked plus reconciled) hit 99% (69/70) accuracy, the one miss being a song no source had any data on at all.

- [x] Depends on story 23: `verificationStatus` field exists on `Song` before any of this can be implemented. It now does (`UNVERIFIED`/`VERIFIED`/`NEEDS_REVIEW`/`MANUAL_ENTRY`), matching this story's own state machine exactly
- [x] Add the lock-evaluation logic: given the release-year candidates from MusicBrainz, Discogs, and Wikidata, lock (set `verificationStatus` to verified, immutable from here) only when all three agree exactly; copy and adapt the validated logic in `ai/spikes/run_conditional_pipeline.py`
- [x] When the three don't agree, fetch and extract Wikipedia (the dedicated extraction prompt, `ai/spikes/combo_prompts.py`'s `build_wikipedia_extraction_prompt`, DeepSeek-V4-Flash) and run four-source reconciliation (`build_four_sources_prompt`, gpt-5-nano) to produce the year, confidence, and reasoning, sets status to needs-review, never silently promoted to verified even when the LLM answers with high confidence, the lock is reserved for source agreement alone
- [x] A genuine no-answer (no source, including Wikipedia, has anything at all) escalates to a human for manual entry of the release year, rather than guessing or leaving the song stuck. A manually-entered year gets its own status, below `needs-review`, the least-trusted tier the schema has, distinct from a year that at least one source or the LLM reconciliation actually produced
- [x] Once locked, no code path may overwrite the year, including story 17's community reports, a report against a locked song surfaces for admin judgment but can't auto-apply; enforced by `PlaylistService.EDITABLE_VERIFICATION_STATUSES` which already excludes `VERIFIED`
- [x] Wire this into story 40's submission pipeline (both the admin backlog drain and the on-the-spot path) as the step that runs immediately after source gathering, before any LLM reconciliation call, so the LLM is only invoked for the fraction of songs the lock doesn't resolve (done: `evaluate_lock` runs in `resolve_metadata` before any reconciliation LLM call)

Tests:
- [x] Unit tests for the lock-evaluation logic: exact 3-way agreement locks with no LLM call, every other combination (partial agreement, missing source, 3-way disagreement) routes to Wikipedia+reconciliation instead
- [x] Unit test confirming a locked song's year is immutable even via story 17's report path (superseded: resolving reports may override a locked year by design, covered by `SongReportServiceTest.resolvingReportsOnAVerifiedSongOverridesItsLockedYearAndStatus`)
- [x] Integration test: a submission with unanimous source agreement never triggers an LLM call at all (done as a unit test: `test_exact_agreement_locks_with_no_llm_call` in `ai/tests/metadata/test_verification.py`)
- [x] Integration test: a submission with no data from any source, including Wikipedia, routes to manual review rather than erroring or silently failing (done as a unit test: `test_all_sources_empty_routes_to_manual_review`)

## Spike: MusicBrainz and Wikidata sourcing

Handoff item 1. Story 25 (Discogs) is separate and already `Ready`. MusicBrainz, Wikidata, and Wikipedia are now implemented and wired into the metadata pipeline (`ai/app/metadata/sources/`), validated first through real experimentation against real submitted songs rather than guessed at.

- [x] Query MusicBrainz's live API against real submitted songs (42 total across a hand-picked mainstream/mid/niche/Romanian set and a real 34-song YouTube playlist): confirmed the release-group `first-release-date` field is reachable and correct, but only after also querying the parent album's release-group and taking the earliest of the two, a track-only query missed the true original date repeatedly (a niche track resolved to a 2019 reissue instead of 2011; 4 of 5 mismatches found against the real playlist were MusicBrainz alone disagreeing with Discogs/Wikidata/the video's own metadata, all consistent with this same track-only gap)
- [x] Query Wikidata's API against the same songs, decided: the `wbsearchentities`/`wbgetentities` REST actions, not SPARQL. Confirmed findings: search on the title alone (a combined "artist title" query returns nothing); `wbsearchentities` needs a wide result window, not just the top few, a common title can bury the real song 6+ results down (Katy Perry's "Dark Horse" ranked behind a Nickelback album, an unrelated film, and a restaurant); never fall back to an unrelated top-ranked result when nothing in the pool matches the artist, prefer no match over a wrong one; a song's own `P361` ("part of") claim can resolve its parent album directly, without needing to know or guess the album's title
- [x] Evaluate Apple's iTunes Search API as a candidate additional source: terms-of-use read done, rejected without live testing, its license is promotional/affiliate-only, see `DECISIONS.md`'s 2026-09 entry
- [x] Test multiple query-phrasing strategies per source: confirmed titles with a `(feat. X)`/`(ft. X)` clause return zero MusicBrainz and Wikidata matches until that clause is stripped (Discogs' search tolerates it fine as-is); confirmed native-script (non-romanized) titles work correctly when typed accurately, a niche track initially tested under a romanized guess found nothing, the same track under its real stylized title resolved correctly
- [x] Confirmed Discogs needs the same "check every candidate, take the earliest" treatment already applied to MusicBrainz: a track can belong to more than one distinct master (its own standalone-single release and the album it also appears on), each with its own year, trusting whichever master a search result lists first picked a 2015 remix single over the true 2014 album original for a real playlist song ("Hey Mama")
- [x] Fixed: Discogs' master resource uses `year: 0`, not null, for an unknown year (live-tested on "Titanium"), now treated as unknown rather than a literal date
- [x] Fixed: Wikidata's documented anonymous rate limit is 10 requests/minute, not the ~2/second this had been running at; a descriptive User-Agent isn't confirmed to buy the more lenient browser-identified tier, paced to the stricter number
- [x] Extract featured artists as a structured list (not just a stripped clause) when a title has a `(feat. X, Y & Z)` clause, feeds story 23's open question on multi-artist storage; verified against real playlist titles including mixed comma-and-ampersand lists and hyphenated names
- [x] A video's title and channel name don't always carry the real artist at all, confirmed on three real anime openings across three different channels (Crunchyroll, a Western licensor; TOHO animation, a Japanese broadcaster; and, contrast case, MAPPA's own studio channel and One Piece's official channel, which do embed artist and song directly in the title, just Japanese-formatted, not "Artist - Title"). Each of the two failing cases had the real artist only in the description, in a different format each time (an English "OP 2 'X' by Y" sentence; a mixed Japanese/English broadcaster paragraph that also carried a release date). Decided: don't regex per-channel description formats, they vary too much to keep up with case by case; extract title/artist/featured-artists from the raw title+channel+description via a structured-output LLM call instead, when the channel doesn't look like a real artist. This runs once per submission, so it's exactly the kind of call where story 20's cheap/free-LLM spike matters, not just the final synthesis step
- [x] Decide how the pipeline should call and reconcile MusicBrainz, Wikidata, and Discogs results against each other, see `DECISIONS.md`'s 2026-09 "Metadata pipeline call/reconcile shape" entry
- [x] Decided, final: the full patient/fast two-tier pipeline shape, model choices, and a fourth source (Wikipedia), all validated with real data against a 70-song set, not guessed at. See story 20's spike section for the full results (99% patient, 90% fast) and story 18 for the lock-evaluation logic this unlocks. Not revisited again barring a real problem found during implementation
- [x] Build `ai/app/metadata/sources/wikidata.py`, copy and adapt `ai/spikes/wikidata_spike.py`'s validated implementation (search/select/date-extraction logic, bot-password authentication, rate-limit pacing), following `youtube.py`'s pattern for HTTP client usage, timeout, and broad-exception-to-`UNKNOWN_DEFAULTS` fallback for anything the spike didn't need to handle. The track+album comparison uses the resolved track entity's own `P361` claim to find its parent album directly, rather than a separately-guessed album title
- [x] Un-stub `ai/app/metadata/sources/musicbrainz.py`, copy and adapt `ai/spikes/musicbrainz_spike.py`'s validated implementation (track+album query, `select_best_release_group`'s earliest-candidate selection, adaptive rate limiter)
- [x] Add `ai/app/metadata/sources/wikipedia.py`, a new source, doesn't exist yet: copy and adapt `ai/spikes/wikipedia_spike.py`'s validated implementation (full-text search, `select_best_page`'s track/album-aware disambiguation, lead-extract fetch). Unlike the other three sources, this one has no deterministic parsing step: it returns each matched article's lead-section prose as-is, the dedicated LLM extraction pass (`ai/spikes/combo_prompts.py`'s `build_wikipedia_extraction_prompt`) is story 18's scope, once story 23's schema exists for it to write a result to
- [x] Wire all three into `service.py`'s `_gather_all_metadata` and add matching `_append_musicbrainz_data`/`_append_wikidata_data`/`_append_wikipedia_data` sections in `prompt.py`, all three always show their section header even with no candidates, matching `ai/spikes/combo_prompts.py`'s validated reconciliation-prompt shape rather than omitting the section
- [x] Add `ai/app/clients/discogs_client.py` or equivalent, copy and adapt `ai/spikes/discogs_spike.py`'s validated implementation into story 25's `discogs.py` task, including the `masterless_release_years` fallback (a real, live-confirmed bug: releases with no linked master were silently discarding a correct year sitting right in the search result) (done: `ai/app/metadata/sources/discogs.py`, including `masterless_release_years`)

Tests:
- [x] Unit tests for `musicbrainz.py`, `wikidata.py`, and `wikipedia.py`'s request building, response parsing, and fallback behavior, mirroring `youtube.py`'s existing test pattern

## Spike: Local/cheap LLM option for bulk metadata processing

Handoff item 2. Its own branch, separate from the metadata-source spike, per the handoff's explicit instruction. Covers both hosted-API and locally-runnable options, any provider, closed or open-weight, the constraint is Pydantic-compatible structured output (`AGENTS.md`'s non-negotiable rule against regex-parsing LLM output), not a specific deployment shape.

Survey complete, verified against each provider's own official docs across three research passes. Shortlist, all confirmed with a hard structured-output guarantee (constrained decoding or strict JSON-schema mode, not best-effort JSON):

- ~~Zhipu/Z.ai~~, dropped on two independent grounds. Free tier (GLM-4.5-Flash and GLM-4.7-Flash both tested): confirmed live that structured output doesn't hold, `response_format` with a JSON schema is silently ignored in favor of markdown-fenced prose, and forced tool-calling on GLM-4.7-Flash hung indefinitely rather than responding at all, see `ai/spikes/README.md`. Paid tier (GLM-5.3-Flash, the newest and cheapest paid option): not price-competitive even before testing whether it works, its list price ($0.15/$0.50 per million) and promo price ($0.075/$0.25 through 2026-09-09) both cost more on input than `gpt-5-nano`'s $0.05, which is already confirmed working. No remaining Zhipu tier is both cheaper and functional.
- Groq gpt-oss-20b and gpt-oss-120b, real recurring free tier (30 RPM / 1,000 RPD / 8,000 TPM / 200,000 TPD), cheap paid overflow beyond that. Live-confirmed: structured output holds.
- DeepInfra Llama-3.1-8B-Instruct-Turbo, cheapest confirmed paid hosted option. Live-confirmed once balance was added: `response_format`'s json_schema mode gets a 405 from this specific model, but forced tool-calling works, `openai_compatible_spike.py` now tries the former and falls back to the latter automatically.
- ~~AWS Bedrock Nova Micro~~, dropped. Structured output was live-confirmed to hold via forced tool use before this, but every real call hit `ThrottlingException: Too many tokens per day` on the very first request despite the account's own Service Quotas showing a 5.76 billion token/day allowance nowhere near exhausted. A known AWS provisioning bug on newly enabled accounts, the backend token counter for a specific model sometimes never initializes correctly, not something Service Quotas can fix; only an AWS Support case can, and that's not worth waiting on for this spike.
- llama.cpp run locally, 7-8B class model, zero marginal cost, see `hardware-local-llm` in project memory for why the laptop and not the desktop. Structured output live-confirmed via forced JSON schema. Runs on CPU only (~10-12 tokens/sec), never the Arc iGPU: the GPU driver has no Vulkan ICD registered (`HKLM\SOFTWARE\Khronos\Vulkan\Drivers` empty on both registry views). Confirmed this isn't an install-quality problem, a full driver reinstall via Intel Driver & Support Assistant (32.0.101.8331 to 32.0.101.8991) made no difference; the driver's own INF has no registry section writing that key at all, some separate Vulkan runtime component would need to supply it. The one remaining fix, manually registering the ICD via a registry edit, was declined. GPU offload is dropped for this spike, llama.cpp stays CPU-only; this affects its real bulk-throughput number, not the accuracy comparison, which already ran on CPU. Its memory-only accuracy also came in far below its own DeepInfra-hosted twin, 5/19 (26%) versus DeepInfra's 12/19 (63%) on the identical base model (Meta-Llama-3.1-8B-Instruct), the local build's 4-bit quantization (Q4_K_M) most likely the cause; notably zero wrong answers, 14 of 19 were the model cleanly declining to answer rather than guessing badly, consistent with quantization eroding recall confidence rather than corrupting it. Weakens the case for llama.cpp as a real candidate independent of the offload/speed question.

OpenAI's own cheap tier (`gpt-5-nano`, `gpt-5-mini`) stays in as benchmarks, not shortlist candidates, since every option above already beats `gpt-5-nano` on price. They exist to answer "how much accuracy, if any, does the cheap/free tier give up." Both live-confirmed: structured output holds (`gpt-5-nano` rejects a non-default `temperature`, handled in the client, otherwise no surprises).

- [x] Survey current free/cheap hosted-API options and open-weight models runnable locally, for which ones support Pydantic-compatible structured output
- [x] Narrow to a shortlist of candidates that plausibly clear the structured-output bar
- [x] Set up a client for each shortlisted candidate in `ai/spikes/` (`openai_compatible_spike.py` covers OpenAI, Groq, DeepInfra, and llama.cpp, and kept the now-unused Zhipu config for reference; `bedrock_spike.py` covers Nova Micro), no production code
- [x] Expand the test set with adversarial cases, not just the agreement-heavy set already used in the metadata-source spike. `run_matrix.py`'s `SONGS` list pruned to 4 sanity-baseline entries plus 17 new ones across reissue/pressing disagreement, cover-attribution risk, thin/partial source coverage, title collisions, and multi-artist/remix credit strings. A separate `extraction_test_set.py` covers the extraction-from-a-messy-raw-submission dimension (typos, upload-artifact noise, reversed order, a deliberately unanswerable case), independent of source-API reconciliation since it tests LLM judgment directly against the rules already in `app/metadata/prompt.py`
- [x] Run a memory-only accuracy check (no source data, LLM guessing from training alone) across every live-confirmed candidate, to answer whether a zero-source-touch fast tier is viable at all: `memory_accuracy_test.py` against the 19 scoreable songs from `run_matrix.py`'s adversarial set. `gpt-5-mini` 18/19 (95%), Groq `gpt-oss-20b` 16/19 (84%), `gpt-5-nano` 15/19 (79%), DeepInfra Llama-3.1-8B 9/19 (47%), llama.cpp (local, same base model as the DeepInfra entry) result pending its first run, Bedrock Nova Micro invalid, see below. Confirms memory-only isn't reliable enough on its own, the fast tier needs at least one real source touch
- [x] Investigated Bedrock Nova Micro's `ThrottlingException: Too many tokens per day` on every call in the memory-only test: a known new-AWS-account issue, Bedrock model quotas can default to 0 or near-0 until a manual Service Quotas increase request, not a bug in the spike client. The IAM user built for this spike's $5 budget cap has no `servicequotas:*` permission (deliberately scoped tight), so checking or requesting the actual quota needs the AWS console directly, not something this spike can do for itself
- [x] Build a third MusicBrainz/Discogs-only test batch beyond the current 37-song set: `international_test_songs.py`, 12 Romanian pop, manele, and other regional/niche songs (Nigerian afrobeats, Brazilian reggaeton, Turkish Eurovision, Punjabi independent hip-hop, Balkan trap, Puerto Rican reggaeton, Filipino OPM). Manele coverage on Wikipedia turned out too thin to responsibly source a 13th ground-truth date, several otherwise-plausible titles couldn't be pinned down and were left out rather than guessed at, itself a data point that held up in every later result
- [x] Add a raw-response cache to the spike sourcing code (`response_cache.py`, one gitignored JSON file per source, keyed by song) so LLM-combination testing reuses fetched data instead of re-querying the live APIs
- [x] Run MusicBrainz, Discogs, and Wikidata across the combined 49-song set (`all_songs.py`) with the cache wired in, and every LLM-combination scenario (single-source, three-source, four-way rollup) described below, superseded by the corrected numbers further down once real bugs were found and fixed; see those entries for the final figures
- [x] Revisited Wikipedia as a fourth structured source, prompted by a live miss no other source caught: MusicBrainz, Discogs, and Wikidata all got "Hot" by Inna wrong or came up empty, while Wikipedia's own article plainly states the correct 2008 single date. Research confirmed Wikipedia and Wikidata are the same Wikimedia Foundation infrastructure, identical rate-limit tiers (10/min anonymous, 200/min authenticated) and User-Agent policy already implemented in `wikidata_spike.py`, reusable as-is; a bot password needed its own issuance per wiki though, the existing Wikidata one didn't carry over, a new one was issued for `hittiguess-spike-wp`. The real difference: Wikipedia returns article prose, not a structured claim like Wikidata's P577, so there's no field to parse directly, this needs a dedicated LLM extraction pass over the text (`combo_prompts.build_wikipedia_extraction_prompt`), a genuinely new step none of the other three sources required, and one deliberately kept separate from every reconciliation-style prompt since it tests reading comprehension, not judgment among candidates
- [x] Built `wikipedia_spike.py` and ran it against the full 49-song (later 70-song) set (`run_full_wikipedia.py`), caching results. Fixed two real disambiguation bugs live-testing this, not hypotheticals: the page-selection logic (`select_best_page`) originally preferred any result with "song"/"single" in its title without first checking the result was actually about the right song at all (picked "Together Forever (Rick Astley song)" for a "Never Gonna Give You Up" search), and once album lookups started reusing the same function, the same preference picked wrong result *types* for albums too (an unrelated "A Night at the Opera (film)" for the Queen album lookup); fixed by filtering to title-matching results first and giving `select_best_page` a `query_type` ("track" vs. "album") so the preferred/avoided keywords flip direction correctly
- [x] Extended Wikipedia to check both the track's own article and its parent album's, the same comparison MusicBrainz, Discogs, and Wikidata already did, Wikipedia was the one source missing it
- [x] Priced gpt-5-nano against comparable-tier models while researching whether anything undercuts it: no other OpenAI model does; Anthropic has no true nano-equivalent (Claude Haiku 4.5 is 20x nano's input price); Google's closest match (Gemini 2.5 Flash-Lite) is being retired 2026-10-16. Four DeepInfra-hosted candidates surfaced instead as genuinely comparable in price: gpt-5.6-luna (OpenAI's own newest budget tier), DeepSeek-V4-Flash, google/gemma-4-26B-A4B-it, and nvidia/NVIDIA-Nemotron-3-Super-120B-A12B, all structured-output-confirmed
- [x] ~~nvidia/NVIDIA-Nemotron-3-Super-120B-A12B~~, dropped. Hung indefinitely twice in a row on DeepInfra (zero progress, zero CPU growth, for 10+ minutes, even past a 90-second request timeout added specifically because of this), disqualifying on reliability alone regardless of accuracy potential
- [x] Fixed a real reliability bug the Nemotron hang surfaced: the OpenAI-compatible client had no request timeout at all; added a 90-second one to `openai_compatible_spike.py` so a hung provider-side request can't silently block an entire batch run again
- [x] Ran the three-source combo and the Wikipedia-extraction test across the remaining new candidates (gpt-5.6-luna, DeepSeek-V4-Flash, gemma-4-26B-A4B-it) alongside the original four: none beat gpt-5-nano on the three-source reconciliation task (DeepSeek-V4-Flash tied it exactly, the others scored lower), but on the separate Wikipedia-extraction task (reading comprehension, not reconciliation, a genuinely different skill) the ranking flipped: gpt-5-mini and DeepSeek-V4-Flash led, gpt-5-nano dropped well behind, and Groq collapsed to a near-total failure to extract from prose at all. Decided: gpt-5-nano stays the reconciliation model, DeepSeek-V4-Flash is the extraction model, two different models for two different steps, not one model for everything
- [x] Found and fixed a real ground-truth bug of this spike's own making: `international_test_songs.py` had "Migraine" (Moonstar88) marked as 2008 (the single's date) without checking it against the parent album "Todo Combo"'s 2007 date, the exact single-vs-album mistake this test set exists to catch other sources making. Corrected to 2007, this project's own "earliest of track/album" rule applied consistently
- [x] Found and fixed three real, live-confirmed bugs during four-source reconciliation debugging, none guessed at: (1) Discogs silently discarded every release with no linked master (`master_id: 0` is falsy, `find_master_ids`' truthy check dropped it), even when the release's own `year` field, sitting right in the search result, was correct; fixed with a fallback (`masterless_release_years`) that recovers those years, verified live on a niche single where 7 of 9 correct-year candidates had no master at all. (2) The Wikipedia-extraction prompt had no defense against cover-attribution confusion, an article covering both an original artist's earlier recording and a later cover in one paragraph could get the wrong artist's date extracted; added an explicit rule to use the date belonging to the specific artist asked about. (3) The reconciliation prompt let the model cherry-pick one plausible-looking candidate per source instead of taking the earliest across that source's own full candidate list, and separately carried an unstated bias toward trusting MusicBrainz as inherently more authoritative than the other sources; both are now explicit rules in `combo_prompts.py`
- [x] Dropped `STRUCTURED_OUTPUT_TEMPERATURE` from 0.1 to 0.0 in `openai_compatible_spike.py`: confirmed live that non-zero temperature produced real run-to-run answer variance on close reconciliation calls, not just wording differences
- [x] Reran MusicBrainz/Discogs/Wikidata/Wikipedia and every combination scenario with all of the above fixes in place: Discogs standalone rose from 71% to 80% (and 0 no-answers, down from 3); Wikipedia extraction (DeepSeek) rose from 76% to 86%, every candidate improved substantially (gemma-4-26B-A4B-it alone jumped from 61% to 86%); the three-source combo (gpt-5-nano) rose from 92% to 94%; the four-source combo rose from 90% to **96%** (47/49), reversing the earlier finding that adding Wikipedia made things worse, once the real bugs were fixed, it's a clear net win, exactly matching the complementary-error-coverage theory
- [x] Built a fourth batch, 21 more mainstream/well-known songs across eras and regions (`mainstream_test_songs.py`), pulling the combined set from 49 to 70, including one deliberate single-vs-album trap ("Smooth Criminal", single 1988, parent album "Bad" 1987, earlier)
- [x] Decided the patient pipeline's actual metadata-gathering shape: query MusicBrainz, Discogs, and Wikidata always (free, deterministic, zero LLM cost); if all three agree exactly, lock that as the answer with no LLM call at all; only when they don't agree, fetch and extract Wikipedia (DeepSeek-V4-Flash) and run four-source reconciliation (gpt-5-nano). Built and ran this (`run_conditional_pipeline.py`) across the full 70-song set: **69/70 correct (99%)**, the only miss being "Mor De Ochii Tai" (the manele track no source has ever had real data on). 37 of 70 songs (53%) locked with zero LLM calls; only 33 (47%) needed the Wikipedia+reconciliation path; 66 total LLM calls across all 70 songs, versus 140 if every song always used both LLM steps
- [x] Decide what a genuine no-answer (no source, including Wikipedia, has anything, like "Mor De Ochii Tai") should do downstream: per story 40/41's existing "escalate, don't guess" principle, this should route to manual review rather than auto-approve or guess, but that routing isn't built or tested in this spike (done: no data from any source routes to manual review (`verification.py`, `test_all_sources_empty_routes_to_manual_review`))
- [x] Tested the fast/on-the-spot tier: MusicBrainz and Wikipedia are this spike's two strongest single sources (87% and 89% standalone across all 70 songs, see the source-comparison entries above), so the fast tier routes each song to exactly one of the two, never both, via dynamic work-stealing dispatch, whichever lane is free grabs the next song, rather than a fixed pre-assigned split, so a slower lane doesn't leave the batch half-finished while the faster one idles. Built and ran this (`run_fast_tier_dispatch.py`) against all 70 songs, real cached answers, modeled per-lane timing grounded in this session's own observed latencies (MusicBrainz's paced API calls vs. Wikipedia's fetch-plus-LLM-extraction): **63/70 correct (90%)**, MusicBrainz's lane handled 42 songs, Wikipedia's handled 28, in line with MusicBrainz being the faster lane. That's a real, known 9-point accuracy gap against the patient pipeline's 99%, the deliberate cost of answering immediately instead of waiting; every fast-tier answer is still meant to get queued for the full patient pipeline afterward (already the existing two-pipeline design), which is what closes that gap, just not instantly
- [x] Decide whether any shortlisted LLM candidate, and this conditional-pipeline shape (patient and fast tiers both), is worth building into the real AI microservice (stories 18/40), or whether further validation is needed first. Greenlit, see `DECISIONS.md` and story 20's own task list for the narrow remaining client-infrastructure scope
- [x] Design the report/re-verification system floated during this spike: settled in full detail since, not just the lowest-confidence-first sketch this line originally described, see story 17's five-tier priority queue and the 2026-09 "Report and confirmation resolution" `DECISIONS.md` entry
- [x] `docs/TASKS.md`'s own story 18 section and `docs/PROJECT_STATE.md`'s story 18 row used to reference a `DECISIONS.md` "verification is a lock, not a score" entry that was explicitly retracted earlier in this project (never actually authorized). Both cleaned up, no longer point at the retracted entry; the lock concept it described is the same shape this spike later validated with real data (three-source agreement = lock), so the underlying idea held up even though that specific entry never existed

## Second LAN playtest: playlist copy and edit cancel

- [x] Copying the invite link or invite code from the playlist page's dropdown silently fails over plain-HTTP LAN: the legacy copy fallback appends its textarea to `document.body`, outside the open menu's focus trap, so the selection is pulled away before the copy runs. Mount the textarea inside the focused element's container and focus it before selecting
- [x] The edit-playlist Cancel button only resets the drafts and stays on the page. Discard the drafts and go back to the playlist detail

Tests:
- [x] Unit test: the copy fallback mounts inside the active element's dialog or menu and copies the selected text
- [x] Page test: Cancel on the edit page navigates to the playlist detail without saving

## Second LAN playtest: gameplay rules and the end of a game

Chore, no story: findings from the second multi-device playtest. The rule changes are owner decisions recorded in `GAME_DESIGN.md` and `DECISIONS.md`.

- [x] Finishing a game strands every player on "This game session is unavailable": the session rows are purged on completion, the session page's refetch 404s before it ever sees `COMPLETED`, and the lobby's cached active session keeps redirecting back to the dead session. Route every client to the results screen off the `SESSION_ENDED` event (which carries the group id), give the results page the group id through the URL instead of the purged session, broadcast a group event when the session ends so lobbies refetch, and stop the lobby from redirecting on a cached session once the group is open again
- [x] A round is a full pass through the players, not a single turn. Number turns and rounds separately; the round counter advances when the active-player rotation wraps
- [x] Reaching the win condition no longer ends the game on the spot: the current round plays out, and the game ends at the end of the round in which anyone reached it
- [x] Rankings share places on ties (competition ranking) for cards, artists guessed, and titles guessed, and the results screen shows every tied winner
- [x] Players start with two tokens
- [x] A token is earned for the title plus at least one artist, not every artist
- [x] Each round allows one title guess and artist guesses one at a time: a correct artist locks in and lets the player try another credited artist, a wrong artist ends artist guessing for that round, and repeating an artist already guessed is rejected
- [x] The guess fields stay on screen after the active player drops the card, next to the lock-in button, and disable themselves once their guessing is closed. Guess state survives a reload through a per-player guess-state endpoint

Tests:
- [x] Unit tests: round counter wraps with the rotation, fixed-DJ and rotating; the game continues after a mid-round win and completes at the round's end; tied ranks; two starting tokens; token for title plus one artist; one title guess; wrong artist closes artist guessing; repeated artist rejected; guess state
- [x] Integration test: the ended event carries the group id and the lobby is open again afterwards
- [x] e2e: a full two-player game ends on the results screen for both players, and the lobby stays reachable afterwards
- [x] Frontend tests: results page reads the group from the URL and renders tied ranks; session page routes to results on the ended event; guess fields render alongside the lock-in button and disable when closed

## Second LAN playtest: voice, audio sharing, sidebars, and joining by code

- [x] Voice and the DJ's tab audio never worked over the LAN: `getUserMedia` and `getDisplayMedia` exist only in a secure context, and the LAN playtest serves plain HTTP, so the sidebar reported "This browser can't share tab audio" and every microphone was refused. Add an HTTPS mode for LAN playtests: a dependency-free Node proxy that serves one HTTPS origin in front of both the Next dev server and the backend, with a keytool-generated certificate for the LAN address
- [x] Say plainly when voice or audio sharing is unavailable because the page isn't served over HTTPS, instead of blaming the browser
- [x] The DJ's audio share starts from the "Open on YouTube to play" click itself: the click asks for the capture, then opens YouTube in its own window so the picker stays visible, with no second share button
- [x] The right sidebar widens from 76px to 100px in a call. Keep both sidebars at 76px in every state
- [x] The right sidebar shows only in a call or on the group lobby page, not on the game page outside a call
- [x] Voice peers never connected on the first try: a joining player announced the join before its signalling socket was subscribed, so the other members' offers were lost until the eight-second retry, and the lobby socket's presence events only refreshed the group query, not the membership the voice sidebar reads. Connect signalling before announcing the join, re-read the member list once subscribed, and refresh the membership on group presence events
- [x] There is no way to type a join code. The sidebar's play button opens a small menu to create a lobby or join one with its four-letter code

Tests:
- [x] Unit test: the LAN proxy routes API, WebSocket, and OAuth paths to the backend and everything else to the dev server
- [x] Component tests: the voice sidebar keeps a fixed 76px width in and out of a call, and hides on the game page outside a call; the join-code menu joins by code and opens the lobby
- [x] Session page test: the DJ's YouTube click requests the audio share and opens the YouTube window
- [x] Manual check on the stack: over the HTTPS proxy the page is a secure context, login and sockets work, and two players in a call connect their voice peers

## Fast-tier parallel playlist import

Chore, no story: owner decision after the second playtest. Every user YouTube import, whatever its size, goes through the fast tier from the 2026-09 two-tier decision, in parallel, and every fast answer is rechecked by the patient tier in the admin backlog. Before this, every user import ran the full patient pipeline one song at a time, the fast tier existed only as a spike simulation, and each song then ran the same patient pipeline a second time from the backlog.

AI service:
- [x] Make every source's pacing safe under concurrent requests: one shared pacer per source hands out the next request slot under a lock, so parallel songs queue for MusicBrainz, Discogs, Wikidata, and Wikipedia instead of all sleeping and firing together
- [x] `POST /metadata/identify`: the first AI pass for one video (YouTube fetch, non-music hard filter, verified-duplicate check, the combined pre-check LLM call and content safety), returning the clean title, artists, and color, or a verified duplicate's full answer
- [x] `POST /metadata/date-fast`: the fast tier's year lookup, one source per song on whichever lane (MusicBrainz, or Wikipedia plus LLM extraction) frees up soonest given its in-flight work, falling back to the other lane when the first finds nothing; answers are UNVERIFIED with the lane named in the source
- [x] The two fast endpoints get their own rate limit sized for a whole playlist in flight, separate from the full pipeline's

Backend:
- [x] A fast-tier import runner: every new song's identify call is dispatched in parallel, and each song moves on to its year lookup the moment its own identify finishes, never waiting on another song; both stages run on bounded pools
- [x] The background playlist import links each song into the playlist the moment it resolves, instead of once the whole import finishes
- [x] Job items report IDENTIFYING and DATING while they are actively being worked, so waiting items stay PENDING
- [x] The on-the-spot bulk import uses the same runner
- [x] Each fast answer is queued for the patient recheck with its fast-tier year, marked as a fast-tier recheck; the patient run records its own year on the queue row
- [x] Admin backlog status lists recent fast-tier rechecks with the fast and patient years side by side, and the admin can run the drain now instead of waiting for the daily sweep
- [x] Test account 1 is seeded as an ADMIN, including an existing row

Frontend:
- [x] The import progress screen separates songs being worked on (identifying, finding the year) from those waiting, with counts for each, and shows each resolved song as soon as it lands
- [x] The admin backlog page shows the fast-tier rechecks with fast and patient years, highlights a changed year, and has a run-now button

Tests:
- [x] pytest: the pacer spaces concurrent callers; lane choice prefers the lane that frees up first and falls back when a lane finds nothing; identify returns a duplicate's answer and a rejection; the fast endpoints' rate limit
- [x] Unit tests: the runner starts every identify before any song finishes and dates each song as soon as its own identify returns; a failed identify marks only that song unresolved; each resolved song is linked immediately and queued for the recheck with its fast year
- [x] Unit tests: the patient run records its year on a recheck row; the seeder makes account 1 an admin
- [x] Integration test: a background import against a stubbed AI service links songs as they resolve and ends DONE with every item settled
- [x] Frontend tests: the progress screen's working and waiting states; the admin rechecks table and run-now button

## Fast-tier import: rate-limit enforcement review

- [x] The import page polled every two seconds, which with the sidebar's own import polling brings a single user close to the core service's 60-requests-per-minute general limit. Poll every five seconds again
- [x] The runner's full-pipeline fallback could send several `/metadata/resolve` calls at once and trip that endpoint's 30-per-minute limit. Run the fallback one song at a time
- [x] The backend relied on the AI service's 429 to keep fast-tier calls under that endpoint's per-minute cap. Pace the backend's fast-tier calls to the same cap
- [x] A Discogs breach cooldown and a MusicBrainz back-off only paused the thread that hit them, while other threads kept calling. Hold the shared pacer so every caller waits

Tests:
- [x] pytest: a hold pushes every later caller's slot back; a Discogs breach holds the pacer; a MusicBrainz retry holds it for the new delay
- [x] Unit tests: at most one fallback runs at a time; fast-tier calls from many threads are spaced by the cap's interval

## Fast-tier import: final results on the import screen

- [x] A parallel import often finishes between two five-second polls, and a finished job stops being the playlist's active import, so the import screen froze on the last mid-import counts (16 of 40 added for a 40-song import that fully resolved). Add a read of one import job by id, with a read-access check, and have the screen show the finished job's results from it

Tests:
- [x] Unit tests: a finished job reads by id with read access; a job can't be read through another playlist
- [x] Page test: a job that finished between polls shows its final counts

## Active playlist import requires read access

- [x] `GET /api/playlists/{playlistId}/import-jobs/active` returns a playlist's running import, with every video's title and outcome, to any logged-in user who knows the playlist id. Require read access to the playlist, the same check the finished-job read already makes

Tests:
- [x] Unit tests: the active import is refused without read access and returned with it

## CI failures after release playtest fixes

- [x] Assign the playlist invite-code migration the next unused Flyway version.
- [x] Preserve round payload type narrowing inside the session cache callback.
- [x] Validate backend migrations and frontend production compilation, then confirm PR checks pass.

## Story 24 completed backend implementation

Completed task history. Remaining requirements and tests are tracked under the same story in TASKS.md. Original baseline and completion notes are retained below.

Checked against current code: story 18 rewrote `resolve_metadata` (`ai/app/metadata/service.py`) into a conditional pipeline. The three structured sources (`musicbrainz.py`, `discogs.py`, `wikidata.py`) are gathered first, a lock is evaluated (`verification.py`, `evaluate_lock`), and only when the three do not agree is Wikipedia (`wikipedia.py`) fetched and reconciliation run. Each source is a synchronous function using synchronous `httpx` through `get_with_backoff`. Parallelization applies to the first gather only: the three structured sources take the same title and artist, share nothing, and are always fetched together before the lock check, so they run concurrently against each other. The conditional Wikipedia fetch and reconciliation stay after the gather, in story 18's order, and Wikipedia is still fetched only when the lock is not met. Each source keeps its own real, already-validated rate limiter (MusicBrainz's and Discogs' adaptive limiters, Wikidata's documented per-minute limit): parallelizing runs the three concurrently against each other, per-source pacing stays in effect underneath, this story only removes the artificial serialization between the structured sources.

Since the source functions are synchronous and `resolve_metadata` is a synchronous function that Starlette already runs in a worker thread, the concurrency primitive is a `ThreadPoolExecutor`, not an async rewrite: the three calls are network-bound, so one worker per source bounds the gather's wall-clock cost by the slowest single source instead of their sum, with no change to the source modules, their rate limiters, or their error handling. An async conversion would mean rewriting the source modules, `get_with_backoff`, and both adaptive rate limiters to async with no functional gain here, so it is not done.

- [x] Run the three structured-source fetches concurrently in the first gather (`_gather_structured_sources`) with a `ThreadPoolExecutor`, one worker per source, bounded by a named worker-count constant; each source's own adaptive or documented rate limiter stays in effect underneath the concurrency
- [x] Keep the conditional boundary intact: the lock check, the conditional Wikipedia fetch, and reconciliation stay strictly after the three-source gather completes, in story 18's order, and Wikipedia is fetched only when the lock is not met
- [x] Preserve each source's failure isolation: one source raising or timing out does not sink the others, each future is resolved through a per-source guard that logs and yields an empty result on failure, on top of the sources' own internal try/except
- [x] Preserve the synthesis ordering: the gather completes before the prompt is built and the synthesis call runs, unchanged from before

- [x] Wire the concurrent gather into story 40's on-the-spot path specifically and keep the admin backlog drain sequential: story 40 has since landed with both paths built; confirm whether they already exercise this story's concurrent gather or still need wiring into it (done: both paths call `resolve_metadata`, which gathers concurrently; the backlog drain is paced by the priority coordinator instead of running sequentially)

Tests:
- [x] Unit test confirming the three structured sources are fetched concurrently, not sequentially (controlled per-source delay, asserts total elapsed is bounded well under the sequential sum)
- [x] Unit test confirming one structured source raising does not prevent the others' results from reaching synthesis
- [x] Unit test confirming the three structured sources are gathered and passed through to the synthesis step
- [x] Unit test confirming Wikipedia is not fetched when the three structured sources lock, and is fetched after the gather when they disagree, so parallelization did not break the conditional ordering

## Story 30 completed backend implementation

Completed task history. Remaining requirements and tests are tracked under the same story in TASKS.md. Original baseline and completion notes are retained below.

Restructured to exactly two top-level modes, decided: Difficulty-Based (Auto-Generated), a card set assembled on the spot for the actual players in the group, and Custom, the player starts a session from an accessible playlist or pastes a playlist link directly. "Accessible" still covers three cases: a playlist the player owns, one they're a member of, or one someone has published for anyone to use; publishing a playlist publicly stays a real capability, not a distinction that only mattered for a dropped third mode. Theme-request generation, originally absorbed from story 21, is dropped along with story 21 itself, no on-the-spot themed generation is planned; see `PROJECT_STATE.md`.

A country/language filter dimension (a "Romanian songs only" mode alongside difficulty) is also dropped, decided against separately. A difficulty-generated set defaults to international scope instead, a song counts as international if its Wikidata sitelinks count (the number of language-edition Wikipedia articles covering it) clears some threshold, a signal already validated during the metadata-sourcing spike, not new testing.

That same sitelinks count also feeds difficulty tiering directly, not just the international-scope gate, decided: sitelinks is a real popularity proxy, a widely-covered song is a widely-recognized one, and it's available the moment a song is verified, unlike the aggregate guess-correctness score below, which needs real plays to exist first. Easy weights song selection toward higher-sitelink, more widely-recognized songs; hard carries no such weighting and can pull from low-sitelink, niche/obscure catalog entries same as any other song; medium sits between the two. This also covers the cold-start case, a newly-added song with too few real guesses for the aggregate score to mean anything yet still has a sitelinks count to place it provisionally.

Three tiers of signal feed difficulty, so this works from day one rather than waiting months for enough data:
- Sitelinks-based popularity (above) is available immediately for every verified song, no play history needed.
- A per-song aggregate difficulty score (percentage of all guesses on that song that were correct, across everyone) works as soon as a song has a handful of plays, and covers first-time players with no personal history.
- A personalized layer (collaborative filtering: for a given player and song, predict correct-or-not and roughly how fast, learned from patterns across all players and songs, same technique Netflix-style recommenders use, applied to interaction outcomes instead of ratings) only adds value once there's enough per-player history to beat the aggregate baseline. Depends on story 10 shipping and real rounds accumulating; realistically months of casual play before the personalized layer clearly outperforms the simple aggregate at this project's 100-200 user scale, see `PROJECT_STATE.md`.

Inference is cheap and local: scoring the whole catalog against a specific group's players is a small numeric comparison per song, no external API call, runs in well under a second even for a full catalog, unlike the metadata pipeline which costs money per call. The only real cost is periodic retraining, a scheduled batch job, cheap at this data scale.

Backend slice built on `feature/difficulty-generation`: the difficulty model lives in the core service (`org.dariusturcu.backend.difficulty`), computed on the fly from existing `Song` and scored `Round` data with no schema change. The play-derived signal, the three group-scoring strategies, and difficulty-tuned selection are built and unit-tested. The personalized collaborative-filtering layer is scaffolded behind an interface and deferred until real `Guess` volume exists. The sitelinks count is persisted, the generation and Custom-mode endpoints are built with the lobby frontend against them, and the `Playlist` public flag shipped narrowly ahead; see the per-task notes and `DECISIONS.md`.

- [x] Add a `SongDifficulty` aggregate view or table: per-song correct-guess percentage across all historical guesses, updated as new rounds complete (built as `RoundRepository.aggregatePlacementStatsBySong`, a grouped aggregate query over scored rounds rather than a stored table or view, so it stays current with no separate refresh and needs no migration; `SYSTEM_REFERENCE.md`'s planned `SongDifficulty` table is not needed for the on-the-fly model)
- [x] Add group-level difficulty scoring for "easy": the lowest individual predicted score among the group's actual players, not the average, so the least experienced player is protected rather than left behind by a group average that looks easy on paper
- [x] Add group-level difficulty scoring for "hard": a plain average across the group's players, no floor to protect, opt-in past the easy default
- [x] Add group-level difficulty scoring for "medium": the median of the group's individual predicted scores, a middle ground between easy's worst-case protection and hard's plain average, with no extra weighting factor to tune
- [x] Persist Wikidata's sitelinks count on `Song`, both the international-scope signal and the popularity signal for difficulty-generated sets (built as a nullable `wikidataSitelinksCount` column, `V21`, written by the AI metadata pipeline through both song persistence paths; the international-scope cutoff is 5 sitelinks and the easy/medium/hard popularity weighting rides the same count, both initial heuristics per `DECISIONS.md`, to tune once real catalog data exists)
- [x] Add the sitelinks-based popularity weighting to song selection: easy weights toward higher-sitelink songs, hard applies no such weighting, medium sits between; blends with, doesn't replace, the aggregate/personalized scoring below, and is what a newly-verified song with no real guesses yet falls back on (the weighting is built into `SongDifficultyScorer` as the cold-start fallback and blends with the play-derived signal by history weight; it produces the neutral default until the sitelinks column above lands, at which point real values flow in with no scorer change)
- [x] Add the Difficulty-Based generation endpoint: given a group, a difficulty tier, and a target card count, score the full verified catalog for the group's actual players (blending the aggregate baseline for first-time players with the sitelinks-based popularity weighting, personalized predictions plug in once trained), filter to international scope, return enough songs with headroom above the win-condition card count so a session doesn't run out or repeat (built as preview-then-confirm `POST /api/groups/{groupId}/session/generate` plus `POST .../start-with-songs` through a staged pool consumed once, covered by service and session-lifecycle integration tests)
- [x] Add an `isPublic` flag (or equivalent) to `Playlist` (coordinate with story 15), and an endpoint to publish/unpublish one (built as a `boolean isPublic` field on `Playlist`, default false, with owner-only `POST /api/playlists/{playlistId}/publish` and `POST /api/playlists/{playlistId}/unpublish` endpoints on `PlaylistController`/`PlaylistService`, enforced through the existing `PlaylistAccessService.requireOwner` check; `V15__add_public_playlists_and_saved_playlists` adds the column. `PlaylistAccessService.requireRead` now also passes for any playlist with `isPublic` true regardless of ownership or membership, which is what makes a published playlist readable and importable by anyone, see story 45. Built narrowly as its own slice ahead of the rest of this story, see `PROJECT_STATE.md` and `DECISIONS.md`)
- [x] Add a public-browse endpoint (`GET /api/playlists/public`) returning every playlist with `isPublic` true as a `PublicPlaylistSummaryDTO` (id, name, color, songCount, owner), open to any authenticated user, not owner/member-restricted
- [x] Add a "Save" capability distinct from membership: a `SavedPlaylist` entity (user, playlist, savedAt) with a unique constraint on (user, playlist), `POST`/`DELETE /api/playlists/{playlistId}/save`, and `GET /api/users/me/saved-playlists`; rejects saving a non-public playlist, the caller's own playlist, or an already-saved playlist
- [x] Add the Custom-mode endpoint: start a session from a playlist the player owns, is a member of, or that's published publicly, or from a playlist link or ID pasted directly (built as `POST /api/groups/{groupId}/session/start-custom` taking exactly one of a playlist id or a pasted link, pasted links expanding to video ids and skipping videos with no catalog song, covered by service and session-lifecycle integration tests including the pasted-link flow)

- [x] Add the frontend: a top-level choice between Difficulty-Based (Auto-Generated) and Custom; the former shows a difficulty selector (easy/medium/hard) and a review step to inspect and confirm the generated set before saving, the latter a playlist picker plus a paste-a-link field (built in the group lobby against the preview and start endpoints, covered by lobby review-and-confirm tests)

Tests:
- [x] Unit tests for the aggregate difficulty score calculation
- [x] Unit tests for all three group-scoring strategies (worst-case-protected for easy, median for medium, average for hard), including groups with a mix of experienced and first-time players
- [x] Unit test for the sitelinks-based popularity weighting: easy-tier selection biased toward higher-sitelink songs, hard-tier selection unweighted and able to draw low-sitelink songs, using a synthetic catalog with a controlled sitelinks spread (covered by the scorer tests over a controlled sitelinks spread and the selector tests over a synthetic verified catalog; the on-disk sitelinks column is not persisted yet, so the values are supplied directly through the scorer's `Optional` seam)
- [x] Unit test: a song with zero recorded guesses still gets a usable difficulty placement from its sitelinks count alone (covered against the neutral fallback while the sitelinks column is absent, and against a supplied sitelinks value through the scorer seam)
- [x] Unit tests for publish/unpublish: a non-owner is rejected the same way other owner-only playlist actions are rejected, an owner succeeds and the playlist's `isPublic` flag flips
- [x] Unit test for the public-browse endpoint: only playlists with `isPublic` true are returned, an unpublished playlist does not appear
- [x] Unit tests for the save/unsave flow: saving a public playlist succeeds, saving a non-public playlist is rejected, saving the caller's own playlist is rejected, saving an already-saved playlist is rejected as a conflict, unsaving a playlist that was never saved is rejected
- [x] Unit test: `PlaylistAccessService.requireRead` allows a non-member when the playlist is public
- [x] Migration test verifying `is_public` is not-null/default-false on `playlists` and `saved_playlists` carries a unique constraint on (user, playlist)

- [x] Integration test: Difficulty-Based generation for a full-sized group (up to 8 players) returns a scored card set in well under a second (covered for an 8-player group with a 1-second budget in `DifficultySessionStartIntegrationTest`)

- [x] Integration test: Custom mode starts a session from a pasted playlist link the player neither owns nor is a member of (covered in `DifficultySessionStartIntegrationTest`, expansion stubbed at the service boundary)
- [x] Integration test: publishing a playlist makes it selectable by a user who neither owns it nor is a member of it; unpublishing removes that access without affecting existing owners/members (covered by the public-browse, requireRead, and publish/unpublish tests rather than a dedicated integration test)
- [x] Frontend test: the review UI lets a user inspect and confirm the generated set before saving (covered by the lobby generate-for-review-and-confirm test)

## Story 40 completed backend implementation

Completed task history. Remaining requirements and tests are tracked under the same story in TASKS.md. Original baseline and completion notes are retained below.

Checked against real code: `Song` has a single `youtubeId` field and no lookup query for it, `SongRepository` has zero custom query methods. `@Scheduled` and `@EnableScheduling` are already in use in the backend (`GroupExpirySweeper`, `AnalyticsRetentionSweeper`, and the backlog drain's own sweeper), so the seeding drain is not the first scheduled job. Absorbs story 19's admin bulk-import scope, redefined as two genuinely separate mechanisms, not one:

- **Admin catalog seeding**: the admin (today, the sole developer) submits large batches of YouTube playlists or IDs to grow the catalog proactively, especially popular songs. This is patient, a multi-day backlog is fine, its whole point is reducing how often a normal user's own request needs to resolve a new song at all.
- **User on-the-spot bulk import**: any user submitting their own YouTube playlist or a list of video IDs needs those songs resolved immediately, even if some of them happen to already be sitting in the admin's backlog awaiting their scheduled turn. The two never share a queue; a song in both places gets resolved twice if the timing lines up that way, that's fine, on-the-spot always wins on priority.

Both paths depend on the same cheap first step: checking submitted YouTube IDs against the database before anything else happens. Both also depend on story 20's LLM choice for the admin backlog's scheduled drain (needs a daily quota to pace against) and on the metadata-sourcing spike's real implementation (`musicbrainz.py`, `wikidata.py`) actually existing, not just validated in `ai/spikes/`.

Story 18's verification lock (`DECISIONS.md`) changes the shape of this story's LLM dependency significantly: the story 20 spike's adversarial matrix found unanimous three-source agreement on 12 of 21 songs, meaning the LLM reconciliation call is only needed for a minority of songs, not every one. This narrows, but doesn't remove, the undecided items below.

Since story 20's spike concluded, the on-the-spot path is now two tiers, not one, both decided and validated against a real 70-song set:
- **Fast tier**: answers immediately from exactly one of MusicBrainz or Wikipedia (never both for the same song), dispatched dynamically, whichever of the two is free grabs the next song, rather than a fixed split, so a slower lane doesn't leave part of a batch waiting on it. 90% accuracy (63/70) on real data. Every fast-tier answer is provisional; the song still gets queued for the full patient pipeline afterward.
- **Patient tier**: the full lock-or-Wikipedia-plus-reconciliation pipeline from story 18. 99% accuracy (69/70). This is what the admin backlog drain always uses (no latency pressure), and what every fast-tier answer eventually gets re-run through.

Decided: how the alternate-YouTube-ID-to-`Song` mapping sequences against story 16's pgvector near-duplicate detection. This story's YouTube-ID check runs first, cheap, exact, no external calls; only a genuinely new ID reaches story 16's embedding check next. A high-confidence pgvector match against an existing `Song` means the same song under a different YouTube upload, not a new song: link the new ID into this story's alternate-ID table against that existing `Song` and stop there, no full pipeline run. The full metadata pipeline only runs once both checks come up empty.

**Decided: rate-limit contention between the admin backlog drain and on-the-spot traffic, a real concern surfaced during story 20's spike, now settled with a priority-queue design.** On-the-spot requests, including a user's playlist import, are always high priority and take precedence over the admin backlog for the shared external rate-limit budgets (MusicBrainz, Discogs, Wikidata, Wikipedia all come from the same outbound IP). The backlog drain pauses while any on-the-spot traffic is active and resumes once it's clear. Every song the fast tier resolves provisionally gets added back to the admin backlog queue afterward, to be reprocessed through the patient pipeline at low priority like everything else, this is how the fast tier's 90%-vs-99% accuracy gap gets closed, not instantly, but automatically.

- [x] Add an `ADMIN` value to `User.role` and an admin-only access check, neither exists today, absorbed from story 19; gates every admin-only endpoint below
- [x] Add a table mapping alternate YouTube video IDs to an existing `Song` (many YouTube IDs to one canonical song), separate from `Song`'s own primary `youtubeId`, so a different upload of an already-known track (a lyric video, a Topic-channel version, a re-upload) doesn't create a duplicate `Song` row or re-run the pipeline
- [x] Add a batch YouTube-ID lookup (`SongRepository` needs its first custom query methods for this): given a list of IDs, returns which are already known, checking both `Song.youtubeId` and the new alternate-ID table, no external API calls, this is the shared first step both paths below depend on

- [x] Add a `PendingImport` entity: a YouTube ID submitted by the admin for eventual processing, not yet resolved, with its own status (pending, processing, done, failed)
- [x] Add an admin-only endpoint to bulk-enqueue YouTube IDs (from a playlist link, a raw ID list, or both) into the backlog, running the batch lookup first so already-known songs never get enqueued at all. The playlist-link crawl runs through the AI microservice's `playlistItems.list` access (`fetch_playlist_video_ids`, `/metadata/playlist-video-ids`), the same access the on-the-spot path below now uses
- [x] Add a scheduled job that drains the backlog daily up to whatever the chosen LLM tier's daily free quota is (story 20), running the metadata pipeline per item and persisting results; follows the existing `GroupExpirySweeper`/`AnalyticsRetentionSweeper` sweep pattern (`@Scheduled` already exists in the backend, so this is not its first usage; the earlier task note claiming otherwise was stale). Per-item resolution delegates to the AI microservice through `SongMetadataService`; the fast/patient tier dispatch inside that service is validated-but-unbuilt in `ai/spikes/` and lands in stories 18/20/24
- [x] Add an admin view over backlog status: how many pending, how many processed today, quota remaining
- [x] Add a bulk-import endpoint open to any user (not admin-only), accepting a YouTube playlist link, a list of video IDs or links, or both
- [x] Playlist-link expansion: crawl the playlist to its video IDs through the AI microservice's YouTube Data API access (`fetch_playlist_video_ids` in `ai/app/metadata/sources/youtube.py`, paginating on `nextPageToken`, exposed as the internal `POST /metadata/playlist-video-ids` endpoint), called from the backend through `PlaylistExpansionService`; a submitted playlist link is expanded and merged (deduplicated) with any IDs or links submitted alongside it, on both the admin and on-the-spot paths. An invalid link or an upstream API failure surfaces as a `PlaylistImportException` (400) rather than importing nothing silently
- [x] Run the same batch YouTube-ID lookup first; only unresolved IDs proceed
- [x] Any unresolved ID from this path is processed immediately, independent of the admin backlog's schedule, even when the same ID is also sitting in that backlog waiting its turn
- [x] Query MusicBrainz and Wikidata first with the title/channel-derived artist (per the existing metadata-sourcing spike's design); if both return zero matches, that's the trigger for an LLM extraction pass over the raw title, channel, and description, not a subjective "does this channel look like an artist" judgment, then retry the same source queries with the corrected artist (superseded: `ai/app/metadata/service.py` runs one combined pre-check LLM call for title/artist extraction up front instead of a zero-match retry)
- [x] If the retry also comes up empty, route to manual review rather than guessing, title and artist need to be verified correct, never a confidence score the way the release year gets one (superseded with the item above: a submission no source can place routes to manual review (`verification.py`))
- [x] Once title/artist are resolved, run the fast tier first (story 18/20's dynamic MusicBrainz-or-Wikipedia dispatch, `ai/spikes/run_fast_tier_dispatch.py`) to answer immediately, then enqueue the same song into the admin backlog at low priority so the patient pipeline (story 18's lock-evaluation logic) resolves it properly afterward (the backend orchestration is in place: on-the-spot resolves immediately and re-enqueues for patient reprocessing; the fast/patient tier dispatch itself lives in the AI microservice and is unbuilt, stories 18/20)
- [x] Implement the priority queue itself: on-the-spot requests (including playlist imports) are always high priority against the shared external rate-limit budgets (MusicBrainz, Discogs, Wikidata, Wikipedia, one outbound IP); the scheduled backlog-drain job (above) pauses while any on-the-spot traffic is active and resumes once it clears, rather than the two paths contending for the same rate-limit budget in real time
- [x] Depends on story 24: run the three structured sources' fetches concurrently rather than sequentially for the on-the-spot path specifically, where a user is waiting on the result; the admin backlog drain has no such latency pressure and can stay sequential if that's simpler to build first (done: `resolve_metadata` gathers the structured sources concurrently (`ThreadPoolExecutor`), on both the on-the-spot and backlog paths)
- [x] Coordinate with story 23: `metadataRaw` should persist the curated, actually-used subset of each source's response, not the full raw API response, Wikidata's own entity dumps alone ran into the tens of KB per song during this spike's testing; at that size the 500MB Supabase free-tier cap holds roughly 10,000-50,000 songs instead of 170,000+ with a curated version (not applicable yet: nothing writes `Song.metadataRaw`; revisit if it starts storing source responses)
- [x] Raw YouTube API Data specifically (a video's title, description, channel name) has its own constraint on top of the size one above, coordinate with story 43's metadata-minimization rule, one limit on size, this one on retention: YouTube's Developer Policies (Section III.E.4) require non-authorized API Data to be deleted or refreshed within 30 calendar days, it can't be persisted indefinitely as-is. If any raw YouTube fields end up inside `metadataRaw`, they need their own refresh/delete cycle on that schedule; the derived facts (artist, title, release year, sourced from MusicBrainz/Discogs/Wikidata/Wikipedia) aren't YouTube API Data and aren't subject to this (not applicable yet: nothing writes `Song.metadataRaw`, so no raw YouTube API data is persisted there)
- [x] Backend: live per-song progress for the on-the-spot bulk-import path over a new per-user STOMP destination, `/user/queue/bulk-import-progress`, rather than only the request's final response. `BulkImportService` publishes a `BulkImportProgressEvent` (video id plus outcome: already-known, resolved, or unresolved) for every submitted id as its loop reaches it; `BulkImportProgressListener` forwards each one through `SimpMessagingTemplate#convertAndSendToUser`, the per-user counterpart to `GroupBroadcastListener`/`SessionBroadcastListener`. `WebSocketConfig` registers `/queue` as a broker prefix alongside `/topic`, required for per-user delivery to route at all. The admin catalog-seeding backlog does not get this: `AdminCatalogBacklogDark.dc.html` shows a backlog-count and quota summary, not live per-item progress, so that endpoint stays synchronous
- [x] Frontend, user-facing path only: the playlist-link crawl runs in the background rather than blocking the import screen. Leaving the screen doesn't cancel it: a temporary icon appears in the left sidebar (below Group lobby) while an import is active, and a toast appears once and fades after a few seconds; both reopen the import screen showing live per-song progress (raw YouTube title/channel updating in place to the resolved title, artist, and year as each one finishes), subscribing to the `/user/queue/bulk-import-progress` destination above. Surfaced during story 28's design pass. Story 45's from-an-existing-playlist path is synchronous and needs none of this (done: the background import job, the sidebar import icon, and the resumable import page)

Tests:
- [x] Unit tests for the admin-only access check, including a non-admin request rejected
- [x] Unit tests for the batch YouTube-ID lookup, including a mix of known, alternate-mapped, and unknown IDs in one batch
- [x] Unit tests for the alternate-YouTube-ID-to-`Song` mapping

- [x] Integration test: admin backlog enqueue skips already-known songs, only genuinely new IDs get added
- [x] Integration test: the scheduled drain job respects the daily quota and doesn't exceed it
- [x] Integration test: a user's on-the-spot request resolves immediately even when the same YouTube ID is also sitting in the admin backlog
- [x] Unit tests for the artist/title verification trigger: a zero-match escalates to LLM extraction, a successful retry clears verification, a failed retry routes to manual review rather than auto-approving (superseded with the artist/title verification items above)
- [x] Integration test: an on-the-spot song resolved by the fast tier gets re-enqueued into the admin backlog afterward, and later resolves through the patient pipeline without being skipped as already-done
- [x] Integration test: the backlog-drain job pauses while on-the-spot traffic is active and resumes once it clears, doesn't contend with on-the-spot requests for the same external rate-limit budget
- [x] AI microservice unit tests for `fetch_playlist_video_ids`: pagination across multiple pages, a playlist with zero items, the first page failing (raises `PlaylistFetchError`), a later page failing (stops and returns the partial result)
- [x] AI microservice unit tests for `extract_youtube_playlist_id`: a bare playlist id, a playlist URL's `list=` param, a watch URL's trailing `list=` param, and a plain video URL with no `list=` param rejected
- [x] AI microservice router tests for `POST /metadata/playlist-video-ids`: a successful expansion, an invalid playlist link (400), an upstream fetch failure (502), and the internal-API-key gate
- [x] Backend unit tests for `PlaylistExpansionService`: a successful expansion, an AI-service call failure, a null `video_ids` response, and `expandAndMerge`'s dedupe behavior with and without a playlist link
- [x] Backend unit tests for `BulkImportService`'s playlist-expansion-and-merge behavior, its re-enqueue-on-resolve behavior, one progress event published per submitted id with the right outcome, and a playlist-expansion failure propagating rather than importing silently
- [x] Backend unit tests for `CatalogSeedingService`'s equivalent playlist-expansion-and-merge behavior on the admin enqueue path
- [x] Backend unit test for `BulkImportProgressListener` routing an event to the right user's progress queue
- [x] Backend integration test proving the per-user STOMP wiring actually works against the real STOMP auth setup: subscribing to `/user/queue/bulk-import-progress` registers the session against the authenticated user in the real `SimpUserRegistry`, and publishing a `BulkImportProgressEvent` routes through the real broker without error
- [x] Frontend test: leaving and reopening the import screen mid-crawl (via the sidebar icon or the toast) shows the same live progress, not a reset state (done: the import page test "resumes the progress view from a stored job without starting over")

## Story 41 completed backend implementation

Completed task history. Remaining requirements and tests are tracked under the same story in TASKS.md. Original baseline and completion notes are retained below.

Checked against real code: `_append_youtube_data` in `prompt.py` already delimits the video description and instructs the LLM to treat it as data, not instructions, the only defense that exists today, and only on the final synthesis call. Applies to every submission path, not just story 40's bulk import, story 40 just raises the exposure by opening submission to any user's arbitrary YouTube content instead of only what's manually added one at a time today.

Two things settled through discussion:
- Reject compilations outright, even genuinely musical ones, a compilation isn't a single song and has no one correct answer for a round.
- Precision over recall on the non-music gate: a false reject is a cheap, recoverable resubmit or manual override; a false accept puts non-music content in front of a player mid-game, a worse and more visible failure. This project already holds itself to a "professional-grade, not just working" bar (`DECISIONS.md`).

- [x] Add a hard pre-pipeline filter, no LLM involved: reject when duration falls outside a generous song-length window (roughly 1-12 minutes) combined with YouTube's own `categoryId` not being Music (10), already-fetched data, no extra API cost
- [x] For the ambiguous remainder, non-Music category but song-length duration, add an LLM classification pass (structured output: `is_song`, `is_compilation`, confidence, reasoning) reading title, channel, and description for song-like versus gameplay-like signals

- [x] The combined structured precheck extracts title/artists/color and returns injection and song/compilation flags. Safety evaluation rejects flagged results before source gathering and year reconciliation
- [x] Full resolution and fast identification share this precheck. A verified duplicate can return earlier. No separate detector runs before every LLM call
- [x] Decided: a flagged injection attempt writes an abuse-visibility event (story 34's scope, alongside rate-limit-exceeded and report-submitted events), an attempted injection is evidence of intent, not just an uncertain submission, so it's tracked, not silently handled the same as an honestly ambiguous song. Depends on story 34's event pipeline existing. Whether the submission itself is also outright rejected, versus routed to manual review, still needs a call, not yet made
  - Settled and built: the submission is rejected outright (`DECISIONS.md`, 2026-09). The event write is a stubbed structured log line marked `TODO: story 34` until story 34's event pipeline ships

Tests:
- [x] Unit tests for the hard duration+category filter, including the boundary values of the song-length window
- [x] Unit tests for compilation rejection
- [x] Unit tests for the injection-detection check (mocked LLM call): flags known injection patterns, passes clean text through unaffected
- [x] Integration test: a submission through any path, single-song or bulk, that fails classification never reaches the full metadata pipeline
  - Covered for the resolve path: a rejected submission is asserted never to reach source gathering or the synthesis call. Story 40's bulk-import path has since landed but doesn't have this same integration test coverage yet

## Dropped story 26: Cache metadata pipeline results by artist/title or YouTube ID

Scope review: two other mechanisms already cover a chunk of what a cache would. Story 40's batch YouTube-ID lookup catches an already-known exact ID before the pipeline runs at all, no external calls, no LLM. Story 16's pgvector similarity check catches a near-duplicate submission (different wording, same song), which a plain artist/title or YouTube-ID cache key would miss anyway since it isn't an exact-key match. What a cache layer adds on top of both: avoiding a second full pipeline run for the same exact YouTube ID submitted twice in quick succession, before story 40's alternate-ID mapping exists to catch it structurally, or during a burst where both submissions arrive before the first is persisted. That's a narrower case than the story's original framing suggested.

- [x] Decide whether the narrower exact-repeat case needs its own cache (dropped: story 40's batch lookup and story 16's pgvector check cover the intended value)
- [x] Add a cache layer in front of `resolve_metadata` (dropped with the story)
- [x] Decide cache backend (not needed because the story is dropped)
- [x] Set a TTL or invalidation policy (not needed because the story is dropped)
- [x] Coordinate with story 16 (superseded by the documented story-16 and story-40 behavior)

Tests:
- [x] Unit tests for cache hit/miss behavior (not needed because the story is dropped)
- [x] Unit test for TTL expiration (not needed because the story is dropped)

## Story 28: Lobby light mockup synchronization

- [x] `GroupLobbyLight.dc.html` still reflected an older lobby layout: a sticker-card player list with stat rows and pill badges, where `GroupLobbyDark.dc.html` uses an orbiting-avatar layout with drift-animated positions and lobby-btn controls. Rebuilt to match; its `GroupLobbyChat`/`GroupLobbyEightPlayers`/`GroupLobbySettings`/`GroupLobbyTwoPlayers` variants were already in sync. Every `*Light.dc.html`/`*Dark.dc.html` pair in `docs/design/source/` is now structurally in sync, colors translated to this project's light palette rather than copied from dark.

## Story 28: Batch F: component boundary and accessibility

- [x] Keep shadcn primitives for interactive controls and add focused primitives only where the current set has a gap
- [x] Improve keyboard-visible focus, controls, and readable opaque surfaces for the chat overlay and voice sidebar
- [x] Audit the affected light and dark theme colors against WCAG AA text contrast

Tests:

- [x] Run frontend lint and production build

## Story 28: Marketing recovery and design-source synchronization

- [x] Recover the landing and auth mockup-fidelity implementation from the preserved 2026-09-17 checkpoint, without importing unrelated Batch A changes
- [x] Render the recovered landing and login pages against their Dark desktop and mobile mockups and correct any remaining layout differences
- [x] Reconcile the structurally divergent Light mockups with their authoritative Dark counterparts: `GameSessionDJ`, `JoinInvite`, `PlaylistDetail`, and `SongDetail`
- [x] Synchronize `docs/design/hittiguess-design.html`'s embedded source files with `docs/design/source`

Tests:
- [x] Verify every embedded mockup entry matches its source file after synchronization
- [x] Capture the recovered landing and login at their mockup viewport sizes in both themes

## Story 28: Marketing interaction polish

- [x] Remove the colored underlines from the three landing feature paragraphs
- [x] Make the landing and auth theme slider animate its thumb and page colors, with direct Light and Dark selection
- [x] Add the shared theme slider and a landing-page link to every authentication screen
- [x] Match the auth primary and Google button dimensions to the mockup controls
- [x] Make the wordmark waveform smoother, slower, and less repetitive

Tests:
- [x] Verify both theme choices on landing and authentication pages and capture the animated slider states
- [x] Render login and register in both themes and compare their control proportions with the mockups

## Story 28: Marketing theme-switch correction

- [x] Replace the two-choice theme control with a single full-track toggle that switches theme from any click target
- [x] Match the switch track and moving thumb proportions without clipping on landing or auth surfaces

Tests:
- [x] Verify a click on both ends and the center of the switch toggles the theme once

## Story 28: Marketing theme-switch animation

- [x] Animate the compact toggle thumb between its Light and Dark positions independently of the page color transition

Tests:
- [x] Verify the thumb visibly slides in both directions

## Story 28: Global scrollbar styling

- [x] Add a theme-aware custom scrollbar used by every page and reserve its layout gutter to prevent content shifts

Tests:
- [x] Verify the scrollbar track and thumb in both themes on a scrollable page

## Story 28: Global scrollbar refinement

- [x] Remove the scrollbar gutter from non-scrollable pages and make the scrollbar track transparent

Tests:
- [x] Verify scrollable and non-scrollable pages retain their intended layout in both themes

## Story 28: Marketing hydration and CI correction

- [x] Render the saved theme only after hydration so the server and client switch markup match
- [x] Initialize waveform variation after mounting to keep component render pure

Tests:
- [x] Run frontend lint and production build, then confirm the browser has no hydration errors

## Story 28: Global overlay scrollbar

- [x] Replace browser-owned scrollbars with a compact global overlay thumb that does not consume content width

Tests:
- [x] Verify the overlay appears only on scrollable pages and remains over content in both themes

## Completed LAN playtest readiness

Chore, no story: opening the local stack to other devices on the LAN for
multi-device testing before deployment. Confirmed against the code that no
behavior change is needed: all API and WebSocket URLs derive from
`NEXT_PUBLIC_API_URL`, invite links use `window.location.origin`, cookies
carry no `Domain`, and CORS plus email-link hosts are env-driven. Google
sign-in is unavailable over LAN; testers use local accounts.

- [x] Document the three LAN env values in both `.env.example` files
- [x] Add a local-network playtest section to `docs/DEV_SETUP.md`
- [x] Allow the dev server's LAN origin: Next.js blocks non-localhost origins on dev-only assets (`/_next/*` chunks return 403 with no client JS at all), so `next.config.ts` derives `allowedDevOrigins` from `NEXT_PUBLIC_API_URL` instead of hardcoding a machine-specific IP

- [x] The lobby's `min-h-[720px]` on `<main>` still pushed the footer actions below the fold on a short or zoomed window (verified at 1280x600, despite batch 3 recording it fixed). Give the member stage its own minimum height and let it scroll inside the middle section instead
- [x] When the admin and another member leave at the same moment, the admin's leave promotes a member whose row the other leave just deleted, and the request fails with a 500. Lock the group row while leaving, the same way joins do
- [x] The two lobby e2e specs seed fewer songs than a session now needs (players times the win condition), so their start-session steps fail. Seed enough songs
- [x] The story 47 e2e still looks for the per-song "Resolving song details..." rows that the inline import banner replaced. Assert the banner and its link to the import page instead

Tests:
- [x] e2e: the lobby's footer actions stay in the viewport at 1280x600
- [x] Integration test: an admin and a member leaving at the same moment both succeed
- [x] Fix the pre-existing session page test type error blocking `npm run build` (found during LAN verification, untouched by the LAN branch; the mock session type now allows a null round, build passes)
- [x] Hydration warning on the login page over LAN: caused by the Dark Reader extension rewriting SVG attributes before React hydrates, not by app code; extension-free browsers hydrate cleanly. No code change; disable Dark Reader for the site since it also fights the app's own theme toggle
- [x] Lobby start flow rework from playtest feedback: playlist chip opens a tier popup (easy/medium/hard/custom) instead of a separate modal; custom opens a fullscreen multi-playlist picker with a chosen list and a back path; the standalone custom-start entry point is gone; the two-player minimum shows only as a popup on Start instead of a persistent note; settings save reports success or failure by toast

## Completed LAN playtest findings (PC client vs laptop server)

Reported during the first multi-device playtest. Items marked reproduce-first may be stale-bundle symptoms from before the `allowedDevOrigins` fix; verify each against the fixed stack before changing code.

Confirmed bugs (verified in code, fix directly):
- [x] Clipboard copies assume `navigator.clipboard`, which is undefined over plain-HTTP LAN, so every invite and results copy throws. Add a shared copy helper with a non-Clipboard fallback and use it at all five call sites
- [x] Export renders as an inline section, not a dialog, with no preview and only info/QR plus A4/Letter. Convert to a dialog (done); combined info+QR output and extra paper sizes need backend support and land separately (see ARCHIVE.md's Fix: Export paper sizes, combined info+QR output, and playlist description backend section)
- [x] Library tabs run Owned-first with All last. Move All first and default it; put Join left of Create playlist with a code/link popup below it
- [x] Edit-playlist save has no toast and fails silently; cancel gives no feedback. Add success toast with detail redirect (already redirects) and an error message
- [x] Playlist description has no backend support at all (no column, no update field), so the edit-page description field silently drops input. Needs an entity/migration/endpoint slice before the field can work (see ARCHIVE.md's Fix: Export paper sizes, combined info+QR output, and playlist description backend section)

Reproduce-first on the fixed stack:
- [x] YouTube playlist import stuck at connecting (real bug, not stale-bundle: the page never opens the socket it gates on. Fixed by dropping the gate since expansion is REST)
- [x] Add-by-YouTube-link metadata fetch failures (fixed and verified end to end on LAN in batch 2, see `ARCHIVE.md`: the failures were the AI service being down plus the add page's queue-hook 500)
- [x] Export download and print doing nothing (verified working on LAN in batch 2, see `ARCHIVE.md`: the failures were a stale bundle)
- [x] Edit-playlist save and cancel reported dead (covered by the save fix above; cancel resets the name draft, description waits on backend support)

Lobby redesign (own batch):
- [x] Join-call button placement (settled in batch 3, see `ARCHIVE.md`: the slim rail keeps the join action on top)
- [x] No sidebar collapse control; hide the right sidebar outside calls except on the group lobby page; match the left sidebar width (done in batch 3, see `ARCHIVE.md`)
- [x] Playlist selection as a near-fullscreen overlay with bottom lobby actions still visible (superseded by batch 3's tier popup and fullscreen custom picker, see `ARCHIVE.md`)
- [x] Difficulty options (easy/medium/hard/custom) directly in playlist selection; custom opens the fullscreen multi-playlist picker with a back path; remove the standalone custom start (done in batch 3, see `ARCHIVE.md`)
- [x] Two-player minimum only as a popup on Start, never persistent (done in batch 3, see `ARCHIVE.md`)
- [x] Lobby content shrinks on zoom instead of pushing bottom actions off screen; avatar and name animate as one unit (avatar and name done in batch 3; the zoom half didn't hold and is fixed below)

Library and shell redesign (own batch):

- [x] Sidebar logo animation genuinely random per sound-wave input, not a fixed loop (done in batch 4 below)
- [x] Group nav button only when in a group, stronger highlight on the group page, Play routes into the existing group (done in batch 4 below; Play already opens the active group)
- [x] Playlist member stack matches the uploaded reference (overlapping avatars plus overflow count) (done in batch 4 below)

Settings and chat (own batch):
- [x] Restyle settings dropdowns off the native control look, verified by screenshot (done in batch 4 below)
- [x] Chat panel floats above its button like the settings panel does (done in batch 4 below)

Feedback polish (cross-cutting, own batch):

Audited against the real code: every page-level `useGet*` query already renders a spinner, `animate-pulse` block, or placeholder text while loading except the two gaps below; most mutations show a pending state on their triggering control but skip the toast half; there's no exit-animation tooling (no `framer-motion` or equivalent) anywhere in the repo, so this batch adds entrance motion via the already-used `tw-animate-css` `animate-in`/`fade-in-0` utilities (the same primitive every shadcn overlay already uses), not new exit-animation infrastructure.

- [x] Loading: the playlist edit page renders `useGetPlaylist`/`useGetMembers` with no `isLoading` handling at all, showing blank name/color/description fields and an empty member list on first paint. Add a loading skeleton for the whole page
- [x] Loading: the admin catalog backlog's stat tiles swap to a bare `"..."` string while loading; use the existing shadcn `Skeleton` component instead
- [x] Loading: the explore and library pages showed bare "Loading..." text; swapped both for a `Skeleton` card grid matching the loaded layout's shape
- [x] Toasts: playlist edit page's `uploadCoverImage`, `selectColor`, `togglePublish`, and the invite-link copy button; `MemberRow`'s `toggleGrant`/`kickMember`/`banMember`
- [x] Toasts: explore page's save mutation (no unsave action exists on this page, a saved card just shows disabled)
- [x] Toasts: group lobby's `startSession` and `leaveGroup` mutations had no error feedback at all (button just stopped spinning on failure); `generateSet`/`startWithSongs`/`startCustom` already show errors inline via `startError` and their successes navigate or open a visible review step, so those were left as-is rather than adding a redundant toast
- [x] Toasts: admin catalog backlog's enqueue mutation; admin report queue's resolve/dismiss mutations
- [x] Toasts: copy-from-playlist import mutation gets a success toast naming the count added (`isError` already renders inline and the YouTube-link expand mutation's failure already renders inline too, so neither needed a toast on closer look, just the copy-from-playlist success case was genuinely silent)
- [x] Toasts: group and playlist join-by-invite mutations already render their failure inline (`setError`) and their success navigates, so no toast was actually missing here on closer look, corrects the earlier audit
- [x] Motion: apply `animate-in fade-in-0` (with `slide-in-from-top-1` where a list is involved) to the playlist edit page's loaded content, the admin backlog and report queue lists, and the explore/library grid, matching the existing Radix overlay convention rather than inventing a new one

Tests:
- [x] Frontend lint and the two password-flow page tests stay green
- [x] Frontend tests for the new toast coverage on the playlist edit page, the explore save action, and the admin backlog/report queue actions
- [x] Frontend test for the playlist edit page's loading skeleton rendering before `useGetPlaylist` resolves

## Completed LAN playtest findings, batch 4 (library, shell, settings, chat)

- [x] Playlist member stack shows the overlap plus overflow count per the reference
- [x] Explore call-to-action carries an icon
- [x] Sidebar logo bars randomize per mount instead of a fixed loop
- [x] Group nav button exists only in a group, stronger highlight on the group page
- [x] Settings dropdowns use the shadcn Select instead of native controls
- [x] Lobby chat floats above its button

Tests:
- [x] Stack overflow, Radix settings selects, group button rules, floating chat variant, plus screenshot verification of settings and chat

## Release playtest fixes: completed implementation slice

The following implementation exists in the current source. This record does not close browser rendering, reconnect recovery, live TURN/audio acceptance, or the remaining test tasks.

- [x] Keep the admin crown attached to the actual admin while lobby state refreshes
- [x] Sum all selected playlist song counts in the lobby selector and selected-playlist chip
- [x] Restore Join playlist as the Joined-library end tile
- [x] Replace playlist UUID invite codes with short unique letter codes and copy only the
  requested link or code
- [x] Drive every visual countdown from server deadlines, including the round intro
- [x] Surface actionable audio diagnostics for HTTP LAN origins and unsupported tab-audio
  browsers without weakening the real-YouTube playback rule
- [x] Stable lobby member sorting, member-ID-derived initial colors, and real avatar images are implemented in the lobby page; the final name-length and refresh acceptance checks remain open
- [x] The tier picker uses Confirm and contains Easy, Medium, Hard, and Custom with icons and a divider; the single-row layout acceptance check remains open
- [x] Lobby Chat, Settings, and playlist popups close competing popups and respond to outside clicks; final positioning and interaction acceptance remains open
- [x] Playlist detail exposes Import playlist inside Add song and uses the wider search control; rendered action-discoverability acceptance remains open
- [x] Session round changes clear placement and link-out state, and round events invalidate session, guess-state, and DJ link-out queries; recovery after missed disconnected events remains open
- [x] TURN credential minting and STUN-only failure fallback are implemented and covered by TurnCredentialsServiceTest; real configured TURN relay verification remains open

Existing tests cover Confirm and outside-click lobby interactions, round-event query invalidation, session intro states, and mocked TURN response/fallback behavior. The combined test requirements remain active until all their requested cases are covered.

## Completed roadmap implementation history

Historical roadmap summaries and the completed frontend implementation batch plan. Remaining verification and deployment work is tracked in ROADMAP.md and TASKS.md. Original milestone claims below describe the earlier roadmap rather than current acceptance status.

### Shipped implementation summary

Story 39 (group), story 10 (game session), story 11 (WebSocket sync), story 9 (DJ link-out), story 12 (voice chat), story 13 (group text chat), story 14 (song search), story 17 (community reports and confirmations), story 18 (verification promotion), story 24 (parallelized metadata fetches), story 30 (difficulty-tuned generation, including public playlists), story 35 (ground-truth API), story 37 (privacy/GDPR), story 40 (catalog seeding and bulk import), story 41 (submission content safety), story 45 (playlist-to-playlist import), and story 46 (playlist membership) are all `Implemented` on the backend. So is nearly everything else from the original Phase 0/1 backlog (song schema reconciliation, the relational fix, pgvector duplicate detection, Discogs sourcing, rate limiting, the analytics data store, open-source collaboration files, test user infrastructure, the database split and metadata-minimization cross-references, the DeepInfra LLM client). Stories 22 (test coverage), 48 (comment cleanup), and 49 (naming consistency) have shipped and archived in full, and their rows are removed from `PROJECT_STATE.md`'s table entirely. See `ARCHIVE.md` for the full completed list and `PROJECT_STATE.md` for each remaining story's row.

Story 28 now contains the implemented frontend surface for those backend stories through Batch F, and story 47's build clusters have landed on top of it. The remaining work is verification and the explicitly open states listed in `TASKS.md`, not a second frontend implementation pass for every backend story.

### Completed story 28 implementation batches

The old batch plan sequenced one story per PR through Phase 1 and Phase 2; that work is done; most of those stories landed out of the order that plan originally picked, through branches it never named, and the plan itself stopped tracking reality several batches ago. It's replaced here with a batch plan for the one piece of sequential work actually left: story 28's implementation phase, broken into the same screen clusters `docs/design/hittiguess-design.html` and `FRONTEND_CONTENT.md` already group the 53 mockups into, each batch wiring its cluster against the real backend the stories above already shipped rather than mock state.

Per `AGENTS.md`'s workflow, each batch is still its own branch off `dev` and its own PR; several may be open for review at once, and the project owner reviews and merges them asynchronously. Update this list's checkmarks as each batch's PR merges into `dev`.

- [x] Batch A: Existing pages redesign, with the new visual system implemented across auth, landing, the shared shell, and playlist/song pages. Route smoke and rendered comparison remain open.
- [x] Batch B: Playlist screens, with Explore, Edit playlist, YouTube import, and copy-from-playlist implemented, including processing, progress, sidebar, and toast states. The choose-source and existing-playlist loading, empty, and error states remain open, along with route smoke and rendered comparison.
- [x] Batch C: Song review and search, with `AddSongForm.tsx` link and keyword search, review states, report, and confirmation actions implemented. Broader search/report state coverage and rendered comparison remain open.
- [x] Batch D: Admin views, with the catalog backlog and report review queue implemented behind the `ADMIN` route guard. Auth/action coverage, route smoke, and rendered comparison remain open.
- [x] Batch E: Gameplay screens, with the group lobby, game session/timeline, betting, DJ link-out and audio cutoff, voice/WebRTC, text chat, turn notification, away widget, and results/leaderboard implemented against the real backends. The visual matrix, representative-state tests, and accessibility checks remain open. Live Playwright gameplay validation requires the backend services to be started from this same checkout.
- [x] Batch F: Cross-cutting implementation tasks, the component/token boundary decision (shadcn primitives versus outright replacement), and the accessibility pass (color contrast, keyboard navigation, the semi-transparent chat overlay and voice sidebar specifically)

## Resolved project-state questions

- Where is the current Postgres instance hosted? Supabase, confirmed.
- Beta deployment: Vercel hosts the frontend, Azure Container Apps Consumption hosts the Spring core and FastAPI AI service, and Supabase remains the database provider. The two services use separate Container Apps in one environment; the core app has external HTTPS/WebSocket ingress while the AI app stays internal-only. A fixed-price Hetzner deployment remains the migration path if sustained Azure usage exceeds the whole-deployment cost ceiling. See stories 7 and 8 in TASKS.md.
- Beta database layout: two new Supabase projects, one transactional Postgres+pgvector database used by both backend services and one append-only analytics Postgres database used only by the Spring core. No database-per-service split is planned.
- Metadata source API usage: source set is MusicBrainz, Discogs, Wikidata, and Wikipedia; Genius, Last.fm, and iTunes were reviewed and dropped rather than fixed (see `docs/DECISIONS.md`).
- Compliance and production-readiness: privacy policy, terms of service, GDPR compliance, and observability were a stated goal in `docs/VISION.md` with no story attached. Now stories 37 and 38.
- Story 10's session-state persistence and win-condition scaling were open questions. Both resolved: ephemeral Postgres rows, and an admin-configured card count bounded by player count. The group/game-session split that resolved them is documented in `ARCHITECTURE.md` and `GAME_DESIGN.md`, and logged in `DECISIONS.md`. Now story 39.
- Flutter app: keep. In the meantime it follows the same real-link-out rule as the rest of the product, opening the real YouTube app instead of an embedded or hidden player, no exceptions.
- The community verification/report system: report resolution stays fully manual, an admin decides every case, nothing auto-changes `verificationStatus`. The admin review queue ranks by a five-tier priority order (converging reports first, then non-converging reports, then confirmed-but-unreported cards, then unconfirmed cards, `VERIFIED` cards with no report never appear at all), not submission time. See `DECISIONS.md`.
- Story 23: release year is one mutable field plus `verificationStatus`, not a separate `submittedYear`/`verifiedYear` pair. Once verified, the field doesn't change except through the same review process that verified it in the first place.
- Story 30: medium-difficulty group scoring uses the median of the group's individual predicted scores, a middle ground between easy's worst-case protection (lowest individual score) and hard's plain average, with no extra weighting factor to tune.
- Story 32 (periodic LLM catalog audit) is dropped, so its relationship to story 18 no longer applies: every song already flows through story 18's verification pipeline on submission, and again through the patient tier after the fast tier answers, making a separate scheduled audit pass redundant.
- Story 35: read YouTube's actual Developer Policies directly rather than a summary. Section III.E.4.h prohibits substituting or deriving new metrics from YouTube's own numeric/engagement data (its own example is about view/like counts), it does not restrict publishing independently-sourced facts (artist, title, release year, all CC0 from MusicBrainz/Discogs/Wikidata) merely because a YouTube video's title or channel name was used as a lookup key to find them. Story 35 itself is clear to ship as designed; see the new open item above for a related but separate constraint this same research surfaced.
- Story 23: a song's artists are an ordered list, each tagged `MAIN` or `FEATURED` (more than one `MAIN` artist is allowed, a joint credit like "Queen & David Bowie" has two, neither featured). The role tag is display-only, guessing and scoring treat every artist on the list identically. A remix, cover, or mashup clause is the only thing that survives the AI microservice's title-cleaning pass, a `(feat. X)` clause instead gets stripped and extracted into the artist list; each remix/cover/mashup becomes its own separate `Song`, not a variant of the original.
- Story 30: a country/language filter dimension is dropped. A difficulty-generated set defaults to international scope instead, using Wikidata's sitelinks count (already validated during the metadata-sourcing spike) as the signal. That same sitelinks count also weights difficulty tiering directly (easy leans toward higher-sitelink, more widely-recognized songs; hard carries no such weighting), not just the international-scope gate, doubling as a cold-start proxy before a song has enough real guesses for the aggregate score to mean anything. Playlist selection is exactly two top-level modes, Difficulty-Based (Auto-Generated) and Custom (a playlist the player owns, is a member of, or that's published publicly, or one pasted directly); theme-request generation is dropped, publishing a playlist publicly stays a real capability, see the 2026-09 `DECISIONS.md` entry.
- Story 10: every player except the DJ, the active player included, can guess a round's title/artist. Only the active player's guess affects tokens; every guess, active or not, feeds two session-long leaderboards ("Most Artists Guessed," counting every correct individual artist name regardless of a song's total artist count, and "Most Titles Guessed"), shown alongside the main card-count ranking at session end.
- Typo tolerance for in-round artist/title guesses (see `GAME_DESIGN.md`'s Earning tokens section): normalize both the guess and the canonical answer (lowercase, strip punctuation, strip diacritics, collapse whitespace) and compare with Damerau-Levenshtein edit distance, a flat budget of 1 regardless of title length. See `DECISIONS.md`.
- Database split: the project has one database split worth defining explicitly, the boundary between the core transactional Postgres+pgvector instance and story 33's separate analytics/event store. Now story 42. No second transactional database (e.g. one per service) is planned.
- Story 37's legal/static pages: exactly two, Privacy Policy and Terms of Service. A cookie-consent page stays gated on story 34 shipping, no other legal or static page is planned.

Current product rules are maintained in GAME_DESIGN.md, ARCHITECTURE.md, and SYSTEM_REFERENCE.md. DECISIONS.md retains the decision history. Contradictions listed in the documentation audit remain pending review.

## Documentation audit: 2026-10-05

- [x] Identify completed work retained in active docs and distinguish archive candidates from valid open follow-ups
- [x] Compare design docs and mockups with frontend, backend, and AI implementation; record conflicts and omissions without choosing a source of truth
- [x] Identify incomplete documentation claims contradicted by implementation
- [x] Validate report references and distinguish source evidence from runtime verification

Findings, source references, and reviewed outcomes are preserved in [the October documentation audit](#documentation-audit-october-2026).

## Story 10: Game session

Checked against real code: no session model exists, this is greenfield work. Based on the `GameSession` shape and round flow in `ARCHITECTURE.md`, and the round/token/reconnect rules in `GAME_DESIGN.md`.

Built on `feature/game-session`, stacked off `feature/websocket-sync`. The gameplay frontend is implemented in story 28; its visual matrix, representative-state tests, and accessibility checks remain open. See `DECISIONS.md` for the round-rotation, timer-scheduling, and betting-concurrency design choices this batch resolved.

- [x] Implement `GameSession`, `Player`, `Round`, and `Guess` as ephemeral Postgres rows, purged when the session ends
- [x] Initialize a session from the group's current settings when the admin starts it (playlist(s), DJ mode, win-condition card count), snapshotting the group's connected members as the roster
- [x] Assign round 1's active player and DJ
- [x] Turn rotation: the active player rotates each turn, and a round completes after every eligible active player has taken a turn. The DJ stays fixed or rotates per the group's setting, skipping players marked `Left`
- [x] Guess placement and lock-in: before/after/between on the active player's timeline. Lock-in sound effect is a frontend concern, not built this batch (backend only)
- [x] 3-5 second countdown after lock-in, then a 15-second betting window; skip the window entirely if no player holds a token
- [x] Betting: every token-holding player may bet during the window, at the same time as each other, each on a different gap in the active player's own timeline than the one the active player just locked in, one bet per interval rather than one bet per round; concurrency-safe so only the first bet on a given gap is accepted and a losing attempt doesn't cost a token; a player still can't bet twice in the same round; a skip-betting action ends the window early
- [x] Automatic reveal once the betting window closes: broadcast the song's artist, title, and year to every player, off the same window timer, with no DJ or player action triggering it
- [x] Artist/title guess box, available to every player except the DJ during placement until lock-in, independent of timeline placement; only the active player's fully correct guess awards a token, matching normalizes both strings (lowercase, strip punctuation, strip diacritics, collapse whitespace) and compares them with Damerau-Levenshtein edit distance, a flat budget of 1 regardless of length (see `DECISIONS.md`). For a song with more than one artist (main or featured, story 23), naming any single one of them correctly is enough for the token, not all of them
- [x] Scoring: apply the four outcome rules in `GAME_DESIGN.md` (correct placement keeps the card even on a tied release year, and every bet is lost regardless; a wrong placement with a bet sitting on the gap that's objectively correct for the active player's timeline gives the card to that bettor's own timeline, inserted at wherever it objectively belongs there; a wrong placement with no bet on the correct gap, whether no one bet there or no one bet at all, discards the card)
- [x] Track two running per-player tallies for the session, fed by every player's guesses, active or not: total individual artists correctly named (every correct name, main or featured, from any song, adds one, regardless of how many total artists that song has) and total fully-correct title guesses. A non-active player's guess never earns a token or affects placement/betting, it only feeds these two tallies
- [x] Win condition: the current full-pass round completes after a player reaches the group's configured card count; the highest card count wins, with joint winners on a tie, bounded 5-20 for a 2-3 player group or 5-15 for a 4-8 player group (reuses `GroupService`'s existing validation, not re-implemented)
- [x] Player disconnect: mark `isConnected` false, leave timeline/tokens/turn order untouched
- [x] Player explicit leave: mark `Left`, exclude from future turns and DJ rotation, existing timeline cards still count toward the final results
- [x] Active-player turn timeout: if the active player is disconnected when their turn comes, or disconnects mid-turn, auto-skip after 90 seconds and mark them `Left`
- [x] Auto-abandon the session after 10 minutes with zero connected players, no results export in that case
- [x] Downloadable results export when a session completes normally, including the main card-count ranking and the two separate "Most Artists Guessed"/"Most Titles Guessed" leaderboards
- [x] Purge all session state (roster, rounds, guesses) once the session ends or is abandoned, hand control back to the group (`GroupService.recordGameSessionEnded` now also reopens the group, see `DECISIONS.md`)
- [x] Frontend: drag-and-drop timeline placement, cards animate apart to open a gap with no overlap, animate back into place once placed. Deferred to story 28, backend only this phase (done: drag placement with gap previews on the session page (`placementDrag`))

Tests:
- [x] Unit tests for the guess-matching function: normalization (punctuation, diacritics, whitespace) and the flat edit-distance-1 budget, covering both a correct-typo case and a same-distance wrong-word case (`DECISIONS.md`'s worked examples), plus the multi-artist any-one-correct rule (`GuessMatcherTest`)
- [x] Unit tests for scoring: all four outcome rules, including the tied-release-year case (`GameSessionServiceTest`)
- [x] Unit tests for the two leaderboard tallies: a non-active player's guess updates them without touching tokens or placement; a multi-artist song credits a correct featured-artist name the same as a correct main-artist name (`GameSessionServiceTest`)
- [x] Unit tests for win-condition bounds: 5-20 (2-3 players) and 5-15 (4-8 players), including the boundary values (`GroupServiceTest`, since `GameSessionService` reuses that validation rather than re-implementing it)
- [x] Unit tests for round rotation, both fixed and rotating DJ settings, and rotation skipping `Left` players (`GameSessionServiceTest`)
- [x] Unit tests for the active-player turn timeout, including the boundary at 90 seconds (`GameSessionServiceTest`)
- [x] Unit test: reveal fires automatically once the betting window closes, with no DJ or player trigger required (`GameSessionServiceTest`)
- [x] Integration test: full session lifecycle, admin starts, roster snapshot, several rounds, win condition hit, results export generated, state purged (`GameSessionLifecycleIntegrationTest`)
- [x] Integration test: auto-abandon path, session torn down after 10 minutes with zero connected players, confirms no export is generated (`GameSessionLifecycleIntegrationTest`)
- [x] Integration test: betting concurrency, multiple simultaneous bet attempts on the same guess, exactly one accepted, no token lost by the others (`GameSessionBettingConcurrencyIntegrationTest`, real threads against a real Postgres instance)
- [x] Integration test: betting window skipped entirely when no player holds a token (`GameSessionLifecycleIntegrationTest`)
- [x] Integration test: player disconnects mid-turn, doesn't reconnect within 90 seconds, ends up `Left`, and a later reconnect attempt after that point doesn't restore active status (`GameSessionLifecycleIntegrationTest`)

The remaining frontend requirements and tests are tracked under story 28 in TASKS.md.

## Story 11: Real-time game sync over WebSocket

Checked against real code: no WebSocket layer exists, this is greenfield work. Based on the sync model in `ARCHITECTURE.md` (REST for group/session creation and join, WebSocket for state changes). Covers both the group and the game session, not just the session.

This batch built the general STOMP infrastructure and the full group-side half. Story 10's batch (`feature/game-session`) then built the session-side half on top of it in full: destinations, broadcast, disconnect handling, and presence registration. The two frontend tasks stay deferred project-wide for this phase of batches, backend only. See `DECISIONS.md`'s corresponding entries for the destination-naming convention, the messaging pattern chosen, and the full list of deferrals.

- [x] Add the Spring WebSocket/STOMP dependency and base config to the core service (`WebSocketConfig`, `spring-boot-starter-websocket`)
- [x] Authenticate the WebSocket handshake against the existing JWT auth (`StompAuthenticationChannelInterceptor`, validated on the STOMP CONNECT frame)
- [x] Define per-group STOMP destinations for broadcast (membership, settings changes, chat, voice signaling) and a client-to-server channel for admin actions (`GroupDestinations`); chat and voice are naming-convention placeholders only, no send/receive logic, stories 13 and 12 still own that
- [x] Define per-session STOMP destinations for broadcast (round events) and a client-to-server channel for actions (guess, bet, reveal). Built in story 10's batch (`SessionDestinations`), following the parallel convention `GroupDestinations`' javadoc had already reserved
- [x] Broadcast group events: member joined/left, settings changed, game session started (`GroupService` publishes a `GroupBroadcastEvent` via `ApplicationEventPublisher`, `GroupBroadcastListener` forwards it to the right STOMP topic); member connection changes (disconnect/reconnect) and admin transfer broadcast the same way, a natural extension of "membership changes" beyond the story's literal four events, see `DECISIONS.md`
- [x] Broadcast round events: round started, guess locked, bet placed, reveal triggered, round scored, next round. Built in story 10's batch (`GameSessionService` publishes a `SessionBroadcastEvent`, `SessionBroadcastListener` forwards it to the session's round or ended topic)
- [x] Handle disconnect, group-member half: on WebSocket disconnect, mark the member's `isConnected` flag false without ending the group (`GroupSessionEventListener` reacting to `SessionDisconnectEvent`, calling `GroupService.disconnectMember`)
- [x] Handle disconnect, in-session-player half: built in story 10's batch (`SessionSessionEventListener` reacting to `SessionDisconnectEvent`, calling `GameSessionService.disconnectPlayer`, which also starts the 90-second turn-timeout clock when the disconnecting player is mid-turn)
- [x] Wire group creation/join to register the joining client on the group's topic: the client subscribing to its group's membership topic is what registers presence in `GroupPresenceRegistry` (`GroupSessionEventListener` reacting to the subscription)
- [x] Wire game session start to register the joining client on the session's topic. Built in story 10's batch: a client subscribes to the session's round topic once `GAME_SESSION_STARTED` fires, which `SessionSessionEventListener` reacts to the same way `GroupSessionEventListener` reacts to the membership-topic subscription
- [x] Log the group-side state events this story broadcasts (membership, settings changes) on a per-group timeline: a structured `groupEvent type=... groupId=...` line (`GroupBroadcastListener`), a shape a later addition can log alongside using the same two fields
- [x] Log round events alongside the WebRTC connection lifecycle events story 12 adds. Built in story 10's batch on the same two-field shape (`sessionEvent type=... sessionId=...`, `SessionBroadcastListener`); story 12's WebRTC events, not yet built, can log alongside it later
- [x] Frontend: keep the group/session WebSocket connection alive while navigating to other parts of the app, minimize the game to a small persistent widget instead of requiring the player stay on the game screen. Deferred: this batch is backend only, per standing instruction; revisit alongside story 28's redesign or whenever story 10's frontend lands (done: `components/active-session-widget.tsx` keeps a game-in-progress card on every other route)

Tests:

- [x] Integration test: a client can disconnect and reconnect to a group's topic and keep receiving broadcasts correctly, membership state isn't lost or duplicated across the reconnect (`GroupWebSocketIntegrationTest`, asserted against the real STOMP simple broker's own subscription registry)

- [x] Unit tests for the disconnect handler, group-member half: the flag flips without ending the group (`GroupServiceTest`, `GroupSessionEventListenerTest`)
- [x] Unit tests for the disconnect handler, in-session-player half: built in story 10's batch (`GameSessionServiceTest`'s and `GameSessionLifecycleIntegrationTest`'s disconnect/turn-timeout tests)
- [x] Unit tests for JWT handshake authentication: a valid token connects (sets the STOMP session's user), an invalid or missing one is rejected (`StompAuthenticationChannelInterceptorTest`)
- [x] Tests that the right group events actually get broadcast when `GroupService`'s methods run: member joins/leaves, settings change, session starts, disconnect/reconnect, admin transfer (`GroupServiceTest`'s event-publishing tests, `GroupBroadcastListenerTest`'s destination-routing tests)

The remaining frontend requirements and tests are tracked under story 28 in TASKS.md.

## Story 12: Voice chat

Blocked on story 11 (WebSocket layer) and story 39 (group): voice is scoped to the group's lifetime, not the game session's, and its signaling rides the WebSocket layer. Both have now shipped (backend). Confirmed against real code: `Member.isInVoice` and the member-gated `/api/groups/{groupId}/voice/join` and `/api/groups/{groupId}/voice/leave` endpoints already exist from story 39, flipping the presence flag but not broadcasting it. No WebRTC signaling relay, no TURN-credentials endpoint. The WebRTC mesh itself, `RTCPeerConnection`, `getUserMedia`, ICE handling, audio elements, and every piece of join/leave/mute UI live in the browser and belong to story 28's gameplay pass, per this file's frontend-consolidation preamble. Voice is inherently browser-side, so the backend slice is only the parts that must run server-side: relaying signaling between members, broadcasting presence, and minting TURN credentials.

Backend slice:
- [x] STOMP signaling relay: a member-gated `@MessageMapping` on `/app/groups/{groupId}/voice/signal` that forwards an SDP offer, SDP answer, or ICE candidate from one member to the group's voice topic, tagged with the sender and the intended recipient so peers route it client-side. Reuses the story 11 STOMP config, the CONNECT-frame JWT principal, and the group membership check, matching the `GameActionController` pattern
- [x] Broadcast voice presence on join and leave so other members see the roster change live, reusing story 11's group broadcast-event and listener indirection rather than a bespoke channel
- [x] TURN credentials endpoint: member-gated `GET /api/groups/{groupId}/voice/turn-credentials` returning the ICE server list a client feeds `RTCPeerConnection`. Reads the Cloudflare TURN key from a config property; when the key is absent, returns STUN-only ICE servers and omits TURN, deferred until the real Cloudflare key is provisioned in this environment
- Deferred to story 28: WebRTC mesh peer setup, `RTCPeerConnection` lifecycle, `getUserMedia`/microphone, ICE negotiation, audio elements, the join/leave/mute/deafen UI, the speaking-indicator sidebar, and its animations
- The 8-participant cap is enforced structurally: a group is capped at `Group.MAX_MEMBERS` (8), and only members can join voice, so a voice room can never exceed the group size. No separate voice-participant counter exists server-side; the mesh's own per-peer connection cap is a story 28 client concern

Tests:
- [x] Signaling relay forwards a member's offer, answer, and candidate to the voice topic, and rejects a non-member
- [x] TURN credentials endpoint is member-gated and returns STUN-only ICE servers when the Cloudflare key is absent

The remaining frontend requirements and tests are tracked under story 28 in TASKS.md.

## Story 37: Privacy policy, terms of service, and GDPR compliance

Checked against real code: `DELETE /me` (`UserController` → `UserService.deleteUser()`) already does a real hard delete of the `User` row, not a deactivation. It's not just unaudited for `Song.addedBy` references and shared playlists, both are confirmed live bugs, see this file's Bug fixes section. No analytics exist yet (story 34), so there's nothing to disclose there until it ships.

Scope decided: exactly two dedicated legal/static pages, Privacy Policy and Terms of Service. No separate cookie-consent page is needed yet, it's already gated below on story 34 shipping, and no other legal or static page (About, Contact) is planned.

- [x] Draft a privacy policy covering what's actually collected today: auth data (username, email, OAuth provider ID), playlist/song data. Lives at `docs/legal/privacy-policy.md`, see `DECISIONS.md`
- [x] Draft terms of service. Lives at `docs/legal/terms-of-service.md`, see `DECISIONS.md`
- [x] Add a GDPR data-export endpoint: a logged-in user can download their own account, playlist, and song data; `ExportController`/`ExportService` exist today but export playlist/song content, not a full personal-data dump, don't assume they already cover this. Built as `GET /api/users/me/export` and `PersonalDataExportService`, kept separate from `ExportController`/`ExportService`
- [x] Fix the `DELETE /me` bug in this file's Bug fixes section (FK violation on `Song.addedBy`, orphaned playlists on last-member deletion), then confirm no other edge case leaves orphaned references or unexpectedly deletes other members' shared playlists. Fixed; also found and fixed a related real bug surfaced while testing the shared-playlist ownership-transfer path against real Postgres, see `DECISIONS.md`

Tests:
- [x] Integration test: GDPR export endpoint returns the user's complete account, playlist, and song data
- [x] Integration test: `DELETE /me` with existing `Song.addedBy` references and shared-playlist memberships behaves per the decided handling, no orphaned references, no other member's playlist unexpectedly deleted

The deferred analytics consent notice is tracked under story 34 in TASKS.md.

## Documentation cleanup: approved archive candidates

- [x] Move completed records and sub-batches to ARCHIVE.md while retaining unfinished requirements and tests under their owning stories
- [x] Archive dropped story 26 and the misplaced web mockup correction
- [x] Trim completed roadmap history and resolved project-state questions while preserving references
- [x] Reconcile the implementation-backed release-playtest items without closing live acceptance gates
- [x] Validate checkbox preservation, archive eligibility, links, and the scoped documentation diff

## Login error reasons

The login page showed "Invalid email or password." for every failed login, including an unverified account and a locked-out account, so a user could not tell why a correct password failed.

- [x] Show the server's message on a 403 (email not verified) and a 429 (account locked or rate limited), and keep the generic message for wrong credentials and any other failure (`lib/login-error.ts`, `login/page.tsx`)
- [x] Offer to resend the verification email from the login page when the account is unverified, with a confirmation that does not reveal whether the account exists and the server's message when resending is rate limited

Tests:

- [x] Unit tests for the error message selection: wrong credentials, unverified, locked, a refusal with no readable reason, an unexpected server error, and no response
- [x] Login page tests: an unverified account shows the server's reason and wrong credentials keep the generic message
- [x] Login page tests: the resend option appears only for an unverified account, calls the resend request with that email, clears on the next attempt, and reports success and failure

## Playlist metadata and lobby controls

The approved review keeps later library, explore, playlist-detail, and lobby improvements. Updated mockups become the visual reference for those requirements. Account and legal-page work remains deferred to a later batch.

- [x] Update the design authority rule and screen requirements for approved filters, actions, member popup, import menu, and lobby picker states
- [x] Persist playlist creation timestamps and official YouTube song durations, expose them through API contracts, and render unavailable states for legacy records
- [x] Add group-admin transfer with confirmation, permission refresh, and failure feedback
- [x] Update dark/light design sources and the published canvas for library, explore, playlist detail, and lobby states
- [x] Add backend and AI tests for timestamp/duration persistence and API fields, including unavailable metadata
- [x] Add frontend tests for data display, admin-transfer permissions/failures, and affected filter/menu/picker interactions
- [x] Run relevant suites and rendered desktop comparisons in both themes against the updated mockups; only the landing page has mobile design scope
- [x] Record reviewed audit findings and deferred account/legal scope
- [x] Open the pull request and archive the completed tasks

Validation: 124 backend tests, 38 AI tests, 54 frontend tests, TypeScript checking, and desktop browser coverage in dark and light themes. The desktop mockups cover the library filters, import menu, playlist metadata, and lobby picker/admin states. Broader story 28 visual verification remains open.

## Automatic YouTube duration refresh

- [x] Replace hourly duration deletion with a six-hour refresh of due video IDs, index the due lookup, and batch official videos.list requests without the AI pipeline
- [x] Keep successful refresh timestamps, clear unavailable durations, and retry failed lookups without extending stale data retention
- [x] Add AI endpoint/source tests and backend scheduling, batching, persistence, concurrency, and failure tests
- [x] Document refresh behavior and shared YouTube quota costs, archive completed tasks, and update the existing pull request

## Gameplay, voice, and away-state feedback

The gameplay keeps automatic reveal, complete-pass rounds, joint winners, and guessing that closes when placement locks. Account and legal work remains deferred.

- [x] Align game rules, results copy, and design documentation with the implemented round and winner behavior
- [x] Add a clickable turn notification and sound outside the session page, without repeated alerts after reconnect
- [x] Show the active player, round, own tokens, and server deadline countdown in the away widget
- [x] Show earned-token feedback only for actual awards, distinct incorrect feedback, and reduced-motion behavior
- [x] Include a per-submission token award flag in the private guess result and test awards, partial guesses, and spectator guesses
- [x] Keep the voice rail at 76px with its join control at the top and visibility limited to the lobby or an active call
- [x] Show member avatars, speaking rings, synchronized mute and deafen status, and member exit/reflow feedback
- [x] Update affected mockups and their published canvas to match the approved behavior
- [x] Add unit tests for notifications, deadlines, token awards, and voice status synchronization
- [x] Verify desktop behavior in both themes, reconnect handling, and voice status across two clients
- [x] Run the relevant frontend checks and archive completed tasks before opening the pull request

Validation: 74 backend gameplay and broadcast tests pass, along with 314 frontend tests, TypeScript, and changed-file lint. Four desktop browser cases cover both themes, reconnect, token feedback, reduced motion, and two real WebRTC peers with fixture HTTP/STOMP responses. All 125 design sources match the published canvas; ten updated states render at desktop size.

## Fix: Verified song catalog reuse and metadata contracts

- [x] Save genuinely new fully verified pipeline results to the shared catalog immediately, including single-song previews, without adding playlist membership
- [x] Carry the matched song ID through AI responses and reuse the existing song for alternate uploads across previews, confirmations, imports, and patient processing
- [x] Serialize repeated and concurrent writes by YouTube ID and preserve the reused song's primary upload, duration, and metadata
- [x] Retain ten-minute preview reuse for results awaiting explicit confirmation; unverified previews do not create catalog songs automatically
- [x] Correct combined-precheck, multi-artist, admin-seeding, fast/patient import, and preview-cache documentation
- [x] Remove dropped Topic-upload and genre requirements from active docs and record the decisions
- [x] Unit tests: verified preview persistence, unverified preview exclusion, duplicate response identity, metadata preservation, and confirmation reuse
- [x] Integration tests: verified lookup without playlist membership, alternate-upload reuse, and simultaneous submissions without duplicate rows
- [x] Run the affected backend and AI suites, validate documentation links, and archive the completed task section before opening the PR

## Story 40: Catalog seeding queue and user-facing bulk import

Completed seeding, import, progress, and priority-coordination work is recorded in [ARCHIVE.md](ARCHIVE.md#story-40-completed-backend-implementation). Duplicate responses now carry the matched song ID and core links alternate uploads to the existing Song. PostgreSQL tests cover repeated and simultaneous reuse. Automatic embedding indexing remains a separate task.

- [x] When the pgvector check returns a high-confidence match for a new YouTube ID, link that ID to the matched Song and stop without another year lookup. AI responses carry the matched song ID; previews, imports, patient processing, and playlist confirmation reuse it

Tests:

- [x] Integration test: a matched alternate upload reuses the existing Song, preserves primary-upload metadata, and creates one alternate link under simultaneous submissions. AI tests verify the duplicate identity and skipped source/LLM processing

## Chore: Current metadata model references

- [x] Remove obsolete model references from metadata documentation and benchmark descriptions
- [x] Use provider-independent model labels in mocked metadata responses
- [x] Check runtime model defaults and local overrides for obsolete model selections
- [x] Run affected metadata unit tests and verify that no obsolete model references remain

## Chore: History and difficulty scope agreement

- [x] Record the approved database boundary, fields, retention, and start flow
- [x] Define implementation and test tasks against the current result, selection, and deletion paths
- [x] Extend the analytics retention default to 365 days and run the retention integration test

## Game history and prepared global difficulty

The agreed core/analytics boundary and fields are in [SYSTEM_REFERENCE.md](SYSTEM_REFERENCE.md#game-history-and-difficulty-data). Core history retains every compact game summary, analytics retains research observations, and prepared core scores serve generation at Start. Personalized ML remains deferred.

- [x] Add core-owned migrations and models for GameSummary, GameParticipantSummary, and SongDifficulty, plus analytics SongPlayObservation and SongDifficultyAggregate
- [x] Save a participant-only summary before session purge, preserve ties and departure status, distinguish interruptions from competitive completion, and deduplicate repeated completion
- [x] Add paginated history/detail and user-visible statistics endpoints reading core only; keep access after group expiry and deny later group joiners
- [x] Extend account deletion and personal export for history and research data; anonymize shared results, remove research identity, and delete summaries with no remaining account-linked participants
- [x] Deliver scored-turn observations reliably to analytics without making game completion depend on analytics availability; deduplicate retries and exclude skipped placements from attempt counts
- [x] Retain raw observations for 365 days and preserve anonymous per-song aggregates across raw-event expiry without counting retries twice
- [x] Calculate global difficulty in the background and publish prepared scores into core; provide popularity-based cold starts and preserve the last good scores on analytics failure
- [x] Persist the selected tier on Confirm and generate only at Start, using the current connected player count times the win target times three; select varied eligible songs without loading and scoring the entire catalog
- [x] Unit tests: summary totals, ties, interruptions, difficulty aggregation, cold starts, and sampling boundaries
- [x] Integration tests: core and analytics migrations, summary-before-purge, participant permissions, deletion/export, retry deduplication, one-year retention, and analytics outages
- [x] Performance tests: indexed selection on a representative large catalog, insufficient pools, and overlapping starts; record measured latency before setting a supported target

The indexed selection check used 100,000 generated catalog songs, twenty selections, and a 96-song pool. The latest local mean was 13 ms; other local runs measured 12 to 33 ms. This measures indexed selection with a repository fixture, not full HTTP request latency or a production service target. Real PostgreSQL integration tests also cover Confirm without session creation, the full generated pool at Start, and overlapping starts producing one session.


## Game history and difficulty frontend

- [x] Define history list/detail and statistics mockups against the approved core summary fields before building the pages
- [x] Build participant-only paginated history, detail, and statistics views using the core endpoints
- [x] Save Easy/Medium/Hard selection on Confirm; generate and start only when Start session is clicked, without revealing the song pool
- [x] Frontend unit tests: selection persistence, no generation on Confirm, generation on Start, history permissions, deleted-player entries, loading/error/empty states
- [x] Desktop browser tests: difficulty and Custom starts, insufficient catalog, history after group expiry, and both themes

Desktop browser coverage uses API fixtures in both themes. Core PostgreSQL integration tests enforce participant access and group-independent retention. The history pages, account statistics, Custom selection, insufficient-catalog feedback, and tier selection at Start are implemented. Session completion refreshes history and statistics queries.

## Docs: Implemented API and product contracts

- [x] Correct song-edit status and shared-playlist permissions, group removal and invite rules, and group-scoped chat/voice wording
- [x] Add implemented API routes, export modes and paper sizes, and correct local email setup
- [x] Validate changed claims against code, check documentation links, and archive completed tasks

## Chore: Flutter DJ-model compliance completed records, October reconciliation

These tasks record completed work. Later approved requirements supersede older layouts; remaining requirements and acceptance checks stay in TASKS.md.

- [x] Check the current Flutter code for any embedded or hidden YouTube playback (an in-app WebView or player widget); not yet confirmed against the real Flutter codebase (done: `mobile/lib/main.dart` embeds `youtube_player_iframe`, so the item below applies)

## Story 38: Observability completed records, October reconciliation

These tasks record completed work. Later approved requirements supersede older layouts; remaining requirements and acceptance checks stay in TASKS.md.

- [x] Add Spring Boot Actuator to the core service for health/metrics endpoints, expose `/actuator/prometheus`
- [x] Add an equivalent health endpoint to the AI microservice (FastAPI has none today), expose metrics via `prometheus-fastapi-instrumentator`
- [x] Set up a Grafana Cloud free-tier account, point both services' Prometheus metrics at it .  a Grafana Alloy container (`observability/alloy/config.alloy`, wired into `backend/docker-compose.yml`) scrapes both services' local endpoints (`/actuator/prometheus`, `/metrics`) via `host.docker.internal` and remote-writes to Grafana Cloud's hosted Prometheus, since neither service runs as its own container for Alloy to scrape directly
- [x] Add OpenTelemetry auto-instrumentation to both services for distributed tracing, viewable in Grafana Cloud's Tempo .  a real trace, sent with `OTEL_SDK_DISABLED=false` and a real Grafana Cloud OTLP endpoint, was confirmed to land in Tempo. The AI microservice's exporter had a real bug fixed here: passing `endpoint` directly to `OTLPSpanExporter` skips the SDK's own per-signal path resolution, so every export 404'd silently until the `/v1/traces` suffix was added explicitly; confirmed via a direct HTTP check against Grafana Cloud's gateway before and after the fix
- [x] Ship both services' structured logs to Grafana Cloud's Loki .  logs ship through the same unified OTLP gateway as traces instead of a separate Loki-specific push path: the backend gets a second Logback appender (`OpenTelemetryAppender`), the AI microservice gets an OTLP `LoggingHandler` attached to the `app` logger specifically, not the root logger, since attaching to root captures the exporter's own HTTP transport logs and re-exports them, an unbounded feedback loop confirmed by reproducing it before fixing it. A real log record was confirmed to land in Grafana Cloud (`204` from the OTLP gateway) after the fix
- [x] Add error tracking (Sentry, free tier) to both services .  SDK wiring is in place in both services (`sentry-spring-boot-4`, `sentry-sdk`); real Sentry projects now exist for both services and real DSNs are configured
- [x] Add a request-id/correlation-id filter so one user action can be traced across both services' logs, and correlates with the OpenTelemetry trace for the same request
- [x] Build a basic Grafana dashboard: request rate, error rate, latency percentiles for both services .  written as dashboard-as-code at `observability/grafana/hittiguess-overview-dashboard.json`, not provisioned into a live Grafana instance since no account exists yet
- [x] Surface the AI microservice's per-source fetch failures and OpenAI call failures as visible alerts, rather than only the generic swallowed `status="ERROR"` response .  each metadata source and the OpenAI synthesis call now logs a structured error and calls the Sentry SDK's capture path distinctly, instead of disappearing into the pipeline's generic error response
- [x] Add a periodic check against Grafana Cloud's and Sentry's free-tier usage limits, so approaching them is noticed before either starts silently dropping data or asking for payment (a daily scheduled check reads Sentry accepted errors and Grafana active series against configurable quotas and warns at 80%; each half stays silent until its credentials exist; log and trace gigabyte billing has no stable code endpoint and stays a console billing alert)
- [x] Integration test: Actuator health endpoint reports correctly both when healthy and when a dependency (the database) is down
- [x] Integration test: a request-id set on an incoming request propagates through a core-service-to-AI-service call, appears in both services' logs, and correlates with a single OpenTelemetry trace .  the backend side (filter, MDC, span attribute, RestClient interceptor) is proven against the real production code path; the AI microservice side (reusing an incoming id, echoing it, logging it) is proven independently in its own suite. This sandbox's JDK cannot open real loopback sockets between processes (the same limitation `BackendApplicationTests` is excluded for), so a literal cross-process HTTP call between the two real running services could not be executed here; `MockRestServiceServer` stands in for the AI service's HTTP boundary while exercising every other real component.

## Story 28: UI redesign completed records, October reconciliation

These tasks record completed work. Later approved requirements supersede older layouts; remaining requirements and acceptance checks stay in TASKS.md.

- [x] Design phase: establish the fresh visual direction (color, type, spacing, component style) and apply it across every existing page: landing, login, register, forgot-password, dashboard/playlist list, playlist detail, song detail, add song, join-by-invite. See `docs/design/hittiguess-design.html`
- [x] Design phase: extend the same visual system to the gameplay screens `GAME_DESIGN.md` specs but that don't exist as code yet: group lobby (member list, admin crown, join code/link, settings), game session/timeline (drag-and-drop cards, guess box, token count, betting window), DJ view (open-in-YouTube link-out), voice sidebar, text chat overlay, turn notification banner, the minimized "playing while away" widget state, and the results/leaderboard screen. See `docs/design/hittiguess-design.html`
- [x] Review pass against every mockup with the project owner before implementation starts, checking each gameplay screen against `GAME_DESIGN.md`'s spec for anything the design missed
- [x] Implementation: rebuild the existing pages' actual layouts to match their mockups across Batches A through D, not just their color/font tokens. The remaining route smoke and rendered comparison checks are listed below. See `docs/FRONTEND_IMPLEMENTATION_GUIDE.md` for the required per-page workflow and verification step
- [x] Implementation: build the new gameplay screens as real Next.js components/routes and wire them to stories 9/10/11/12/13/39's actual backends. Representative-state and rendered verification remain open
- [x] Component/token boundary: no longer retheme-only where a mockup's layout differs from the existing page's layout; `docs/FRONTEND_IMPLEMENTATION_GUIDE.md` supersedes the retheme-only rule for those pages. shadcn primitives (`components/shadcn/*`) are still used wherever they're the natural fit for a control (button, input, dialog, table), never replaced with hand-built markup for a form control or anything interactive; but a page's overall layout is rebuilt to match its mockup rather than kept as-is (decided in `DECISIONS.md`: Batch F keeps the primitives, layout is rebuilt per mockup)
- [x] Build the group lobby route and shell from the `GroupLobby*` mockups, including member presence, admin indicators, join link, group settings, and the empty, two-player, and eight-player layouts
- [x] Wire the group lobby to the generated group-management hooks and persistent group WebSocket events, with loading, forbidden, missing, and connection-error states
- [x] Bridge the browser's HTTP-only access-token cookie into the STOMP authentication flow, so the gameplay client can connect without exposing the token to JavaScript
- [x] Build the game-session route and shared round shell from the `GameSession*` mockups, including player, DJ, and spectator layouts, current-song card, timeline, token count, and persistent session connection
- [x] Implement timeline card placement and guess submission against the game-session API, including dragging, dropped, locked, and animated reveal states
- [x] Implement betting-window preparation and active states, including token-holder variants and round progression from session broadcasts
- [x] Build the DJ link-out action and audio-sharing warning, always opening the real YouTube page or app rather than embedding playback
- [x] Add the group text-chat overlay, turn notification, away widget, and voice sidebar to the gameplay shell, wired to the group-chat, WebSocket signaling, and TURN-credentials APIs
- [x] Build the results and leaderboard route from the `Results*` mockups for two-player and eight-player sessions, including the session export action
- [x] Add unit coverage for each new interactive component and Playwright coverage for lobby join, session start, placement, betting, link-out warning, chat, and results export
- [x] Frontend test: each redesigned existing page renders without regression (a smoke test per route) (every one of the 24 routes has colocated tests, verified by audit)
- [x] Frontend test: the new gameplay screens render correctly against representative mock state (empty, mid-game, varying player counts) (session tests cover active-player, DJ, spectator, and pre-round states plus guess submission)
- [x] Frontend test: the drag-and-drop timeline placement and the guess box's animated feedback behave per `GAME_DESIGN.md`'s Interaction and animation section (keyboard placement, placement feedback, feedback clearing, and guess submission are covered)
- [x] Accessibility check: color contrast and keyboard navigation for the new visual direction, specifically the semi-transparent chat overlay and the voice sidebar (chat focus and Escape handling plus sidebar labeled controls and toggle states are covered, contrast audited under Batch F)
- [x] Rebuild the shared app shell states from `AppShellDark`: active session, profile panel with statistics, and voice participant rail
- [x] Match the landing desktop and mobile structure, CTA copy, card fan, feature sections, final CTA, and footer
- [x] Match login and register control placement, card sizing, spacing, and Google button treatment
- [x] Add a deterministic capture state for the transient OAuth2 redirect screen
- [x] Match Your Playlists grid placement and remove the extra top-level join action
- [x] Match Playlist Detail's permanent member panel, header proportions, toolbar, banner, and song rows
- [x] Match Edit Playlist's description, cover edit affordance, explicit save and cancel actions, invite copy action, delete panel, and member metadata
- [x] Match Join by Invite's playlist summary, cover, member avatars, and join identity controls
- [x] Match verified, needs-review, and editable song detail card dimensions, actions, cover treatment, and footer structure
- [x] Match Add Song result density and selected-song panel, with deterministic editable and locked review states
- [x] Match Explore Public Playlists card mosaics and populated grid
- [x] Match the YouTube import link step and implement the processing list, progress bar, temporary sidebar progress icon, and progress toast states
- [x] Preserve the matching choose-source and existing-playlist import layouts while adding designed loading, empty, and error states (both steps render loading, retryable error, and empty states, covered by import page tests)
- [x] Expose and render the catalog backlog's per-item queue required by `AdminCatalogBacklogDark`
- [x] Match the report queue's artist metadata, convergence count, tier badges, and designed loading, empty, and error states
- [x] Frontend tests cover every new or changed interactive state in this remediation (colocated tests per route carry the states; the full suite passes)
- [x] Route smoke tests cover every Batch A through D route (every one of the 24 routes has colocated tests, verified by audit)

## Story 47: Product ground-truth pass completed records, October reconciliation

These tasks record completed work. Later approved requirements supersede older layouts; remaining requirements and acceptance checks stay in TASKS.md.

- [x] Add an All filter beside Owned, Joined, and Saved
- [x] Give each tab its own end tile: Owned keeps New playlist, Joined gets Join playlist, Saved gets Explore public playlists
- [x] Add a Join playlist button beside Create playlist
- [x] Add All, Saved, and Not saved filters
- [x] Make each playlist card open its playlist detail; the Save/Saved action stays on the card
- [x] Enforce the six predetermined title colors everywhere a color is set, no other values
- [x] Build the four-tile mosaic cover: squared YouTube thumbnails with no black bars, placeholders filling empty tiles, thumbnails filling in progressively as songs are added
- [x] Show member circles only, opening a centered full member list popup on click
- [x] Show the ghost empty state with no songs, no in-list search box, and no redundant call to action
- [x] Scope the song search to songs inside the playlist
- [x] Start session opens gameplay with that playlist already selected
- [x] Confirm before leaving a playlist
- [x] Add the export options UI (content choice, paper size, download or print; duplex not built)
- [x] Offer invite by code and invite by link, each copying a ready message; invite URLs respect localhost versus production
- [x] Implement cover change, title, title color, description, public toggle, and invite-link copy
- [x] Confirm delete works behind its warning, and the members tab grants, kick, and ban all work
- [x] Decide the pixel-art cover rule (upload pixelized for direct database storage, same rule for profile pictures); pixelize and store won
- [x] Audit every clickable control for the pointer hand cursor
- [x] Link songs from an existing playlist instantly
- [x] Run YouTube imports in the background with a sidebar progress indicator, hover progress, greyed pending songs in the detail view, and a return path to the live progress screen
- [x] Show catalog recommendations by default with fetch-more, and keep the add-tray contents across navigation until committed
- [x] Show continuous staged progress on single-song fetch: submitted title and channel plus the sources being consulted
- [x] Animate lobby members floating per the design; keep Start game, Chat, and Settings
- [x] Keep the voice sidebar at 76px with no collapse control, visible on the lobby or during an active call
- [x] Order voice participants top to bottom, with the join control at the top when outside the call
- [x] Add the voice settings popup: speaker and microphone selection plus a test control (shipped without a prior design)
- [x] Narrow lobby settings to DJ mode (with a player picker for a fixed DJ) and cards to win; move playlist choice to a multi-select popup that merges duplicates into a temporary playlist
- [x] Close lobby popups on outside click
- [x] Block starting alone with an explanatory message (two players minimum)
- [x] Confirm before leaving the lobby; drop the stray Live label
- [x] Fix away-status reliability
- [x] Show the first-time countdown only, enforce DJ, turn, guessing, token, betting, skip, and leaderboard rules per `GAME_DESIGN.md`
- [x] Animate the unrevealed card as an audio-reactive visualizer
- [x] Offer results download options (PDF print, copy as text, CSV download; shipped without a prior design)
- [x] Verify admin pages update live with processing state
- [x] Confirm each cluster above against the real code before building it (the gate to Ready)
- [x] Playwright multi-user coverage for join, lobby, full rounds, results, and the import background flow

## Story 7: Beta hosting on Azure Container Apps completed records, October reconciliation

These tasks record completed work. Later approved requirements supersede older layouts; remaining requirements and acceptance checks stay in TASKS.md.

- [x] Create the Azure subscription, the `hittiguess-rg` resource group in Germany West Central with tags, and the Consumption-only `hittiguess-env` Container Apps environment with no VNet, private endpoint, dedicated workload profile, Azure Database, or Container Registry
- [x] Create the `hittiguess-monthly` subscription budget of $20 with email alerts at $5, $10, $12, and $20 actual spend and at $20 forecast spend
- [x] Build the Spring core production image: multi-stage Dockerfile with a cached dependency layer, a non-root user, and container-aware heap sizing; `application-prod.properties` enables graceful shutdown and health probes, and `/actuator/health/**` is public for platform probes
- [x] Create the FastAPI AI service container definition (`ai/Dockerfile`)
- [x] Serve the core API from `api.hittiguess.com` with a managed certificate and set the auth cookies' `Domain` to `hittiguess.com`, so the frontend's `proxy.ts` can read the `session_hint` cookie the backend sets
- [x] Configure the Spring core Container App with external HTTPS and WebSocket ingress, `minReplicas: 0`, `maxReplicas: 1`, and single active revision routing; WebSocket traffic is not yet exercised against it
- [x] Configure the FastAPI Container App with internal-only ingress, `minReplicas: 0`, `maxReplicas: 1`, and the core app's internal service-discovery URL
- [x] Build commit-SHA-tagged backend images in GitHub Actions, publish them to GitHub Container Registry, and deploy them through Azure OpenID Connect federation without a long-lived Azure credential
- [x] Configure Container Apps secrets for the database connections, authentication, OAuth, email, YouTube, OpenAI, DeepInfra, and Discogs values; none entered a repository file, image layer, or workflow log
- [x] Configure production Spring settings: `APP_ENV=prod`, frontend URL and allowed origins, secure cookies, the cookie domain, and the internal AI-service URL
- [x] Configure `NEXT_PUBLIC_API_URL` in Vercel with `https://api.hittiguess.com`; the Content-Security-Policy on the deployed frontend allows `https` and `wss` for that origin
- [x] Core image smoke test: `scripts/smoke-test-core-image.sh` builds the image, starts it with production settings against throwaway Postgres containers, and checks the Flyway migrations, the vector extension, the non-root user, and the three health probes

## Story 8: Production Neon database provisioning completed records, October reconciliation

These tasks record completed work. Later approved requirements supersede older layouts; remaining requirements and acceptance checks stay in TASKS.md.

- [x] Create the `hittiguess-core` Neon project in an EU region with the `vector` extension enabled
- [x] Create the `hittiguess-analytics` Neon project in the same region
- [x] Set production database credentials and TLS connection URLs as Container Apps secrets for the Spring core and AI service, with the AI service limited to the transactional database

## Closed-beta frontend showcase completed records, October reconciliation

These tasks record completed work. Later approved requirements supersede older layouts; remaining requirements and acceptance checks stay in TASKS.md.

- [x] Add the flag, the access-code check, and the signed `beta_access` cookie (`lib/beta-access.ts`, `app/api/beta-access/route.ts`)
- [x] Redirect every route except `/`, `/closed-beta`, and the access-code endpoint to `/closed-beta` for visitors without the cookie (`proxy.ts`)
- [x] Skip the landing page's current-user request for visitors without access
- [x] Add the closed-beta screen with the legacy app link, a back-to-home link, and the access-code field
- [x] Unit tests for the proxy redirect rules, cookie validation, and flag-off behavior (`proxy.closed-beta.test.ts`)

## AI service production image completed records, October reconciliation

These tasks record completed work. Later approved requirements supersede older layouts; remaining requirements and acceptance checks stay in TASKS.md.

- [x] Add `ai/Dockerfile`: a build stage that installs the locked dependencies with uv, and a slim runtime stage that runs as a non-root user and serves on port 8000, plus `ai/.dockerignore`
- [x] Enable TLS in `app/dedup/database.py` when `DATABASE_URL` carries `sslmode=require`, `verify-ca`, or `verify-full`
- [x] Unit tests for the connection parameters: no TLS for a plain URL or `disable`, `allow`, and `prefer`; TLS for `require`, `verify-ca`, and `verify-full`
- [x] AI image smoke test: `scripts/smoke-test-ai-image.sh` builds the image, starts it against a throwaway pgvector Postgres, and checks `/health`, the internal-key protection on `/metrics`, the non-root user, and the database connection

## Auth cookie domain for production completed records, October reconciliation

These tasks record completed work. Later approved requirements supersede older layouts; remaining requirements and acceptance checks stay in TASKS.md.

- [x] Add `app.cookie-domain` (from `COOKIE_DOMAIN`) and apply it to every cookie `CookieUtil` creates, including deletions so a browser removes the same cookie
- [x] Create the core API's custom domain `api.hittiguess.com` on the Azure Container App and set `COOKIE_DOMAIN=hittiguess.com` in its production configuration
- [x] Add the API subdomain to the frontend's `NEXT_PUBLIC_API_URL` in Vercel and to the Content-Security-Policy through that variable
- [x] Give the `XSRF-TOKEN` CSRF cookie the shared parent domain when `COOKIE_DOMAIN` is set; the frontend reads it from `document.cookie` to send the `X-XSRF-TOKEN` header, and a host-only cookie on the API subdomain is hidden from it, so every state-changing request such as logout failed with 403
- [x] Unit tests for `CookieUtil`: host-only without a domain, the configured domain on all three auth cookies, deletion using the same domain, and the other cookie attributes unchanged
- [x] Unit tests for the CSRF cookie: host-only without a domain, the shared parent domain and a script-readable cookie with one

## Backend deploy workflow completed records, October reconciliation

These tasks record completed work. Later approved requirements supersede older layouts; remaining requirements and acceptance checks stay in TASKS.md.

- [x] Add the workflow with the smoke-test, publish, and deploy jobs; the deploy job uses OpenID Connect through `azure/login` and the `production` environment, with no stored Azure credential
- [x] Create the `hittiguess-github-deploy` Azure app registration with a federated credential for the `production` environment and the Contributor role on `hittiguess-rg`, and set the `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, and `AZURE_SUBSCRIPTION_ID` repository variables; the credential subject uses GitHub's immutable form with the owner and repository IDs (`repo:dariusturcu22@39344694/hittiguess@1156579634:environment:production`), which the repository's OIDC settings require
- [x] Make the two published GHCR packages public so Container Apps can pull them without a registry credential
- [x] Create the `hittiguess-core` and `hittiguess-ai` Container Apps, which the deploy job updates but does not create
- [x] The workflow passes `actionlint`
- [x] First end-to-end run: smoke tests pass, both images appear in GHCR, and the deploy job moves each Container App to the new SHA

## Container Apps creation completed records, October reconciliation

These tasks record completed work. Later approved requirements supersede older layouts; remaining requirements and acceptance checks stay in TASKS.md.

- [x] Add the creation script with Neon connection-string parsing that rejects pooled hosts, and secret-safe character validation
- [x] Create the Google OAuth client for the hittiguess account, a new YouTube Data API key, and a Resend API key, stored as Container Apps secrets
- [x] Run the script, then confirm `/actuator/health/readiness` on the core app answers 200
- [x] Add `api.hittiguess.com` to the core app with a managed certificate and set `NEXT_PUBLIC_API_URL` in Vercel
- [x] Set the `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, and `AZURE_SUBSCRIPTION_ID` repository variables once both apps exist
- [x] The script parses, and its connection-string and secret helpers are checked against valid, pooled, malformed, and unsafe inputs

## Catalog seeding concurrency completed records, October reconciliation

These tasks record completed work. Later approved requirements supersede older layouts; remaining requirements and acceptance checks stay in TASKS.md.

- [x] Serialize saves of one YouTube ID and enqueue calls with a Postgres advisory lock held to the end of the transaction (`SongRepository.acquireTransactionLock`, used by `SongResolutionService` and `CatalogSeedingService`), which also holds across replicas
- [x] Integration test: a song is visible in the database while the next item of the same backlog is still being resolved
- [x] Integration test: six simultaneous resolutions of one video leave one song row
- [x] Integration test: six overlapping enqueues of the same videos queue each video once

## Core startup time completed records, October reconciliation

These tasks record completed work. Later approved requirements supersede older layouts; remaining requirements and acceptance checks stay in TASKS.md.

- [x] Limit the core image's JIT to the fast compiler through `JAVA_TOOL_OPTIONS` in `backend/Dockerfile`

## Secrets in AI service logs completed records, October reconciliation

These tasks record completed work. Later approved requirements supersede older layouts; remaining requirements and acceptance checks stay in TASKS.md.

- [x] Redact the values of credential-bearing query parameters (`key`, `api_key`, `apikey`, `token`, `access_token`, `client_secret`, `consumer_secret`, `password`) in every log message and exception text before it reaches stdout, and in records shipped over OTLP (`app/observability/logging_config.py`)
- [x] Unit tests for the redaction: one parameter, every known parameter name, lookalike parameters left alone, the JSON formatter's message and exception text, and the filter on a record with format arguments

## Production validation completed tests, October reconciliation

- [x] AI service image smoke test: the Dockerfile and scripts/smoke-test-ai-image.sh exist; the first successful deployment record includes both image smoke tests
- [x] Fresh-database integration tests: BackendApplicationTests and HistoryResearchIntegrationTest provision both complete migration histories independently, including pgvector

## Story 35: Public ground-truth data API

The verified-triples endpoint and its tests are implemented. The direct YouTube-terms read and recorded conclusion already exist in ARCHIVE.md's resolved project-state questions. This closes the duplicate read task; it does not constitute a new legal review.

- [x] Add a public read-only endpoint exposing verified `(artist, title, release_year)` triples only, no YouTube-sourced fields (built as `GET /api/ground-truth/songs`, joint MAIN-artist display string plus title plus locked year)
- [x] Filter to verified songs only, depends on story 23's `verificationStatus` field existing (the query filters on `VERIFIED`; covered by service and data integration tests)
- [x] Add pagination and rate limiting for public consumption (coordinate with story 27) (Spring page parameters with an explicit envelope, plus the general 60-per-minute anonymous bucket, covered by page-boundary and rate-limit tests)
- [x] Final confirmation read of YouTube terms, recorded in ARCHIVE.md's resolved project-state questions

Tests:
- [x] Integration test: the endpoint returns only verified songs, unverified songs never appear
- [x] Integration test: no YouTube-sourced field (`youtubeId` or anything derived from it) appears in the response shape
- [x] Unit tests for pagination and the rate limit, including boundary values

## Story 50: Auth hardening

The backend authentication slice is built: `User` carries email-verification and two-factor fields, `AuthController` exposes verification, password-reset, and two-factor endpoints, and `EmailService` sends through Resend. The forgot-password request and confirmation pages are wired to their generated hooks. The two-factor setup and second-login-step screens remain open. Gates Beta, not Local.

Email provider: Resend, chosen for its free tier (3,000 emails/month) and simple REST API, matching this project's existing pattern of picking the smallest free-tier service that does the job (Grafana Cloud, Sentry). A production Resend key is recorded as configured; sender-domain verification remains in the Container Apps tasks.

Two-factor authentication: TOTP (an authenticator app, e.g. Google Authenticator or Authy generating a 6-digit code from a shared secret), not SMS. No third-party SMS provider, no per-message cost, and it's the standard low-cost second factor for a project at this scale.

- [x] Add the Resend Java SDK (or a plain `RestClient` call to its REST API, whichever this project's existing HTTP-client conventions favor once checked against `AiServiceConfig`'s pattern) and an `EmailService` wrapping it; document `RESEND_API_KEY` in `backend/.env.example`
- [x] Add `emailVerified` (boolean, default false) to `User`; a Google OAuth2 signup sets it `true` immediately, since Google has already verified that email, only a local username/password signup starts unverified
- [x] Add an `EmailVerificationToken` entity (user, token, expiresAt), issued on registration and re-sendable; `POST /auth/register` sends a verification email with a link/token instead of (or alongside) completing signup, and a new `POST /auth/verify-email` endpoint marks the account verified when a valid, unexpired token is submitted
- [x] Decide and enforce what an unverified account can and can't do: block login entirely until verified (the simpler rule, avoids gating every downstream endpoint individually) versus allowing login but restricting real actions; document whichever is chosen in `DECISIONS.md`
- [x] Add a resend-verification-email endpoint, rate-limited the same way other auth endpoints are (see story 27, `RateLimitingFilter`'s existing `/auth/*` bucket)
- [x] Add a `PasswordResetToken` entity (user, token, expiresAt, used), `POST /auth/password-reset/request` (accepts an email, always returns success regardless of whether the email exists, to avoid leaking which emails are registered, and emails a reset link/token only if it does), and `POST /auth/password-reset/confirm` (token plus new password, single-use, expires after a short window)
- [x] Wire the frontend forgot-password request and confirmation pages to the generated request/confirm hooks (`frontend/app/(auth)/forgot-password`, `frontend/app/(auth)/reset-password`)
- [x] Add `totpSecret` (nullable, encrypted at rest or at minimum never returned by any DTO once set) and `twoFactorEnabled` (boolean, default false) to `User`
- [x] Add `POST /auth/2fa/setup` (admin/self, authenticated): generates a TOTP secret and a provisioning URI/QR code, not yet enabled until confirmed
- [x] Add `POST /auth/2fa/confirm`: the user submits one valid code generated from the new secret to prove they've actually added it to an authenticator app before `twoFactorEnabled` flips true
- [x] Add backup/recovery codes: a set of one-time-use codes generated alongside 2FA setup, shown once, each usable exactly once in place of a TOTP code if the authenticator app is unavailable
- [x] Add `POST /auth/2fa/disable` (requires the current password or a valid code, not just being logged in, to prevent a hijacked session from silently turning it off)
- [x] Change the login flow for a `twoFactorEnabled` account: `POST /auth/login` with a correct password but 2FA enabled returns a short-lived, narrowly-scoped intermediate token (not a real access/refresh pair) instead of completing login; a new `POST /auth/2fa/verify` endpoint accepts that intermediate token plus a TOTP or backup code and only then issues the real access/refresh cookies
The remaining two-factor frontend requirements and explicit tests are transferred to story 28. The completed backend slice does not complete those screens.

Tests:
- [x] Unit tests for `EmailService` (mocked HTTP call to Resend, not a real send in any test)
- [x] Unit and integration tests for the email-verification flow: an unverified account can't log in (or is restricted, per whichever rule was chosen), a valid token verifies the account, an expired or already-used token is rejected, a resend request is rate-limited
- [x] Unit and integration tests for password reset: a request for a nonexistent email still returns success and sends no real error signal, a valid token resets the password and is then rejected on reuse, an expired token is rejected
- [x] Unit tests for TOTP setup/confirm/disable: an unconfirmed secret doesn't enable 2FA, a wrong code during confirm doesn't enable it either, disable requires the extra proof and a bare authenticated request alone is rejected
- [x] Integration test for the two-step login flow: a 2FA-enabled account's login with just a password doesn't issue real tokens, a correct second-factor code completes it, a wrong or reused backup code is rejected
- [x] Unit test confirming no DTO or API response ever includes `totpSecret` or an unused backup code in plain form after initial generation
- [x] Wire the frontend's existing forgot-password form to the new request/confirm endpoints (already wired: the request page calls `useRequestPasswordReset`, the confirm page calls `useConfirmPasswordReset` with a mismatch guard, both covered by colocated tests)

## Docs: Remaining audit reconciliation

- [x] Recheck unresolved audit findings against merged code and reviewed source-of-truth decisions
- [x] Archive completed clusters while retaining missing features and uncompleted acceptance checks
- [x] Validate remaining claims, documentation links, and task references

## Fix: Verified catalog embedding indexing

Verified catalog inserts, upgrades, and artist/title edits schedule durable embedding indexing. Core owns the queue migration and scheduler; the authenticated AI worker claims and completes versioned leases.

- [x] Define and wire embedding population after verified catalog persistence, including upgrades of existing songs and retry behavior
  - Core migrations own a durable indexing queue for verified inserts, upgrades, and artist/title edits. An internal AI endpoint drains leased work; the core scheduler only calls it when work is due. Failed leases retry with backoff, and version checks discard results for changed metadata.
  - Migration and database integration tests cover backfill, invalidation, concurrent claims, lease recovery, and stale-result rejection. Scheduler and internal-auth tests cover production invocation.
- [x] Backfill verified songs with missing embeddings without changing their metadata or playlist membership
- [x] Unit tests: normalized artist/title indexing, verified-only writes, and retry behavior
- [x] Integration test: a newly verified song becomes searchable and a later alternate upload reuses it without another full pipeline run

## Documentation audit: October 2026

### Current resolution: 2026-10-10

The reviewed source-of-truth decisions are resolved in the merged library/lobby, gameplay/voice, metadata/import, history/difficulty, and API-contract changes. The tables below preserve the original October 5 evidence and stable finding IDs; they do not describe the current backlog. [TASKS.md](TASKS.md) owns active work, and [ROADMAP.md](ROADMAP.md) orders it.

| Findings | Current result |
| --- | --- |
| A01 through A10 | Approved completed clusters are archived. Unfinished feature, visual, infrastructure, and real-device acceptance work remains active. |
| C01 through C11 | Later approved product requirements define the current mockups and behavior: library filters, member popups, Add-song imports, separate lobby selection, 76px voice rail, automatic reveal, full-pass rounds, tied winners, placement-only guessing, and shared-song edit permissions. |
| C12 through C15 | Combined precheck, source agreement, ordinary admin verification, verified-result catalog persistence, and alternate-upload entity reuse are implemented and documented. |
| C16 | Core participant history and prepared global scores coexist with analytics research, 365-day raw retention, anonymous aggregates, and retry-safe delivery. Confirm saves the tier; Start generates the pool. Personalized ML stays deferred. |
| C17 and C18 | Email tokens are not logged. Chat/voice are group-scoped; timelines belong to players. Current references state these rules. |
| C19 and M08 | Genre enrichment and automatic Topic-upload upgrade suggestions are dropped. Compatibility columns do not imply an active enrichment feature. Raw-evidence storage remains unimplemented and requires scope before use. |
| M01 through M05 | Away-turn sound/banner, own-token/deadline widget, token-award and incorrect feedback, participant voice presentation, and admin transfer are implemented with focused tests and desktop browser coverage. Live media acceptance remains separate. |
| M06 and M07 | Core-backed history and statistics replace placeholder counts. Profile/settings account controls, legal routes, and disclosure updates remain deferred. |
| M09 through M11 | Flutter link-out, safety-confidence tuning, and the gather-boundary timeout remain explicit follow-ups; current deferrals are unchanged. |
| D01 through D08, D10, D12 | Current API/product references include recovery, deadlines, exhaustion, retained summaries, skip voting, fields/events, routes, export modes, enforcement, source boundaries, invite codes, and preview reuse. |
| D09 and D11 | Technical provider and history/research boundaries are documented. Legal-provider disclosures, the complete stored-data inventory, and remaining account/export UI scope stay deferred. |
| S01 through S21 | Active docs no longer describe existing services/screens as absent. Completed task clusters move to ARCHIVE.md; mockup and live acceptance checks remain open. The recorded terms read closes its duplicate task. |
| N01 | Automatic verified embedding indexing is implemented in [PR #274](https://github.com/dariusturcu22/hittiguess/pull/274) and merged into dev. |

The design source directory contains 129 artboards including theme/state variants and reference boards. Source/canvas equality does not establish visual fidelity; the complete desktop matrix stays open, with mobile checks only for the landing page. Azure Container Apps, Vercel, and both Neon projects have recorded provisioning and deployment work. Cost controls, backups, live observability, media, and production acceptance still require validation.

### Reviewed library and lobby findings: 2026-10-09

C01 through C06 and M05 are resolved by the approved library and lobby requirements. Later approved requirements supersede older mockups. Library and Explore filters, member popups, import inside Add song, separate lobby playlist selection, and fixed-DJ selection remain intended behavior. Dark and light design sources and the published canvas include the added states.

New playlists retain creation timestamps; legacy dates remain unavailable. Official YouTube durations travel through the metadata pipeline and API, become due after 29 days, and refresh automatically every six hours through batched video lookups. The lobby exposes confirmed admin transfer and refreshes permissions after success. Desktop checks cover both themes. Only the landing page has mobile design scope.

Account pages, legal UI, account correction/deletion/export controls, and disclosure updates remain deferred and tracked in TASKS.md. The findings below retain the original audit evidence and stable IDs; current outcomes are listed in the resolution table above.

### Reviewed metadata and import findings: 2026-10-09

C12, C13, C14, C15, D06, D07, and D12 are resolved by the approved metadata contracts and catalog reuse. The combined precheck precedes source agreement; Wikipedia can also corroborate a verified year. Admin origin never grants trust. New fully verified results enter the shared catalog immediately without playlist membership. AI duplicate responses carry the existing song ID, and core links alternate uploads without replacing the primary upload or its metadata. Successful unverified previews remain reusable for ten minutes until explicit submission.

M08's Topic-upload search/upgrade requirement and C19's genre-enrichment requirement are dropped. Their compatibility fields are not evidence of implemented enrichment. Raw-evidence storage, source-match safety tuning, and gather timeouts remain outside this change. Earlier tables retain the original finding evidence.

N01 is implemented and merged in PR #274. Its queue covers new verified songs, upgrades, metadata changes, and missing-embedding backfill; retries and stale-result checks have unit and database tests.

### Reviewed difficulty history: 2026-10-09

C16 is resolved by the approved core-history and analytics-research boundary. Core retains compact participant-visible summaries and prepared global scores; analytics retains raw observations for 365 days and anonymous song aggregates beyond raw expiry. Confirm saves the tier; Start selects the varied song pool. Participant history and statistics pages use core endpoints; account deletion and personal exports include the retained history and research data. Personalized ML remains deferred.

### Reviewed API and product contracts

C11, C17, C18, D01, D02, D03, D04, D05, D08, and D10 are reconciled against the current editing permissions, email behavior, group scope, controller routes, export modes, removal enforcement, and invite-code generation. The original tables retain historical evidence. Deferred legal copy and account pages remain separate work.

### Original scope and evidence

This report compares the current checkout's active documentation, design source files, published design canvas, frontend, Spring core, AI service, and Flutter app. Findings describe the source as it stands on 2026-10-05. They do not choose between conflicting requirements and do not change product behavior, existing status rows, or historical decisions.

Each finding has a stable ID for review. **Conflict** means two sources prescribe different behavior. **Missing implementation** means the documented capability has no corresponding implementation in the inspected paths, or only part of it exists. **Stale claim** means code exists despite a current claim that it does not. Code presence does not establish successful deployment, real audio delivery, or visual fidelity.

Evidence checks:

- `python scripts/archive_completed_tasks.py --check` returned `Nothing to archive.` before completion of this audit's own task section. The checker considers whole `##` sections, not completed `###` subsections, and requires an Implemented status row for a story.
- All 105 `.dc.html` source files match their entries in `hittiguess-design.html`, after normalizing line endings. The source and published canvas agree with each other. The 105 files include theme variants and reference boards, so this count does not contradict the docs' count of 53 screens by itself.
- Runtime services, live infrastructure, external accounts, and browser screenshot comparisons were not exercised. Existing test source was inspected where relevant; application test suites were not rerun for this documentation-only audit.

Links point to repository files. Section names and function names identify the relevant evidence without depending on line numbers that later edits can shift. `DECISIONS.md` is append-only: older superseded entries belong there and are not archive candidates merely because a newer decision differs.

### Archive candidates

Review status: A01 through A10 are approved. The archive cleanup separates completed records from unfinished requirements and tests, and records six implementation-backed release-playtest completions. The findings below remain the original audit snapshot. Current resolutions are listed above.

| ID | Material retained in active files | Why it remains and what can be archived |
| --- | --- | --- |
| A01 | [TASKS.md](TASKS.md), Story 26, all seven boxes checked as dropped | The story has no active status row, so the script's Implemented-row condition prevents it from moving. The dropped-story list in [ARCHIVE.md](ARCHIVE.md) omits 26. This is completed scope-review history, not an active cache task. Archive it as a dropped story without inventing an Implemented status. |
| A02 | TASKS Stories 10, 11, and 12; PROJECT_STATE retains their Implemented rows | Completed backend work is held open by story-28 frontend items and verification. Archive the completed backend records after moving the actual remaining frontend requirements and tests to story 28. Do not check every box just to make the script move them: turn notification and voice presentation have real gaps, detailed below. |
| A03 | TASKS Story 37 and its Implemented status row | Its only unchecked task is the future analytics consent notice. Move that dependency to story 34 and archive the completed backend/legal-drafting record. Dedicated legal-page UI is a separate unresolved gap, M07. |
| A04 | TASKS Stories 24, 30, 40, and 41, despite Implemented backend status | Their completed slices can become historical records once the remaining timeout/verification, personalized-model, alternate-ID-linking, and safety-tuning tasks have explicit active homes. These are not fully completed stories today. A split is needed rather than automatic archiving of the whole sections. |
| A05 | TASKS Story 28's completed Marketing recovery, Marketing interaction polish, theme-switch correction/animation, scrollbar styling/refinement/overlay, hydration/CI correction subsections | All boxes in these individual subsections are checked. The parent Story 28 still has open rendered comparisons, so the section-level script retains every completed sub-batch. Move those completed sub-batches into separate archive sections while retaining the open visual matrix. The earlier scrollbar variants are also superseded implementation history. |
| A06 | TASKS LAN playtest readiness and both active LAN findings sections | Completed fixes remain mixed with a manual playtest, profile/settings direction, a compound Joined/explore item, and an optional exit-motion item. Archive the completed clusters, retain only genuine follow-ups, and link to the already archived second-playtest and fix batches. The “see the Fix: Export paper sizes section below” reference points to a section now in ARCHIVE, not below it in TASKS. |
| A07 | [ROADMAP.md](ROADMAP.md), What's shipped, checked Batch A through F, and shipped stories 22/48/49 in Remaining work | Historical summaries and the completed implementation batch checklist occupy a document described as remaining implementation order. Keep a compact archive link and the actual current verification/deployment sequence. Story 28 verification remains active even if its implementation batches move. |
| A08 | [PROJECT_STATE.md](PROJECT_STATE.md), long Resolved questions list | Many answers are repeated in GAME_DESIGN, ARCHITECTURE, and DECISIONS. They are resolved history rather than backlog questions. Consolidate current rules into their design/reference homes and link historical reasoning through DECISIONS or ARCHIVE. Keep truly open personalized-model and retention questions separate. |
| A09 | TASKS Chore: Flutter DJ-model compliance, first checked item about rebuilding GroupLobbyLight | This is web mockup synchronization inside an unrelated Flutter chore. The completed web correction belongs with design-sync history in ARCHIVE. The embedded Flutter playback fix remains active. |
| A10 | TASKS Release playtest fixes, entirely unchecked | Several implementation tasks and some test coverage already exist, S10 below. After evidence is reconciled, archive the completed slice and keep the real reconnect/live-audio/verification follow-ups. It cannot safely be archived wholesale on source inspection alone. |

No existing sections were moved during this audit. Archive candidates are reported for review rather than silently altering the work history.

### Conflicts requiring a source-of-truth decision

| ID | Sources in conflict | Current implementation and decision needed |
| --- | --- | --- |
| C01 | [FRONTEND_IMPLEMENTATION_GUIDE.md](FRONTEND_IMPLEMENTATION_GUIDE.md), The rule, makes mockups the literal authority. TASKS Story 47 makes the owner's later review override older tasks, mockups, and code. | The app follows several later changes that the mockups do not contain. Confirm the precedence rule and which newer review/playtest requirements should update the guide and mockups. A rendering pass against the older mockups can otherwise demand reversal of intended changes. |
| C02 | [YourPlaylistsDark](design/source/YourPlaylistsDark.dc.html) has Owned and Joined, one New playlist end tile, and Create playlist. TASKS Story 47 requires All/Owned/Joined/Saved, per-tab end tiles, and Join beside Create. | [Library page](<../frontend/app/(app)/playlists/page.tsx>) implements the later filters/actions. This is a structural mockup conflict, not a missing library implementation. |
| C03 | [ExplorePlaylistsDark](design/source/ExplorePlaylistsDark.dc.html) is a grid without All/Saved/Not saved filters. TASKS Story 47 requires those filters and card navigation. | [Explore page](<../frontend/app/(app)/explore/page.tsx>) implements the later controls. Confirm the newer structure before visual comparison. |
| C04 | [PlaylistDetailDark](design/source/PlaylistDetailDark.dc.html) and TASKS Story 28 remediation require a permanent members panel and a standalone Import playlist action. Story 47 requires member circles opening a popup; Release playtest fixes moves import into Add song. | [Playlist detail](<../frontend/app/(app)/playlists/[playlistId]/PlaylistContent.tsx>) follows the popup and add-content path. The two checked task lists describe incompatible final layouts. |
| C05 | PlaylistDetailDark shows a creation date and song duration on every row. | [PlaylistDetailDTO](<../backend/src/main/java/org/dariusturcu/backend/model/playlist/PlaylistDetailDTO.java>) has no creation timestamp; [SongDTO](<../backend/src/main/java/org/dariusturcu/backend/model/song/SongDTO.java>) has no duration. These are unavailable dynamic fields, not just a styling difference. Decide whether to add data support or remove the fields from the spec. |
| C06 | [GroupLobbySettingsDark](design/source/GroupLobbySettingsDark.dc.html) puts Playlist in Settings. Story 47 and later playtest tasks move it to a separate tier/custom picker and keep Settings to DJ mode and cards. | [Lobby page](<../frontend/app/(app)/groups/[groupId]/page.tsx>) follows the later picker, including Confirm and a fixed-DJ player selector. The picker/review/custom states need updated mockups. |
| C07 | GAME_DESIGN Interaction and animation and Story 47 describe a trailing join circle and collapsible voice sidebar. TASKS later LAN findings and the latest LAN HTTPS decision describe a slim 76px rail with join at the top and visibility tied to lobby/call. | [AppVoiceSidebar](<../frontend/components/app-voice-sidebar.tsx>) has no collapse control. It appears only on the lobby or while in voice. Confirm the later rail rule and supersede the older checked collapse task explicitly. Speaking/status presentation is still a separate gap, M02. |
| C08 | [GAME_DESIGN.md](GAME_DESIGN.md) and ARCHITECTURE DJ playback say reveal is automatic after betting. ARCHITECTURE Data flow: playing a game says the DJ triggers it manually. | [GameSessionService](<../backend/src/main/java/org/dariusturcu/backend/service/GameSessionService.java>), `beginBettingEffect` and reveal scheduling, implements automatic reveal. The same architecture document contradicts itself. |
| C09 | GAME_DESIGN Winning defines full-pass rounds, completion at round end, and joint winners. TASKS Story 10 still says active player rotates each round and the first player to reach the target wins. [ResultsDark](design/source/ResultsDark.dc.html) says a player reached 8 first. | `GameSessionService.advanceRound` and competition ranking implement the full-pass/tied-results rule. The September full-pass decision supports that behavior, but the older task text and results copy remain unreconciled. |
| C10 | FRONTEND_CONTENT Game session says guess fields are available for the whole turn. Its DJ view says automatic round flow runs once the song opens. GAME_DESIGN starts timers at placement lock-in. | The [session page](<../frontend/app/(app)/sessions/[sessionId]/page.tsx>) closes guess fields on lock-in and the backend accepts guesses only before placement locks. YouTube opening does not start betting. [GameSessionCardLockedDark](design/source/GameSessionCardLockedDark.dc.html) agrees with closing guessing. Define “whole turn” versus “placement phase” consistently. |
| C11 | FRONTEND_CONTENT says only MANUAL_ENTRY songs are editable. ARCHITECTURE What's built includes UNVERIFIED too. | [Song detail](<../frontend/app/(app)/playlists/[playlistId]/songs/[songId]/page.tsx>) and `PlaylistService.EDITABLE_VERIFICATION_STATUSES` allow UNVERIFIED and MANUAL_ENTRY. The status rule and the separate shared-playlist write-access rule both need to appear in the content spec. |
| C12 | ARCHITECTURE's metadata diagram and GAME_DESIGN Data quality say exact three-source agreement locks the year with no LLM involvement. | [AI service](<../ai/app/metadata/service.py>), `identify_submission`, runs a combined LLM precheck for title/artists/color/classification before structured source gathering. Agreement skips reconciliation and Wikipedia extraction, not every LLM call. Decide whether the intended requirement is no reconciliation call or no LLM call of any kind. |
| C13 | TASKS Story 41 marks a separate injection check before any extraction/classification LLM as completed. ARCHITECTURE and PROJECT_STATE repeat the before-any-LLM claim. | `identify_submission` invokes `_run_precheck` first, then `content_safety.evaluate_precheck` reads the resulting injection flag. The same structured call already extracts and classifies. The duplicate lookup can return even before that call. A separate pre-LLM injection gate does not exist in this path. |
| C14 | ARCHITECTURE and GAME_DESIGN say admin-submitted/seeded songs skip the pipeline and are trusted immediately. TASKS Story 40 and the later import decisions describe patient processing for admin seeds. | [CatalogSeedingService](<../backend/src/main/java/org/dariusturcu/backend/service/CatalogSeedingService.java>) drains admin items through `SongResolutionService.resolveAndPersist`. Outcomes follow the pipeline, with no blanket VERIFIED assignment based on admin origin. Distinguish manual admin entry, if desired, from backlog seeding. |
| C15 | ARCHITECTURE RAG/deduplication promises reuse of the same song. TASKS Story 40 requires alternate-ID linking after a pgvector match. | The AI duplicate response carries metadata but no canonical song ID; `FastTierImportRunner` calls `SongResolutionService.persistDuplicateAnswer`, which searches only the submitted YouTube ID and can create a new Song for a different upload. Metadata reuse exists; canonical entity reuse is missing. This unchecked task is real, although its “story 16 not yet built” explanation is stale. |
| C16 | PROJECT_STATE Story 30 says accumulated real scored rounds feed difficulty and real Guess volume will unlock training. GAME_DESIGN/ARCHITECTURE require session rows to be purged. | [DifficultyTunedSongSelector](<../backend/src/main/java/org/dariusturcu/backend/difficulty/DifficultyTunedSongSelector.java>) reads [RoundRepository](<../backend/src/main/java/org/dariusturcu/backend/repository/RoundRepository.java>) aggregates, while `GameSessionService.purgeSession` deletes those rounds and their session. Completed games cannot build this signal. Decide what compact statistics or analytics history may survive while preserving session purging. This also affects the personalized-model data prerequisite. |
| C17 | [DEV_SETUP.md](DEV_SETUP.md), Local-network playtest, promises verification links in logs without a Resend key. | [EmailService](<../backend/src/main/java/org/dariusturcu/backend/service/EmailService.java>) skips sending silently when no key exists. The September hardening decision explicitly forbids token-bearing links in logs. The documented registration procedure will leave unverified new testers without the promised link. |
| C18 | [VISION.md](VISION.md) items 7 and What makes this different describe chat/voice as session-scoped. Its final Groups section and GAME_DESIGN make them group-scoped. Terms describe a shared timeline while GAME_DESIGN gives each player a personal timeline. | Group controllers and voice/chat clients implement group scope; Player holds its own timeline. These are conflicting product descriptions, not missing services. |
| C19 | ARCHITECTURE and SYSTEM_REFERENCE describe genre and metadataRaw as pipeline-populated, while TASKS Story 40 says nothing writes metadataRaw. | Song has both nullable columns, but current metadata response schemas do not carry genre or raw source records, and SongResolutionService does not assign either field. Artist/title/year/color/confidence/sitelinks persistence exists. Decide whether curated audit evidence and genre enrichment remain wanted requirements or whether the current docs should describe these as unused fields. |

### Requirements missing from implementation

| ID | Documented requirement | Source evidence and extent of the gap |
| --- | --- | --- |
| M01 | Away-turn sound plus clickable banner that returns the player to the game, GAME_DESIGN Playing while away and FRONTEND_CONTENT Turn notification | The turn banner is inside the session page, displays even while viewing the game, and is a non-clickable `div`. [App layout](<../frontend/app/(app)/layout.tsx>) mounts the voice rail and away widget, but no global turn notifier. Source searches found lock-in audio, not a turn sound. This is not fulfilled by the existing in-game banner despite broad “turn notification implemented” claims. |
| M02 | Speaking rings, member mute/deafen overlays, avatars, and leave/reflow animation, GAME_DESIGN voice presentation | AppVoiceSidebar renders initials and names with local bottom controls. `useVoiceMesh` exposes local mute/deafen state, not a per-member speaking/status map. No speaking-ring or exit/reflow state is rendered there. Real voice transport exists; the documented participant presentation is incomplete. |
| M03 | Own token count in the minimized widget, FRONTEND_CONTENT Playing-while-away widget | [ActiveSessionWidget](<../frontend/components/active-session-widget.tsx>) shows the active player's name, round number, and return link. It does not query the current player or render their token count. The [AwayWidgetDark](design/source/AwayWidgetDark.dc.html) mockup instead shows a countdown, which is also absent. Choose the widget's actual fields before adding them. |
| M04 | Correct guess animates a token dropping into the count, distinct incorrect animation, GAME_DESIGN Interaction and TASKS Story 10 | Session feedback is a colored live-region paragraph. [TokenPile](<../frontend/components/gameplay/game-pieces.tsx>) renders the current number of coins without an earned-token transition; there is no result-driven token-drop animation. The task remains unchecked for good reason despite broader docs calling animated guess feedback complete. |
| M05 | Admin can voluntarily promote another group member at any time, GAME_DESIGN Groups and FRONTEND_CONTENT Lobby | `GroupController` has a promote endpoint, but the inspected lobby UI has remove-member actions and a fixed-DJ selector, not an admin-transfer action. No frontend promotion control was found in app/components source. Backend capability alone does not fulfill the documented lobby action. |
| M06 | Real profile/settings actions and statistics in the app shell design | [NavUser](<../frontend/components/nav-user.tsx>) hardcodes Games 0, Win rate 0%, and Streak 0. View profile is a span and Settings has no handler. TASKS correctly blocks new pages on mockup direction, but the checked app-shell-with-statistics task overstates completion. Decide the statistics dependency and describe placeholders honestly. |
| M07 | Exactly two dedicated legal/static pages and account correction/deletion/export from settings, Story 37 and the privacy/terms copy | Privacy/terms Markdown and backend user-management/export endpoints exist. The frontend route inventory has no privacy, terms, profile, or settings page, and NavUser does not provide account-management controls. Legal drafting and backend GDPR work are complete; user-facing pages/actions are not. |
| M08 | Topic-channel upgrade suggestion, GAME_DESIGN Song source quality and ARCHITECTURE adding-a-song flow | [YouTube source module](<../ai/app/metadata/sources/youtube.py>) fetches known videos/playlists but has no Topic search/upgrade implementation. No background upgrade worker or corresponding suggestion action was found in the inspected services/pages. GAME_DESIGN already labels enforcement an open design problem; ARCHITECTURE's flow reads as implemented behavior. |
| M09 | Flutter uses real YouTube app/site playback, non-negotiable rule and active Flutter chore | [mobile/lib/main.dart](<../mobile/lib/main.dart>) imports `youtube_player_iframe` and embeds its player. This known gap is still present. Mobile being deprioritized does not make the compliance task completed. |
| M10 | Safety source-match secondary signal and still-uncertain manual review, TASKS Story 41 | [content_safety.py](<../ai/app/metadata/content_safety.py>) decides from the combined precheck booleans. It does not combine source matches/confidence into an uncertain classification tier. These unchecked tuning tasks remain valid; later release-year MANUAL_ENTRY fallback is a different capability. |
| M11 | Gather-boundary timeout, TASKS Story 24 | `_gather_structured_sources` calls `future.result()` with no gather timeout. Request-level timeouts exist below it, but do not implement the separately specified gather budget. Its paired timeout test should remain open. |

M01 through M09 should not be automatically converted into new feature tasks until the conflicting specs and current product scope have been reviewed. M10 and M11 already have explicit active tasks.

### Implementation missing from documentation

| ID | Implemented behavior | Documentation omission or incomplete description |
| --- | --- | --- |
| D01 | Game restart recovery, placement deadline, exhaustion completion, persistent participant-gated results | `GameSessionService` and [SessionResultsStore](<../backend/src/main/java/org/dariusturcu/backend/service/SessionResultsStore.java>) implement these; the September decisions cover them. GAME_DESIGN does not explain the connected player's three-minute placement timeout, queue-exhaustion ending, restart behavior, or most-recent-results replacement per group. SYSTEM_REFERENCE entity inventory omits `PlayerCard` and `StoredSessionResults` while its migration paragraph mentions results persistence. |
| D02 | Eligible-bettor skip voting | `GameSessionService.skipBetting` refuses ineligible players and closes only once eligible bettors have bet/skipped. GAME_DESIGN's generic “skip-betting button lets the group end the window early” does not define who can vote or the completion condition. |
| D03 | Separate transport turns and full-pass round numbers; guess field state and private feedback | RoundDTO has `turnNumber`, `roundNumber`, three phase deadlines plus placement deadline, skip voter IDs, and revealed color. GuessStateDTO represents one-shot title and progressive artists. SYSTEM_REFERENCE's high-level entity description delegates to the outdated ARCHITECTURE shape instead of detailing these current fields/events. |
| D04 | REST routes absent from the claimed current API table | SYSTEM_REFERENCE omits `GET /api/sessions/groups/{groupId}/active`, `GET /api/groups/invites/{inviteCode}/preview`, `POST /api/groups/{groupId}/members/{memberId}/remove`, and `GET /api/groups/{groupId}/chat/messages`. See [GameSessionController](<../backend/src/main/java/org/dariusturcu/backend/controller/GameSessionController.java>), [GroupController](<../backend/src/main/java/org/dariusturcu/backend/controller/GroupController.java>), and [GroupChatController](<../backend/src/main/java/org/dariusturcu/backend/controller/GroupChatController.java>). Chat omission is acknowledged in prose but still leaves the API table incomplete. |
| D05 | Combined info/QR export and six paper sizes | [ExportController](<../backend/src/main/java/org/dariusturcu/backend/controller/ExportController.java>) implements `/export/duplex`; [PaperSize](<../backend/src/main/java/org/dariusturcu/backend/util/PaperSize.java>) supports A4, LETTER, LEGAL, A3, A5, TABLOID. SYSTEM_REFERENCE lists only info/QR and A4/LETTER. TASKS Story 47's checked item still says duplex not built. |
| D06 | Multi-artist identification, entry, and MAIN/FEATURED persistence | AI precheck/result schemas and `SongResolutionService` persist both lists; song-entry UI handles main and featured names. ARCHITECTURE and SYSTEM_REFERENCE still describe one MAIN artist and unbuilt extraction/UI. Current docs should describe list order, roles, editable fields, and downstream any-one-artist token behavior. |
| D07 | Fast-tier parallel imports with patient rechecks, stages, quotas, and polling | [FastTierImportRunner](<../backend/src/main/java/org/dariusturcu/backend/service/FastTierImportRunner.java>), [fast_tier.py](<../ai/app/metadata/fast_tier.py>), and import-job services implement them; recent DECISIONS and parts of SYSTEM_REFERENCE are current. FRONTEND_CONTENT still describes a simpler crawl and excludes these progress/outcome/quota states. ARCHITECTURE's generic submission flow does not distinguish manual add, fast import, patient recheck, and duplicate metadata reuse. |
| D08 | Group removal bans rejoin, closes sockets, and validates identity/avatar input; join attempts and imports are metered | Latest decisions and `GroupService`, `ImportQuotaService`, `MemberIdentityConstraints`, and websocket removal handling cover these. GAME_DESIGN Groups and FRONTEND_CONTENT Lobby omit admin removal, blocked rejoin, accepted avatar constraints, and error states. The API table's shared-song PATCH “requires canWrite” note also omits the stricter write-access-to-every-containing-playlist rule. |
| D09 | DeepInfra extraction/precheck and OpenAI reconciliation/embeddings | `ai/app/metadata/llm.py` uses both clients. The privacy policy mentions only OpenAI when describing AI processing and omits current operational observability providers. The active design narrative should identify the actual service boundaries, not just the original OpenAI-only description. This is a factual disclosure gap, not a legal compliance assessment. |
| D10 | 8-letter playlist invite generation | `UserService.generatePlaylistInviteCode` implements uppercase letters, collision checking, and a retry limit. The active release tasks still describe UUID replacement as undone. Distinguish playlist invite codes from the group's separate 4-letter join code in user-facing docs and reference data. Existing stored codes need separate migration verification. |
| D11 | More account/group/operational data than the policy's “Nothing else, today” and no retention schedule wording | Auth now stores verification/reset/TOTP/backup-code/login-failure data; groups, chat, imports, reports, stored results, and observability also exist. GAME_DESIGN defines group/session purges and SYSTEM_REFERENCE defines analytics retention. The privacy draft's data inventory and retention text predate those capabilities. Backend personal export still covers account identity, memberships, and submitted songs rather than every new category. Define its intended export scope explicitly. |
| D12 | A narrow metadata preview cache exists despite the broader cache story being dropped | SongMetadataService holds a per-user/YouTube-ID preview response for ten minutes so PlaylistService can reuse it when a matching preview is confirmed. This does not implement the dropped global pipeline cache or require reviving Story 26. Document the actual preview-confirmation reuse separately from exact-ID database lookup and pgvector reuse. |

### Stale incomplete claims

| ID | Stale location or claim | Implementation evidence / qualification |
| --- | --- | --- |
| S01 | FRONTEND_CONTENT introduction, Planned playlist/gameplay screens, Admin views: “none … exist” | Explore, edit, both import paths, groups, sessions, results, backlog, and reports all have frontend routes. Rewrite the file around existing screens and the actual missing states, not greenfield work. |
| S02 | FRONTEND_CONTENT Forgot password is a non-functional placeholder | Forgot-password, reset-password, and verify-email routes use generated auth hooks; AuthController/AuthService implement the backend flows. Email delivery configuration remains a separate environment requirement. |
| S03 | FRONTEND_CONTENT reports/confirmation/verification editing are not built | Song detail and report/confirmation UI exist; SongReportController and SongReportService implement them. The editing rule has the C11 conflict. |
| S04 | FRONTEND_CONTENT playlist rename/color are inline today and will move later | Dedicated edit route, cover/description/public/member-grant controls are implemented. The narrative retains a pre-redesign view of the app. |
| S05 | ARCHITECTURE What's built says difficulty session endpoints and sitelinks remain unbuilt; fallback seam is pending | GroupController exposes generation/start-with-songs/start-custom; Song has `wikidataSitelinksCount`; selector and lobby are wired. PROJECT_STATE and ARCHITECTURE Not yet built already say this is implemented, so the stale paragraph contradicts both. Personalized training is still unbuilt. |
| S06 | ARCHITECTURE and SYSTEM_REFERENCE say artist extraction and multi-artist entry are absent | See D06. This is implemented, not a planned schema-only capability. |
| S07 | PROJECT_STATE Story 24 says on-the-spot wiring is unchecked and story 40 paths do not exist | Both import paths exist and TASKS now checks concurrent-gather wiring as completed. The separate gather timeout and coordinator-verification tasks remain open. The row also incorrectly calls the concurrent gather four-source rather than three structured sources plus conditional Wikipedia. |
| S08 | TASKS Stories 10/11/12/34/38/40/41 retain greenfield “no model/layer/query/health endpoint” introductions | Current entities, WebSocket layer, rate limiter, report service, custom repository queries, Actuator, and alerting contradict those present-tense baselines. Move useful pre-implementation context into completed history or label it as the original baseline. Story 34 remains unimplemented, but its prerequisite services are built. |
| S09 | TASKS Story 47 introduction says Needs Definition and tasks unconfirmed, while PROJECT_STATE says Ready and the confirmation checkbox is checked | The story's own task section disagrees with its status and completed gate. Open mockup sync, test scope, and voice verification should remain explicit. |
| S10 | TASKS Release playtest fixes remains entirely unchecked | Lobby source now sorts members stably, derives initial colors from member identity, renders avatar URLs/crown, sums chosen song counts, uses a Confirm tier action, and closes competing popups. Playlist detail has the revised add/import path; library has Join end tile; UserService generates short codes; session round changes clear local drag/link state and invalidate link-out data; countdowns derive from server timestamps; voice has insecure-origin/capture diagnostics; TURN service mints credentials. These implementation boxes need granular reconciliation rather than one wholesale completion claim. |
| S11 | Release-playtest tests all unchecked | Lobby tests cover Confirm and outside clicks; realtime tests cover round updates; session tests cover intro/phase behavior; TurnCredentialsServiceTest exercises a real HTTP boundary stub with TURN response extraction and STUN fallbacks. Dedicated stable-identity/total-count/reconnect assertions and live HTTPS two-client audio coverage were not established by this audit. Separate existing test coverage from the requested remaining test cases. |
| S12 | TASKS Story 12 and ARCHITECTURE say Cloudflare mint itself is deferred | [TurnCredentialsService](<../backend/src/main/java/org/dariusturcu/backend/service/TurnCredentialsService.java>) already performs the mint and extracts the credential-bearing TURN entry, with tests. Whether credentials are provisioned or a real browser uses the relay remains unverified. DEV_SETUP's unconditional “Voice uses STUN only” is also inaccurate when configured. |
| S13 | TASKS Story 40's checked fast/patient items say dispatch is unbuilt in spikes; alternate-ID item says story 16 is unbuilt | Runtime fast-tier implementation and pgvector dedup exist. The alternate-ID integration itself remains missing, C15. Update dependency explanations without checking the unresolved integration task. |
| S14 | GUIDE/ROADMAP/ARCHITECTURE still say choose-source/existing-playlist loading, empty, error states, route smoke, representative tests, and accessibility are open as a blanket claim | TASKS Story 28 checks those import states, colocated route/state tests, and Batch F contrast/keyboard coverage. Corresponding route/component tests exist. Full rendered comparisons remain unchecked; colocation/unit coverage does not prove every live route or every representative browser state. Replace blanket claims with the exact open verification matrix. |
| S15 | ROADMAP says stories 30/35 are archived in full; they appear in Remaining work and remain in TASKS/PROJECT_STATE | ARCHIVE has neither full story section. Story 30 retains personalized training; 35 retains a terms-read gate. “Built slice shipped” and “fully archived” are different states. |
| S16 | ROADMAP and TASKS Story 38 say hosting/database targets are undecided | The October decision, ARCHITECTURE Deployment, and current PROJECT_STATE choose Azure Container Apps plus two Supabase projects with Hetzner fallback. Provisioning/deployment remains open, but choosing a target is done. |
| S17 | ROADMAP says story 47 feedback polish remains to be built | Active LAN findings already check loading skeletons, toast coverage, and entrance motion, with tests. Optional exit transitions remain deferred. The broad “feedback-polish batch still open” summary no longer reflects those checked changes. |
| S18 | TASKS LAN findings compound “Joined tab copy and explore icon” remains unchecked | Batch 4 checks the explore icon and the library already includes Join controls. Review the exact Joined copy still wanted; do not keep the already completed icon half open merely because profile/settings need mockups. |
| S19 | TASKS Story 38 says no Grafana account exists in its checked dashboard item | PROJECT_STATE and the checked setup items say real accounts exist. Dashboard JSON exists; live import is still unverified. This is stale rationale, not evidence that the live import is complete. |
| S20 | PROJECT_STATE Open questions says neither aggregate baseline nor Guess entity exists until story 10 | AggregateBaselinePredictor, Guess, GameSession, and Round exist. The remaining issue is durable historical data and model quality, C16, rather than absent entities. |
| S21 | TASKS Story 35 still requires a final YouTube-terms read; PROJECT_STATE Resolved questions says that direct read occurred and the API is clear to ship as designed | The docs already record the read and conclusion. Reconcile whether the unchecked box means that completed read or a new pre-release recheck. This audit does not revalidate external terms or certify compliance. |

### Original remaining-work snapshot

The following incomplete statuses have support in the inspected source or explicitly require evidence beyond it:

- Story 28's full desktop/mobile/light/dark screenshot matrix. Source structure and tests cannot prove visual fidelity, particularly before C01 through C07 are resolved.
- Story 47 mockup synchronization with later product decisions. Canvas/source equality proves only that the old copies match each other.
- Story 50 two-factor setup/QR/backup-code UI and the second login step. Backend APIs exist; those frontend states do not.
- Story 34 event instrumentation, event query/dashboard/history surface, and real abuse-event writes. The analytics store exists, while the write call sites remain absent/stubbed. Cookie-consent scope is still deferred to it.
- Personalized difficulty model, retraining, and held-out evaluation. AggregateBaselinePredictor still returns the same baseline for every player; C16 must be resolved before “enough accumulated data” can be a workable prerequisite.
- Alternate-ID entity reuse, safety ambiguity tuning, gather timeout, Flutter link-out, and the UI gaps M01 through M09.
- Production provisioning, Azure budgets/shutdown/load/admission tests, Supabase migration/backup rehearsals, live dashboard import, and production uptime monitoring. Source does not establish external deployment state.
- Real TURN relay use, voice delivery, and DJ capture across two HTTPS clients. Minting code and mocked tests do not prove successful media delivery.
- Reconnect freshness: `useGameSessionRealtime` updates/refetches on round events, but its `onConnect` registers subscriptions without an explicit snapshot/guess-state/link-out refetch. Existing invalidations prove round-event updates, not recovery from every event missed while disconnected. Keep a focused reconnect test open.

The active LAN manual-playtest box needs its original scope reconciled against the multiple archived playtests. Existing reports show playtests occurred, but do not by themselves prove that the exact final full-game-plus-voice acceptance run passed.

### Original review order

1. Choose authority for C01 through C07: frontend guide, later owner requirements, and current mockups. This determines what a meaningful visual-verification pass should compare.
2. Resolve C08 through C19 and M01 through M11 individually. Record whether each requires docs correction, a code task, a mockup update, or a clarified scope. C13, C15, and C16 affect substantive backend/AI behavior, not wording alone.
3. Reconcile S01 through S21 using the listed implementation evidence. Keep runtime and visual acceptance gates distinct from implementation checkboxes.
4. Split/archive A01 through A10 after the remaining tasks have clear homes. Preserve DECISIONS history and avoid marking unfinished follow-ups complete to satisfy the archive script.

### Gameplay, voice, and away-state resolution

C07 keeps the approved 76px voice rail, join at the top outside calls, lobby/call visibility, and no collapse. C08 keeps automatic reveal after betting. C09 keeps complete-pass rounds and joint winners; the older first-to-target task and results copy is superseded. C10 closes guessing at placement lock-in; opening YouTube does not start round timers.

M01 adds the away-turn banner and one sound per turn across reconnects. M02 adds per-group avatars, microphone speaking rings, synchronized mute/deafen state over voice peer connections, and member departure motion. M03 adds round and own tokens to the live away widget, with a countdown only for the current phase's server deadline. M04 adds a token drop only for a new token award and separate incorrect feedback. Reduced-motion preferences suppress those animations.

## Docs: Standard documentation cleanup

- [x] Shorten the active backlog and story status table without losing unfinished requirements or tests
- [x] Move historical audit evidence into ARCHIVE.md and consolidate remaining work into standard files
- [x] Delete standalone audit and remaining-work files and update all references
- [x] Validate local documentation links, archive completed tasks, and check the final diff

## Fix: Responsive admin screens

- [x] Review and finish responsive rails, cards, tables, and song drawer while preserving the approved 1440x900 mockups
- [x] Verify queue and dashboard polling, action invalidation, and clear retry history with focused unit tests
- [x] Browser verification against the local backend: all seven screen states at eight viewports in both themes, with screenshots reviewed
- [x] Document responsive behavior and run the frontend unit suite, TypeScript check, and lint

Verification covers dashboard, queue overview, queue songs, MusicBrainz stage, song drawer, reports, and the playlists rail at 1024x640, 1280x720, 1280x800, 1366x768, 1536x864, 1707x1067, 1440x900, and 1920x1080 in both themes. All 112 screenshots have no horizontal page overflow; short-screen content and rail controls remain reachable. The 1440x900 comparisons retain the approved mockup proportions. Local pause/resume refreshes queue data immediately; interval requests follow the 5-second queue and 10-second dashboard settings. The frontend suite passes 414 tests across 65 files, TypeScript passes, and lint has only the three existing warnings in untouched files.

## Release: Closed-beta removal verification

- [x] Review the gate removal, authentication coverage, documentation, and branch diff
- [x] Run frontend unit tests, TypeScript checks, lint, and a production build
- [x] Verify the combined frontend changes in a temporary integration worktree before publication

The beta-removal branch passes 381 frontend tests, TypeScript, and a production build. Lint reports only three existing warnings. The combined pipeline, responsive-layout, and beta-removal frontend passes 410 tests across 65 files.

## Cleanup: Remove the sequential drain

The owner verified the enabled stage pipeline on a real production playlist on 2026-10-17. The stage queues become the only background metadata path; existing pending-import history and synchronous user resolution remain available.

- [x] Remove the sequential drain, quota, sweeper, executor, unused processor and priority coordination after checking callers
- [x] Remove the drain/status endpoints and unused response models; retain bulk enqueue and regenerate the frontend client from the local backend spec
- [x] Make stage beans unconditional, remove the cutover setting and legacy constructors, and keep reserve, concurrency and interval settings
- [x] Make catalog, dashboard and embedding reads use stage tables and pause controls while retaining pending-import history and patient years
- [x] Remove the old catalog-backlog route and its obsolete callers; preserve the backfill queue screens
- [x] Update unit and integration tests for enqueue, rechecks, catalog status/history, embedding pause and bean registration without the flag
- [x] Run the full backend and AI suites, frontend tests, type check, lint and production build; run a WSL application startup smoke test without the flag
- [x] Update architecture, API, frontend and setup docs; append the cleanup decision, reconcile Story 51 evidence and archive completed sections
- [x] Review the complete diff for the cleanup pull request against dev

Validation: the clean Windows backend run covers 1,035 tests and retains 20 documented loopback errors. The 168-test cleanup regression and failure recheck passes, including the pacing and local database failures from the full run. AI tests pass 395/395; frontend tests pass 410/410. Type checking and the production build pass; lint has only the three existing warnings. The WSL application starts with the flag absent, readiness returns 200, and the saved OpenAPI spec omits both removed endpoints. No migration is included.

## Release: Multiplayer acceptance

- [x] Two-client HTTPS test: full game, round advancement, current DJ link-out, voice join/leave and delivery, tab-audio capture, reconnect, and results

## Backend follow-ups

- [x] Story 24: concurrent source gathering keeps user work ahead of the backlog; the persisted stage queues rank user imports first and keep a YouTube reserve, covered by the lane-priority and reserve integration tests that replaced the old drain coordinator
- [x] Merge endpoint for catalog duplicates, `POST /api/admin/songs/{keepId}/merge/{dropId}`; running the merges and adding the unique indexes are in Catalog accuracy

## Story 53: Second playtest fixes

A second production playtest found the game borderline playable but buggy: the song only reaches players who joined voice, voice and music degrade each other, the game screens scroll, and several lobby and playlist problems. Every item was checked against the code before it was written here.

Five branches off the trunk, one PR each, in this order: `feat/song-stream-and-voice-quality` (A), `fix/no-scroll-game-ui` (B), `fix/lobby-chat-playlist-ui` (C), `fix/invite-join` (D), `fix/game-song-list` (E). Each PR carries its own tests and docs.

### Part A: separate song stream and voice quality (branch `feat/song-stream-and-voice-quality`)

- [x] Song mesh: a second set of peer connections per game session, signalled over STOMP and keyed by the session, that every player joins automatically as a listener with no microphone and no voice join; backend relay limited to the session's players
  - [x] Backend `SongSignalingController` (`@MessageMapping("/sessions/{sessionId}/song/signal")`), `SessionDestinations.songSignalQueue(sessionId)` as `/queue/sessions/{sessionId}/song-signal`, authorization through `PlayerRepository.existsBySessionIdAndUserId` for sender and target, relay through `convertAndSendToUser`; the group TURN credentials endpoint is reused
  - [x] Backend tests: a non-player is rejected, a player of another session is rejected, the relay reaches only the target
  - [x] Frontend song hook: one persistent `sendrecv` connection per pair for the whole session, the lower user id offers, the sender track swaps with `replaceTrack` when the DJ changes, and a fresh offer after a peer failure like voice's `peerResetCount`; a player who reloads or joins mid-session recovers
- [x] The DJ's captured audio is attached to the song connections only during the DJ's own turn until the reveal and is detached (`replaceTrack(null)`) at all other times, not muted; the share prompt still appears once per match
  - [x] The capture stays alive for the whole match, is used directly as the sender track, and is tapped by the visualizer only, never routed through the voice mixer
- [x] Remove all song and tab audio from the voice mesh; voice carries only the microphone; lock-in silences only the song stream for the active player, never the DJ's voice
  - [x] Remove the tab mixer, `startTabAudio`, `setTabAudioBroadcasting`, `isSharingTabAudio`, and the tab error plumbing from `use-voice-mesh.ts`; voice never changes the song's quality or routing and never needs a voice join
  - [x] Keep the `shouldSilenceDjForActivePlayer` semantics (`COUNTDOWN`, `BETTING`, `REVEALED`, `SCORED`) and retarget them from the DJ's incoming audio element to the song element
  - [x] Tests: the voice hook carries no tab code, lock-in mutes only the song element
- [x] Song quality: capture with echo cancellation, noise suppression, and auto gain off, `contentHint` music, stereo Opus at 128 kbps with a single constant for the bitrate; document the bandwidth maths
  - [x] SDP munging in both directions (`stereo=1; sprop-stereo=1`, `maxaveragebitrate=128000`, `useinbandfec=1`, `maxplaybackrate=48000`) plus `RTCRtpSender.setParameters` max bitrate taken from one named constant, so 192 kbps is a one-line change
  - [x] Document roughly bitrate x listeners for DJ upload in `ARCHITECTURE.md`
- [x] Voice quality: explicit echo cancellation, noise suppression, and auto gain, a noise gate with a sensitivity slider, and an RNNoise filter toggle with a fallback; a Windows tip about call ducking in the voice settings
  - [x] Open the microphone with `echoCancellation: true`, `noiseSuppression: true`, `autoGainControl: true`, `channelCount: 1`, `contentHint` speech, and cap the sender at about 40 kbps
  - [x] Add `@sapphi-red/web-noise-suppressor`, pinned to an exact version at least two weeks old after a licence check, default on, and fall back to the plain constraints when the worklet fails
  - [x] Persist the gate sensitivity and the filter toggle in the shared audio-device store; the Windows tip is a collapsible hint shown only on Windows
  - [x] Tests: the explicit constraints, the gate threshold with attack and release, the RNNoise fallback
- [x] Song volume slider, reachable from the voice settings and from the game page, independent of the speaker volume and working without joining voice
  - [x] Tests: the volume store and the game-page control
- [x] Visualizer rewrite: the song stream only, log-spaced bands, dB scaling, smoothing, 16 to 24 bars, clean rendering with no stray pixels
  - [x] `fftSize` 2048, `smoothingTimeConstant` about 0.8, `minDecibels` about -90, `maxDecibels` about -10, 40 Hz to 16 kHz log bands from the context sample rate, a gentle spectral tilt, per-bar attack and release, heights from dB values
- [x] Stop the screen capture when the session ends, the player leaves the game or the group, the page unloads, or the share bar is stopped
  - [x] Stop all tracks and detach the song sender on each of those events; a route change inside the app does not stop the capture
  - [x] Tests: one per stop path
- [x] Let Firefox and Safari try the share prompt on desktop and log each attempt's result (browser, surface, audio track count) to the console and Sentry; neither returns an audio track, so the skip was restored without a flag (see `DECISIONS.md`, "Only browsers that can share system audio are offered as DJ")
  - [x] The frontend has no Sentry SDK today: add `@sentry/nextjs`, initialise it from a DSN environment variable, and record each share outcome as a breadcrumb alongside the `console.info` line
  - [x] When no audio track comes back, show the browser name with a retry and keep the round moving; the message tells players the DJ has no audio
- [x] The voice rail lists who is in the call before a player joins, on the lobby and the session page
  - [x] Hide the rail only when the user is in no group; keep the Join button at the bottom
- [x] Handle autoplay blocked on a listener: a small "Click to enable sound" affordance on the session page and a retry on the first user gesture

### Part B: no-scroll game screens (branch `fix/no-scroll-game-ui`)

- [x] The group lobby, loading screens, and every round phase fit the viewport with no scrolling; website pages keep scrolling; checked at 1366x768, 1440x900, 1920x1080, and 125% and 150% zoom
  - [x] Wrap the two game routes with `h-full overflow-hidden` and keep `results` scrollable; a `sessions/[sessionId]/layout.tsx` would also wrap `results`, so either wrap inside each page root or reset `results` in its own layout
  - [x] Remove the `min-h-[720px]`, `min-h-[680px]`, and `min-h-[480px]` values and scale content with `short:`/`very-short:` variants, `clamp()`, or container queries; the timeline, tokens, buttons, and cards stay visible and usable
- [x] Assert against the real scroll container (the `(app)` layout's `overflow-y-auto` div), not `documentElement`, which `h-screen overflow-hidden` already clips

### Part C: lobby, chat, and playlist-selection UI (branch `fix/lobby-chat-playlist-ui`)

- [x] Settings opens with the same gap above the footer buttons as the chat, anchored to the same footer wrapper
- [x] Chat: stable avatar color per sender from `senderId`, 24-hour time with `hourCycle: "h23"`, newest message at the bottom, and a taller panel
  - [x] Reverse the newest-first history in the client without changing the API contract, auto-scroll to the bottom on open and on each new message, and stay put when the reader has scrolled up
- [x] Playlist options popup in one compact row with Confirm inline (Easy, Medium, Hard, divider, Custom, Confirm), a smaller footprint than `w-[480px]`, and the "Songs are selected when the session starts" line removed; keep the error alert
- [x] Left sidebar icons spaced slightly wider than now, not as wide as before (`RAIL_GROUP_GAP_CLASSES` around `gap-5`, scaling down for `short`/`very-short`), fitting at 1366x768 and 150% zoom without scrolling the rail
- [x] Tests: extend `group-chat-overlay.test.tsx` and the lobby page tests for the new chat, popup, and rail behaviour

### Part D: invite link and joining (branch `fix/invite-join`)

- [x] Joining a group the user already belongs to returns that group; joining while in another group gives a clear message with a leave option; the join page shows the server's real message and says invalid only for a missing code
  - [x] Reorder `joinGroup`: resolve the group first, then branch on the caller's membership (`memberRepository.findByUser`); the same group returns the detail with no new member and no `MEMBER_JOINED` event, a different group gives a "leave it first" 409
  - [x] Join page: read the server message for 409 and keep "That invite link isn't valid." for 404 only; the leave-and-retry button uses the cached active membership for the other group's id
- [x] A group deleted when its last member left is a plain 404 today, so the link is dead with no way to say "this group has ended" unless a tombstone is added; keep the generic wording and note it
- [x] Tests: backend idempotent join, cross-group 409, and the existing removed and full cases; frontend join page cases for each message; update `docs/SYSTEM_REFERENCE.md` if the endpoint description changes

### Part E: playlist generation for a game (branch `fix/game-song-list`)

- [x] At Start, build the game's song list once for both difficulty and custom: remove duplicates by normalized artist and title, shuffle, and keep it only in the session
  - [x] Normalized key: lowercase, strip diacritics and punctuation, drop bracketed and dash-suffixed qualifiers; keep the first occurrence; share one normalization for both paths
  - [x] Inject `Random` so the shuffle is deterministic under test
- [x] Reproduce why Easy, Medium, and Hard did not generate a playlist, fix the cause, and show a clear message when a start fails
  - [x] Run the core locally in WSL against throwaway Postgres: the local catalog holds 29 verified songs (26 in international scope; EASY 10, MEDIUM 9, HARD 7), too few for a 30-card start; selection now widens across tiers and names the real counts
- [x] Tests: normalization units, deterministic shuffle, tier and custom integration including no duplicates and two starts differing in order, and an assert that no playlist rows are created

## Story 54: Third playtest fixes

A third playtest found audio working end to end and the problems below. The metadata items cover the 370
songs in the production catalog.

Layout and game screens:

- [x] Left rail icons spaced further apart at every height step
- [x] Game screens (lobby, round intro, every round phase, between rounds) laid out as the 1440x900 designs and scaled evenly to the window, replacing the per-element `short:`/`very-short:` shrinking
- [x] Lobby matches its design artboards in text size, spacing, and alignment
- [x] Gameplay matches its design artboards in text size, spacing, alignment, and timeline card size
- [x] The waveform has 5 bars everywhere in the app, driven by the song's frequency bands

Gameplay behavior:

- [x] Countdowns use the server's clock: every response that carries a deadline also carries the server time, and clients correct for their own clock offset
- [x] Every player sees the active player's card move live while it is dragged, with the same waveform, as in the GameSessionCardDraggingSpectator design
- [x] The voice rail's Join button is the next slot under the people in the call, at the top when the call is empty

Navigation:

- [x] Start session on a playlist creates a group when the user has none, and asks to use the current group or leave it and create a new one when the user has one
- [x] A logged-in visit to `/` redirects to `/playlists` before the landing page renders
- [x] A finished game goes straight to its results with a loader, without the "This game has ended" screen in between
- [x] Entering a game from the lobby shows a loader instead of a flash of the lobby

Catalog and pipeline:

- [x] The duration refresh fetches songs that never had a duration, and keeps old durations when a refresh fails
- [x] MusicBrainz lookups find multi-artist songs and include the albums a recording appears on
- [x] Wikidata and Discogs matching rejects other artists' works, compilations, and non-song entities
- [x] The lock takes the earliest year at least two sources report among MusicBrainz, Discogs, Wikidata's track date, and the Wikipedia extraction, replacing the one-year cluster rule; Wikidata's album date votes only when MusicBrainz reports the same year (PR 346)
- [x] Discogs dates an album by the earliest matching release that contains the track, Wikidata finds songs by title and first main artist and reads multilingual labels, and MusicBrainz finds a recording stored under its original script (PR 346)
- [x] A song no source knows is proposed for review with its video's upload year instead of having no year (PR 346)
- [x] A request rejected for a replaced CSRF token is retried once with the current token (PR 347)
- [x] The year benchmark in `ai/benchmark` covers the 65-song set and the production catalog (357 distinct songs, 308 labelled), with the misses and tie-breakers tried recorded in `OBSERVATIONS.md` (PR 348, PR 349)
- [x] A completed pipeline run attaches its video to an existing song with the same normalized artist and title instead of creating a duplicate, and the admin can merge the 12 existing duplicate pairs
- [x] The admin catalog shows songs added before pipeline tracking as "Before tracking"
- [x] Live drag previews are validated from in-memory round state, without a database read per frame
- [x] Leaving a group and creating or joining another happens in one server transaction, so a failure keeps the user in their group

Tests:

- [x] Unit tests for each change above; backend tests for the server time field (`SessionMapperTest`) and the live drag relay (`PlacementPreviewGateTest`, `GameSessionServiceTest`)
- [x] AI service tests for the lock rules against recorded source responses: `tests/metadata/test_year_benchmark.py` replays `ai/benchmark/songs.csv` offline

## Rotating DJ report

A two-player production game reported as rotating kept the owner as DJ every turn. With two players a rotating session swaps the active player and the DJ every turn, so a DJ who never changes and never takes a turn means the session ran in fixed mode. Every new group starts in fixed mode with the first member as DJ, and the lobby showed the mode only inside the settings popup.

- [x] Tests: two-player rotating and fixed rotation over consecutive turns, including a player who cannot share audio
- [x] The lobby shows the stored DJ mode, and the fixed DJ's name, next to Settings for every member; tests
- [x] Desktop Firefox reports that it cannot share audio, since its screen share carries no audio track; the skip notice says the player DJs only when nobody else can; tests

## Story 51: Admin console and parallel source pipeline

The admin area becomes a console with its own sidebar section, a dashboard, a backfill queue, a song catalog, and the report queue. Backfill and user imports run through seven persisted queues, one per stage: YouTube metadata, MusicBrainz, Discogs, Wikidata, Wikipedia, LLM reconciliation, and embedding. Each queue works at its own pace, and a song is finalized once every stage it needs is done. Wikipedia is queued for a song only when MusicBrainz, Discogs, and Wikidata disagree. The admin screens use approved dark and light mockups. LLM usage has no limit and is tracked with an estimated cost from the official prices. The stage path has no daily 200-song drain cap. The sequential drain and cutover flag are removed after the owner confirmed the production playlist test.

Pipeline and data:

- [x] Cutover: authenticated AI stage client with provider failure mapping, per-stage scheduled workers, cheap due-work checks, and no-attempt pace rescheduling
- [x] Cutover: transactional ready-run persistence, patient-year recording, and V41 embedding execution without engine embedding jobs
- [x] Admin batches and user rechecks always enqueue stage runs; the sequential drain and cutover flag are removed
- [x] User-lane priority, configurable YouTube reserve, and run-based catalog and dashboard reads
- [x] Cutover unit tests: worker decisions, stage payloads, error mapping, reserve behavior, and dependency transitions
- [x] Cutover integration tests: agreeing and disagreeing years, retry and key pause, permanent failure, lease recovery, lane priority, reserve, atomic save and duplicates, and unconditional stage bean registration
- [x] Pipeline docs: unconditional stages, embedding contracts, decision entry, and production verification

- [x] AI stage endpoints: internal authentication, video identification and precheck verdict, source candidates and earliest years, reconciliation, and sanitized provider errors
- [x] AI stage equivalence tests: agreeing years, disagreement, empty source, precheck rejection, and YouTube failure; existing AI tests remain passing
- [x] Persisted source pacing: V45 stage rows, atomic slot reservations, cooldowns, response averages, in-memory fallback, and stage-only 30-second wait cap with retryAfterSeconds
- [x] Pacing tests: SQL, fallback, wait cap, concurrent increasing reservations, and core Testcontainers migration coverage
- [x] AI stage documentation: endpoint contracts, error and retry bodies, pacing table, architecture, and decision entry

- [x] Core migration (V44): per-stage job table (video run, batch, stage, status, attempts, lease, next attempt, result, failing stage, real failure reason), batch table, runs with one active run per YouTube ID, and per-stage pause controls; constraints covered by the engine integration tests
- [x] Job engine leasing: one job per call per stage with `FOR UPDATE SKIP LOCKED`, user imports first, then priority, then age, with retry backoff; the leased-job pattern of the embedding queue is the template; covered by concurrent-worker integration tests
- [x] Stage workers lease jobs from their own queue at the source's pace; pace and cooldown state survive restarts
- [x] Stage dependency rules: the three sources run in parallel after YouTube metadata; agreeing years skip Wikipedia and reconciliation; Wikipedia is added after the first three sources answer otherwise; the run is marked ready to save without an engine embedding job; unit-tested transition table and both paths in integration tests
- [x] Join step: save the ready song and finish its run in one transaction; V41 triggers queue verified embeddings
- [x] User imports use the same queues with priority over the backlog, replacing the drain pause in `MetadataPriorityCoordinator`
- [x] Engine failure handling: classify failures as transient (outage, rejected key, rate limit, timeout, shutdown) or permanent (video unavailable, no usable metadata); transient failures retry with backoff and an attempt count; the real reason and failing stage are stored on the job; unit and integration tests
- [x] Stage workers report failures through the engine, so a transient error never marks a song failed
- [x] Engine: a rejected API key pauses its stage and returns the job without using an attempt or failing the run; integration test
- [x] Real provider calls report rejected or exhausted keys, and a paused stage raises a dashboard banner
- [x] Engine: jobs whose lease expired are reclaimed inside each lease call, and a lost lease counts as an attempt; integration tests
- [x] A restart or redeploy resumes work without waiting for the daily timer
- [x] Remove the daily drain cap on the stage path; the backlog stops when remaining YouTube units fall below a reserve kept for user imports
- [x] The AI service records YouTube units and LLM tokens per call; cost estimates use the official per-unit prices kept as named constants with the date they were read

Admin API:

- [x] Queue API: stage state, counts, pace, cooldown, response averages, estimates, paged jobs, and paged runs with stage progress for the Songs tab
- [x] Control API: stage and global pause/resume, run retry/discard/bump, retry all failed, batch list/cancel, enqueue, and run one now
- [x] Batch reporting: additive skipped-duplicate count column and enqueue response batch ID, with migration and duplicate-reporting tests
- [x] Song controls: per-source findings and review reason in detail, rerun, year/status update, and catalog delete with playlist and alternate-ID cleanup
- [x] Dashboard API: backward-compatible stage queues, paused-stage banner reasons, and YouTube reserve fields
- [x] Queue/control tests: service units, admin/user/validation MockMvc coverage, and real-row Testcontainers checks for every control
- [x] Regenerate the frontend API client from the local backend spec and commit only intended additions separately
- [x] Queue API documentation: request/response contracts and completed task boxes

- [x] `/api/users/me` returns the account role; remove the 403 probe in the admin layout
- [x] Usage endpoint: `GET /api/admin/usage` returns YouTube units against the daily limit with the next midnight Pacific reset, and DeepInfra and OpenAI calls, tokens, and estimated cost for the UTC day and month, backed by the daily usage table
- [x] Dashboard endpoint v1: `GET /api/admin/dashboard` returns the catalog counts (verified, needs review, in queue, processing, error, total), queue totals (waiting and in progress across every origin), and the usage view with YouTube units against the daily 10,000-unit default with its midnight Pacific reset and LLM and embedding usage with estimated cost for today and the month
- [x] Dashboard endpoint, per-queue depth: waiting, in progress, and failed per stage queue, once the stage queues exist
- [x] Queue endpoint: waiting, in progress, done, and failed counts per stage, current pace, cooldown state, average response time, estimated time to drain, and the list of songs still needing work; a per-stage job list with lane (user import or backfill), attempts, next attempt, and last error
- [x] Control service methods: pause and resume per stage, retry and discard a failed run, cancel a batch, and bump a run above every waiting job; integration tests
- [x] Controls endpoints: pause and resume per queue and for the whole backlog; retry, retry all, and discard failed items; cancel a batch; run one YouTube ID now at top priority; re-run the pipeline for one song
- [x] Batches: each submitted playlist or ID list is a batch with progress, skipped duplicates, and an estimate
- [x] Song catalog endpoint: server-side search by title or artist with a minimum of three characters, 25 results per page, and a trigram index so a search never scans the whole table; each row has title, artists, release year, status (processing, in queue, verified, needs review, error), pipeline (fast or full, from the queue origin), date added, and added by (admin seed when empty)
- [x] Song detail endpoint, read only: the catalog fields, stored verification status, confidence, and sitelinks, open report count, and the queue history for its YouTube ID
- [x] Song detail additions once the stage queues exist: what each source found, why the song is verified or needs review, and the actions to set year or status, re-run, or delete

Frontend:

- [x] Backfill pages: overview stage cards, batches, enqueue and run-now forms, and a Songs tab with real progress and run controls
- [x] Page API support: artist and batch fields, global run-state filters/counts, read-only embedding progress, immediate waiting retries, and stage-scoped retry-all; backend tests and regenerated bindings
- [x] Stage page: stage counts, pace samples, paged jobs, status filters, pause/resume, and retry failed work
- [x] Dashboard completion: queue table, rejected-key pause reasons with Resume, and user reserve figures
- [x] Song drawer completion: source findings, review reason, rerun, year/status edits, and confirmed deletion
- [x] Navigation: Backfill queue rail entry and stage routes; obsolete catalog-backlog route removed
- [x] Admin page tests: each screen and action, confirmation dialogs, loading/empty/error states, mutation failures, and accessible controls
- [x] Admin visual verification: real local backend, approved mockups at 1440x900 in light and dark themes, including the song drawer
- [x] Admin page docs: content requirements, implementation guide, and checked tasks for verified work

- [x] Admin section in the sidebar in its own accent color with Dashboard, Backfill queue, Song catalog, and Reports, visible only to admins
- [x] Song catalog page (debounced search, status filters, pagination) and read-only song detail drawer
- [x] Dashboard page v1 at `/admin`: catalog count tiles, YouTube quota with reset countdown, and AI usage with estimated cost, refreshed every 30 seconds
- [x] Dashboard queue table, rejected-key banner and reserve figures, and the backfill queue (per-queue panel, a page per stage queue, batches, failed items with reasons, song list)
- [x] Design dark and light mockups for the admin sidebar section, dashboard, backfill queue, song catalog, and song detail; replace the catalog backlog mockup and its 400-song quota figure; validate source and canvas equality

Tests:

- [x] Unit tests: failure classification, retry backoff, and the stage dependency rules including the conditional Wikipedia stage
- [x] Unit tests: status and pipeline derivation, cost estimation, and the YouTube reserve rule
- [x] Integration tests: job leasing under concurrent workers and user-import priority in the job engine
- [x] Integration tests: restart recovery, usage counters, role in `/api/users/me`, the dashboard, queue, and catalog endpoints, minimum search length, page size, and search index use, and admin-only access
- [x] Frontend unit and browser tests: admin sidebar visibility by role, dashboard figures, per-queue panel, pause and retry actions, catalog search limits, and detail drawer
- [x] Update `ARCHITECTURE.md`, `SYSTEM_REFERENCE.md`, `FRONTEND_CONTENT.md`, and `FRONTEND_IMPLEMENTATION_GUIDE.md` for the new endpoints, queues, and screens

Production and cleanup:

- [x] Owner confirmation that the enabled stage pipeline passes a small real playlist in production; earlier stacked branches merged
- [x] Cleanup after that confirmation: remove the old sequential drain and flag, retain pending-import history, update docs, run all required tests, and archive completed tasks

Production fixes from the first enabled playlist (throughput and admin metrics):

- [x] Stage workers keep leasing due jobs in a bounded burst instead of one job per tick
- [x] Per-stage concurrency limits replace the exclusive lease, configurable per stage, on a bounded executor sized to the limits
- [x] In-process wake-ups start a stage as soon as its jobs are created or become due, with a longer idle poll
- [x] Queue metrics from `pipeline_jobs`: average job duration, average queue wait, throughput, source request time
- [x] Drain estimates per stage from measured throughput, concurrency, and source pace, plus an overall estimate
- [x] Embedding row filled from the V41 queue, with a migration recording claim and storage times
- [x] Count definitions checked and documented: expired leases, failed jobs of discarded runs, the UTC day
- [x] Finished jobs clear their failure fields, and read paths hide stale failure data on finished jobs
- [x] AI service logs transient upstream failures as warnings without the error reporter, and serves enough concurrent stage calls
- [x] Tests: drain and metric formulas, concurrency limit under parallel workers, burst, wake-ups, metric queries, throughput with a slow fake AI client, stale failure data, AI log levels
- [x] Update `SYSTEM_REFERENCE.md`, `ARCHITECTURE.md`, and `DECISIONS.md`

Later, once the console exists: an audit log of admin actions, catalog health checks (duplicates, missing embeddings, missing durations), a list of safety rejections, and a catalog CSV export.

## In progress: audio check before the game (branch `feature/audio-check`)

This belongs to story 52. Another session owns this branch. Do not pick these items as the next task and do not edit this branch's code. Pressing Start game in the lobby opens an audio check shown to every member instead of starting the game. Every required DJ shares their audio once, passes a sound test, and keeps the share running for the whole game. Rotating needs every player to pass, fixed needs only the DJ. The game pauses when a required share stops, and the screen offers "Switch to a fixed DJ". The design is `AudioCheckDark.dc.html` and `AudioCheckLight.dc.html` (PR 355). The branch's own copy of this task list is the source of truth until it merges.

- [x] Backend: group phase `AUDIO_CHECK` between the lobby and the game, with a per-member audio status (`NOT_SHARED`, `TESTING`, `OK`, `FAILED`, `CANNOT_SHARE` derived from the browser capability), reset on entry; members can still join or leave and settings stay locked
- [x] Backend: requirement rules (rotating needs every connected member to pass, fixed needs only the chosen DJ, a member who cannot share blocks a rotating start, nobody able to share blocks every start)
- [x] Backend: endpoints to report a status, start the game after a server-side requirement check, switch to a fixed DJ among members who passed, and cancel back to the lobby, each broadcast to the group
- [x] Backend: per-player audio status in the session, so a required DJ whose share stops pauses the game for everyone, timers stop while paused and restart with fresh deadlines on resume, and placement and betting are refused while paused
- [x] Backend: a fixed DJ who leaves hands the role to a player who can share, preferring one who already passed; a rotating player who leaves drops out of the requirement
- [x] Backend: Flyway migration for the member and player audio status and the session pause time
- [x] Backend unit tests: the requirement rules, entering, reporting, switching, cancelling and starting the check, pausing and resuming a session, and a leaving DJ
- [x] Frontend: audio check screen in the lobby route for the six designed states (host list, own card before sharing, own card testing, fixed DJ waiting, everyone ready, nobody can share)
- [x] Frontend: audio test that passes once an analyser on the shared track stays above a threshold for half a second, and fails at once when the share has no audio track
- [x] Frontend: DJ turns reuse the share from the check instead of asking each turn, and the song mesh swaps the long-lived track in only during that player's DJ turns
- [x] Frontend: paused-game banner naming the player whose share stopped, with an inline re-share and re-test
- [x] Frontend: API client update, Vitest coverage for the screen states, the threshold and the banner, and a visual check of every state at 1440x900 and 375x812 in both themes
- [x] Docs: GAME_DESIGN, SYSTEM_REFERENCE, ARCHITECTURE, and a DECISIONS entry for the audio check

## Story 28: Frontend completion

The backend for account management and two-factor sign-in exists: `PATCH /api/users/me`, `GET /api/users/me/export`, `DELETE /api/users/me`, and `/auth/2fa/setup`, `/auth/2fa/confirm`, `/auth/2fa/disable`, `/auth/2fa/verify`. The frontend has no screens for any of them; only the generated hooks exist.

- [x] Account settings route `/settings` (linked from the user menu in `frontend/components/nav-user.tsx`) with three parts: edit username and email (`PATCH /api/users/me`), download a personal data export (`GET /api/users/me/export`, saved as a JSON file), and delete the account behind a typed confirmation (`DELETE /api/users/me`, then clear the session and go to the landing page). Needs an approved mockup first: add dark and light account artboards to the design board and update `FRONTEND_CONTENT.md` and `FRONTEND_IMPLEMENTATION_GUIDE.md`.
  - Done when: each action works against the real backend, errors are shown in the page, the route is protected by the proxy, and unit tests cover permission, failure and confirmation paths.
- [x] Two-factor screens on the settings route: setup with provisioning QR and secret, confirmation code entry, one-time backup codes shown once, disable with proof, and a second step on login that accepts a TOTP code or a backup code (`frontend/app/(marketing)/(auth)/(credentials)/login/page.tsx`)
  - Depends on: the account settings route above.
- [x] Unit and backend-backed browser tests for two-factor: success, invalid code, disable proof, and one-use backup codes
- [x] Compare all app routes and states at 1440x900 in both themes against the design board: identity and truncation, popups, playlist actions, tier selection, imports, gameplay and countdowns, results, admin, and history; fix every difference
- [x] Compare only the landing page on mobile at 390x844 in both themes
- [x] Review the exact Joined-tab copy

## Story 47: Mockup reconciliation

- [x] Update the remaining source artboards and the published canvas to match the requirements approved during story 28's visual pass (account settings, audio check, recheck page), and validate that source and canvas are equal
  - Depends on: the Story 28 visual comparison.

## Story 38: Production observability

- [x] Production Sentry and OpenTelemetry settings are set on both apps; remaining: metrics through a Grafana Alloy container (core's `/actuator/prometheus` needs a login, so expose it on an internal-only management port first), import the dashboard, and add core uptime monitoring
- [x] Verify real metrics, logs, traces, and error delivery; add a credential-gated delivery integration test without secret output

## Game state concurrency and timer fixes

Round transitions run as check-then-act on `round.status` in separate transactions, from STOMP inbound threads and a four-thread `TaskScheduler`, so two triggers can both pass the same check. Branch `fix/game-state-concurrency-and-timers`.

- [x] Serialize every state-changing `GameSessionService` entry point per game session with a pessimistic lock on the `game_sessions` row, taken before any session, player or round state is read, so the last bet or skip and the betting-window timer cannot both reveal and score a round, a bet cannot land after scoring read the bets, and a double lock-in cannot publish twice or schedule two countdowns.
  - Where: `GameSessionService`, `GameSessionRepository`, `RoundRepository`, `PlayerRepository`.
  - Tests: an integration test against real Postgres that races the closing skip against the betting-window timer and asserts the round is scored once with one inserted card, an integration test that a double-clicked lock-in is accepted once, and unit tests that a second lock-in and a bet after scoring are rejected.
- [x] Make a superseded round timer a no-op. The countdown, betting-window and reveal-hold effects carry the deadline they were scheduled for and return unless it still matches the round's stored `lockedInAt`, `bettingWindowEndsAt` or `scoredAt`, so a timer from before a pause cannot fire the phase early after the resume restarts it. Stored timestamps are truncated to microseconds, the precision Postgres keeps, so a value read back compares equal.
  - Tests: unit tests that a countdown, betting-window or reveal-hold timer scheduled before a resume does nothing while the restarted one still runs.
- [x] Tie the active player's turn timeout to the disconnect that started it, comparing the stored `disconnectedAt`, the same way `djDisconnectTimeoutEffect` does, so a player who reconnected and dropped again is not marked Left by the first timer.
  - Tests: unit test that the first disconnect's timer is a no-op after a reconnect and second disconnect.
- [x] Re-check socket presence inside the session lock on disconnect and reconnect, so a page reload whose old socket closes while the new one subscribes cannot leave a connected player marked disconnected.
  - Where: `SessionSessionEventListener`, `GameSessionService.disconnectPlayer` and `reconnectPlayer`.
  - Tests: unit tests that a disconnect is skipped while another socket is registered and a reconnect is skipped once none is.
- [x] Pick the winning bet deterministically when equal release years make several gaps correct: the earliest accepted bet on a correct gap wins. Document it in `GAME_DESIGN.md`.
  - Tests: unit test with two bets on two correct gaps that the earlier bet wins whatever order the repository returns them in.

## Rate limiter and probe follow-ups

- [x] Separate per-endpoint auth rate limit buckets sized for shared networks, keeping brute-force protection (`RateLimitingFilter`).
- [x] Match the decoded, normalized path in `RateLimitingFilter` and `JwtAuthenticationFilter`, with encoded-path tests.
- [x] Point the report and metadata limits at the real routes and methods, and use those routes in the tests.
- [x] Key IPv6 clients on the /64 prefix, expire idle buckets in `RateLimiterRegistry`, and remove the production `resetForTesting` hooks.
- [x] Fail startup when `management.server.port` equals `server.port`, and replace `ManagementPortSecurityTest` with a MockMvc test on both ports.
- [x] Liveness a constant 200, readiness database-only with a five-second cache, no AI call on public paths (`PublicHealthController`).
- [x] Make `RequestPacerTest` independent of scheduler jitter.
- [x] Document the client-address trust assumption behind `server.forward-headers-strategy=native` and how to verify it after deploy (`docs/DEV_SETUP.md`).

## Archived decisions, 2026-11-06

Decisions that were superseded, reversed, dropped, or are purely historical build records. The text is unchanged. Decisions still in force stay in [DECISIONS.md](DECISIONS.md).

### 2026-06 | DJ model for YouTube compliance

Decision: use a DJ role as the architecture for YouTube compliance in online multiplayer. The DJ's device runs playback; other players receive only audio and see only the game UI.

Why: YouTube's IFrame API terms require an embedded player to be visible, unmodified, and not overlaid. In a multiplayer game where everyone has a player, this can't be enforced without breaking gameplay. A DJ model sidesteps this: only one device has any relationship to the player, and that player doesn't guess that round anyway.

Note, 2026-07: the mechanism described here was superseded, see the 2026-07 entry below. The DJ-per-round principle and zero embed on non-DJ devices still stand.

### 2026-06 | Separate submittedYear vs verifiedYear

Decision: store `submittedYear` and `verifiedYear` as separate fields, not a single `releaseYear`.

Why: without this distinction, there's no way to tell whether a year was changed after review, which the verification workflow depends on.

Note, 2026-09: reopened as an undecided question rather than settled fact, see the 2026-09 "Reopen release-year field shape" entry below. The audit-trail reasoning here still stands as one option under consideration, it's no longer the final answer.

### 2026-06 | Flutter deprioritized

Decision: the Flutter app is deprioritized in favor of the web-based game.

Why: playback now happens through a browser tab or the real YouTube app, which works on mobile browsers too, removing the original reason for a dedicated native playback app.

### 2026-07 | Move backend hosting from Fly.io to Azure Container Apps

Decision: migrate both backend services to Azure Container Apps. Database moves to Azure Database for PostgreSQL Flexible Server, pgvector enabled. Frontend stays on Vercel.

Why: Fly.io kept compute running regardless of actual traffic, which doesn't fit a usage pattern that's bursty and mostly idle. Azure Container Apps' Consumption plan scales to zero and charges nothing while idle. AWS Fargate and App Runner both maintain a non-zero baseline cost even at low traffic, reproducing the same problem this migration is meant to fix.

Open item: current Postgres host needs confirming before data migration. See PROJECT_STATE.md.

Note, 2026-09: reversed, see the 2026-09 "Deployment platform reopened" entry below. Azure was chosen without comparing alternatives or setting a cost ceiling first; both the hosting platform and the database platform are undecided again.

### 2026-08 | Sessions are ephemeral, not persistent groups

Decision: a game session is created with an invite link and exists only while it's being played, the same way a Gartic Phone round works. Everyone who joins is a full player. There's no spectating and no joining a session already in progress. Voice and text chat are scoped to the session's lifetime. When the session ends, nothing persists except a downloadable results export.

Why: an earlier idea involved persistent groups, similar to Discord servers, that would stick around between games. Given the actual usage pattern, friends starting a game together and playing it through, that persistence adds storage and complexity without a clear benefit. The simpler model also removes an entire category of open questions about group membership, moderation, and long-term data retention.

Note, 2026-08: superseded by the "Group and game session are separate entities" entry below. Persistent groups came back once chat/voice persistence and replay without a new invite link turned out to matter more than the complexity this entry was trying to avoid.

### 2026-08 | Branching: main, dev, legacy

Decision: three persistent branches. `legacy` is frozen at the current implementation and stays live in production while the new architecture is built. `dev` is the active integration branch, worked on exclusively through pull requests from `feature/*`, `fix/*`, `chore/*`, and `docs/*` branches. `main` is not touched until the new architecture is ready to replace what `legacy` is currently serving.

Why: this keeps the current, working deployment available to actual players throughout the rework, rather than breaking it mid-refactor.

### 2026-08 | Pause MusicBrainz, Wikipedia, and Genius pending an API usage review

Decision: only the YouTube Data API source makes live calls in the metadata pipeline right now. MusicBrainz, Wikipedia, and Genius all return no result until a deliberate review confirms each one's API usage is official, legal, and ethical.

Why: porting the pipeline to the AI microservice (story 6) carried these three integrations over unchanged from the pre-split code, without that review having happened yet. Reviewing all three together, deliberately, is preferred over reviewing them one at a time.

Open item: what each of the three needs, and what the resulting integration looks like for each, is planned as the next thing to work through after story 6.

### 2026-08 | Database split: not for capacity, only for workload shape

Decision: splitting the database across multiple free-tier instances purely to gain storage capacity is rejected. A real split, separating transactional data (users, songs, ratings, OLTP-shaped) from usage-analytics event data (games played, session length, append-heavy and time-series-shaped), stays on the table for a different reason, see story 33 in `PROJECT_STATE.md`.

Why: capacity was the only reason raised for a multi-instance split. Song metadata plus user, playlist, and ratings data is small enough to stay well under a single free-tier instance's limits even at the 100-200 user target scale, checked directly rather than assumed.

### 2026-09 | Deployment platform reopened

Decision: the earlier choice of Azure Container Apps and Azure Database for PostgreSQL is reversed. Deployment platform, both compute and database, is undecided again, deliberately deferred until the app is close to feature-complete locally rather than decided now. Leaving Fly.io for backend hosting stays decided; where it moves to doesn't. Whether to migrate off Supabase at all, and to what, is also undecided; Azure Database for PostgreSQL and Neon have both come up as candidates, neither chosen.

Why: the original Azure decision was made without comparing real alternatives or the whole-deployment cost ceiling now in place (see above). Revisiting once, closer to feature-complete, avoids re-deciding hosting multiple times as the app's actual resource needs become clearer.

### 2026-09 | Reopen release-year field shape, defer artist modeling entirely

Decision: whether release year is `submittedYear` plus `verifiedYear` (preserves the original submission after a correction) or one mutable field plus `verificationStatus` (simpler) is reopened as undecided. Separately, how a song with multiple or featured artists is stored and guessed, today's schema assumes a single `artist` string, is new, undecided scope: whether storage is an array, whether every featured artist must be guessed correctly, and what the guess-box UI looks like for more than one artist are all open.

Why: the year-field question was settled without weighing the two options against each other explicitly. The artist question was never considered at all in the original schema design, surfaced only once a real "feat." credit was worked through concretely.

### 2026-09 | Drop stories 29 and 31, no viable audio-feature source

Decision: story 29 (content-based recommender using audio features like tempo, energy, valence) and story 31 (similar-songs feature) are both dropped, not left open.

Why: researched directly rather than assumed. AcousticBrainz, the obvious free source, shut down its live API and submission pipeline in February 2022; only a frozen 2022 dataset remains, with coverage skewed toward mainstream music already analyzed before the shutdown, the opposite of the niche and underground coverage this project prioritizes. Self-hosting Essentia (the toolkit AcousticBrainz itself used) works on any song but needs the actual audio file, and the only way to get that for a YouTube-sourced song is unofficial downloading, which violates the project's non-negotiable official-APIs-only rule and the DJ-link-out architecture built specifically to avoid touching YouTube's media stream. Paid catalog APIs are real ongoing cost for a nice-to-have feature and still don't solve the niche-track coverage gap. Story 31's only version worth building, audio-based similarity, depends on the same missing data; its fallback (text-embedding similarity over artist/title) was explicitly rejected as not a real substitute, it mostly catches same-artist or similarly-worded matches, not "sounds like."

### 2026-09 | Per-user game history, reopened and reversed

Decision: a per-user game history page is added (story 34), reading compact per-game summaries (group, players, win/loss, cards won, final score) from the separate analytics store (story 33). The transactional `GameSession`/`Round`/`Guess` rows still purge exactly as story 10 specifies; the history page reads only from the analytics store, never from session state that no longer exists.

Why: an earlier planning session explicitly decided against a persistent per-user game-history tab, staying purge-only to match the ephemeral session framing, but that decision was only ever said in conversation, never written into this log or any doc. Revisited once story 33's separate analytics store made it effectively free: the store already needs to exist for usage stats, and a compact game summary costs nothing extra to retain there, without touching the core session model's ephemerality at all.

### 2026-09 | Story 30 redefined: difficulty-tuned session generation, absorbs story 21

Decision: story 30 changes from a generic "collaborative filtering recommendations" placeholder into a concrete feature: generating a game session's card set on the spot, scored to a chosen difficulty (easy/medium/hard) for the group's actual players, instead of only playing from an admin-picked playlist. Absorbs story 21's card-assembly mechanics rather than keeping two stories doing adjacent things; difficulty becomes one more selection criterion alongside theme. Built in two tiers: a per-song aggregate correct-guess-rate score that works immediately and covers first-time players, and a personalized collaborative-filtering layer on top that only ships once it demonstrably beats that aggregate baseline. Group-level scoring for easy mode uses the group's lowest individual predicted score, not an average, so the least experienced player is protected rather than averaged away; hard mode uses a plain average, since it's opt-in.

Why: the original framing, "recommend songs a user might like," doesn't fit how the game actually works, players don't browse and pick songs individually. Reframed around what collaborative filtering can genuinely predict here: whether a given player would get a given song right, which directly powers something the game already wants, curated playlists tuned to a group's skill, rather than an abstract recommendation feature with no clear place to surface it. The personalized-vs-baseline comparison also gives the retraining pipeline a real signal to act on (the model degrading relative to the simple baseline) instead of a fixed schedule with no actual quality check behind it.

### 2026-09 | Story 21 folded into story 30, not just cross-referenced

Decision: story 21's tasks (theme-based catalog search, genre/popularity fields, metadata-pipeline gap-filling, the review UI) move into story 30's task list directly. Story 21's row in `PROJECT_STATE.md` points to story 30 instead of carrying its own tasks.

Why: both stories generate a game session's card set, one from a theme, one from a difficulty tier; keeping them as two separate stories with two separate generation endpoints would mean building the same underlying mechanism twice instead of once with two combinable selection criteria.

### 2026-09 | Rate-limit contention: on-the-spot traffic always preempts the admin backlog

Decision: the admin catalog-seeding backlog drain and on-the-spot user requests (including playlist imports) share the same external rate-limit budgets, MusicBrainz, Discogs, Wikidata, and Wikipedia all come from the same outbound IP. On-the-spot traffic is always high priority; the backlog drain pauses while any on-the-spot traffic is active and resumes once it's clear, rather than the two paths contending for the same budget in real time. Every song the fast tier answers provisionally gets re-added to the admin backlog afterward, to be resolved properly through the patient pipeline at low priority like everything else already in that queue.

Why: this was surfaced, not resolved, when story 40 was first drafted; "on-the-spot always wins on priority" was already decided for queue ordering, but nothing defined what that meant for the two paths' shared external rate-limit budgets specifically. A pause-and-resume design avoids building real-time token-bucket arbitration between two internal consumers of the same external ceiling, and fits the two-tier pipeline's own shape: the backlog drain has no latency pressure of its own, so yielding to on-the-spot traffic costs it nothing but time.

### 2026-09 | Story 32 dropped: redundant with the verification pipeline

Decision: story 32 (a scheduled, periodic LLM-as-judge pass over the whole catalog flagging likely duplicate or mislabeled songs) is dropped, not deferred.

Why: every song already gets verified on submission through story 18's pipeline, and a fast-tier answer gets re-verified through the patient tier afterward. A separate scheduled audit pass over the whole catalog duplicates that coverage. A manual, admin-triggered version, run on demand rather than on a schedule, isn't ruled out, but isn't a defined feature.

### 2026-09 | YouTube Developer Policies read directly for story 35; a related metadataRaw constraint surfaced

Decision: story 35 (the public ground-truth data API) is confirmed clear to ship as designed. Separately, any raw YouTube API Data (a video's title, description, channel name, view counts) that ends up persisted in `metadataRaw` needs its own delete-or-refresh cycle within 30 calendar days; it can't be kept indefinitely as-is.

Why: read YouTube's actual Developer Policies directly rather than a summary. Section III.E.4.h prohibits substituting or deriving new metrics from YouTube's own numeric/engagement data, its own example is entirely about view and like counts, it says nothing about publishing an independently-sourced fact (artist, title, release year, all CC0 from MusicBrainz/Discogs/Wikidata) merely because a video's title or channel name was used as a lookup key to find it. Section III.E.4.c/d separately requires non-authorized API Data to be deleted or refreshed within 30 calendar days of storage, a real constraint on `metadataRaw`'s shape that wasn't on record before this read, unrelated to story 35's own data, which was never sourced from YouTube API Data in the first place.

### 2026-09 | Story 39 ships group settings persistence without the real-time broadcast; voice and chat stay presence-only or entirely deferred

Decision: story 39 builds `Group` and `Member` fully, including the admin-only settings update endpoint, but three pieces of its original task list don't ship complete, each already scoped to a story ROADMAP.md sequences right after this one.

Settings changes (playlist(s), DJ mode, win-condition card count) persist correctly through `GroupService.updateGroupSettings`, a single method left clean for story 11 to call from its WebSocket handler or publish an event from. Nothing pushes the update to other members yet, since story 11 (real-time sync over WebSocket) doesn't exist in this codebase and is the very next batch after this one; ROADMAP.md's Phase 1 note already calls out building story 11 alongside stories 10 and 39 for exactly this reason.

Voice gets a plain `isInVoice` presence flag on `Member` and join/leave-voice endpoints that flip it, nothing more. The actual WebRTC mesh and signaling belong to story 12, which is blocked on stories 11 and 39 both shipping and owns that mechanism on its own terms.

Chat isn't built at all: no `ChatMessage` entity, no send/receive/persistence endpoint. Story 13 owns group-scoped text chat outright and is also blocked on stories 11 and 39. `Group` keeps a normal `Long` primary key, which is all story 13 needs to attach messages to it later.

Why: building real-time broadcast, WebRTC signaling, or message persistence into story 39 would duplicate work story 11, 12, and 13 already own, ahead of the WebSocket layer all three actually depend on. Shipping the group/member model and its REST surface now, with clean extension points for the deferred pieces, unblocks those later stories without guessing at a transport layer that doesn't exist yet.

### 2026-09 | Story 46 migration: owner selection for pre-existing playlists

Decision: the story 46 migration assigns each pre-existing playlist's owner as the lowest user id among its `user_playlists` members, its earliest-created account. A playlist that held songs but never had a `user_playlists` row of its own falls back further: the contributor of its oldest song becomes both owner and sole member, since a song's `added_by` is always a real account and nothing else ties such a playlist to a user at all. A playlist matching neither case, no members and no songs, is dropped by the migration; the application never leaves a playlist in that state outside of migration, since the last member leaving already deletes it.

Why: no creation timestamp exists on `Playlist` to read an actual creator from, so a deterministic stand-in was needed. Lowest user id approximates "earliest account, most likely the creator" without adding a real audit trail this story doesn't otherwise need. The song-contributor fallback exists because real data can apparently include a playlist with songs but no matching `user_playlists` row (this surfaced in the migration test suite's existing fixtures), and every playlist needs a determinable owner coming out of this migration, not just the common case.

Note, 2026-09: reversed, see the 2026-09 "Story 46 migration reversed" entry below. Pre-existing playlists and songs are cleared outright instead of having an owner guessed for them.

### 2026-09 | Story 46: the playlist owner can't leave while other members remain

Decision: leaving a playlist you own is only allowed once you're its last remaining member, in which case leaving deletes the playlist exactly as it already did before this story. While other members are still on the playlist, the owner's leave attempt is rejected; kicking or banning every other member first, or waiting for them to leave, clears the way.

Why: the owner is the sole source of every owner-only action, including managing membership itself. An owner leaving mid-playlist would strand the remaining members with no one able to change grants, kick, ban, or otherwise administer it, and this story doesn't introduce an ownership-transfer mechanism to hand that authority off cleanly first.

Note, 2026-09: reversed, see the 2026-09 "Owner leave and ownership transfer" entry below. The owner can leave at any time; leadership passes automatically instead of being blocked.

### 2026-09 | Song deletion once a song isn't playlist-exclusive: unlink first, delete only when orphaned everywhere

Decision: story 15 replaces `Song`'s singular `@ManyToOne playlist` with a `song_playlists` join table, so a song can belong to more than one playlist. Removing a song from a playlist now only unlinks that one join row. The song row itself is only deleted outright once that removal leaves it with zero remaining playlists.

Why: there's no catalog view today that can reach a song with no playlist at all, so leaving one behind as a fully orphaned, unreachable row is worse than deleting it. But a straight delete on every removal, the old behavior when a song could only ever have one playlist, would silently break the song for every other playlist it's still linked to once story 45's cross-playlist copy exists. Checking for zero remaining playlists before deleting gets both: no dangling rows, and no destructive surprise for a shared song.

Note, 2026-09: reversed, see the 2026-09 "Song deletion reversed" entry below. A song is a standalone catalog entity, independent of any playlist it belongs to; it is never deleted as a side effect of removing it from a playlist, including its last one.

### 2026-09 | Story 46 migration reversed: pre-existing playlists and songs are cleared, not assigned a guessed owner

Decision: the story 46 migration no longer tries to determine an owner for any pre-existing playlist. Every existing playlist and song is deleted outright (along with their join and tag rows), `user_playlists` is still dropped the same as before. `users` is untouched.

Why: nothing in the pre-story-46 schema names a real creator, so any owner the migration picks is a guess, not a fact. Guessing an owner from `user_playlists` row order stands on data that was never meant to carry that meaning. Clearing the catalog instead of migrating it forward on a guess keeps the owner column's data honest from the first row it's ever set on.

### 2026-09 | CLAUDE.md's content moves to AGENTS.md, the cross-tool convention

Decision: the project's conventions (stack, commands, non-negotiable rules, writing style, code conventions, git workflow, task gate) move from `CLAUDE.md` into a new root `AGENTS.md`. `CLAUDE.md` becomes a short pointer to it. `.kiro/steering/agents-md.md` (always-included) and `.cursor/rules/agents-md.mdc` (`alwaysApply: true`) each inline `AGENTS.md`'s content via their own tool's live file-reference syntax, rather than copying it, so there's one file to keep current.

Why: this project is worked on with more than one agentic coding tool, and `CLAUDE.md` is a Claude-Code-specific filename nothing else reads. AGENTS.md is the convention Codex, Cursor, Kiro, and Claude Code itself all read natively; keeping every convention in the one file both Codex and Kiro's baseline support already cover, plus a live-referenced pointer for Kiro and Cursor's own scoped-rule systems, avoids maintaining the same rules in three or four places that drift out of sync with each other.

### 2026-09 | Three readiness tiers replace an undifferentiated batch plan: Local, Beta, Finished

Decision: `ROADMAP.md` now names three milestones above its phase breakdown. Local is Phase 0, Phase 1, and Phase 2, plus story 47 (naming consistency) and story 22 (test coverage), both moved to run last within Phase 2, in that order; it's playable by the project owner alone or with one other person over a locally opened port, no real deployment target needed. Beta adds story 7 and story 8, hosting and database migration, actually decided and executed, and covers deploying for real and demo matches with friends and colleagues. Finished is Phase 3 alone, the lowest priority, since neither of its stories blocks Local or Beta. Story 22 no longer runs partway through Phase 1; its existing partial implementation (batch 18, PR #85) is dropped rather than carried forward, since redoing it once Local's actual feature surface is finished is less work than maintaining partial coverage through every story that lands between now and then. Story 28's design phase is confirmed done, all 53 screens (auth, playlist management, song review, import, gameplay, plus the landing page, both themes) already exist in `docs/design/hittiguess-design.html`; only its implementation phase remains, staying in Phase 2 where it already was.

Why: the project owner's own test cycle only needs three tiers, not phase numbers, to reason about: can they play it, can other people play it, is it done. Test coverage written mid-build gets rewritten every time the surface it covers changes, story 27's rate limiter and story 37's `DELETE /me` fix both landed real behavior changes after batch 18's tests were written against the pre-fix code. Writing it once, last, against a settled Local feature set costs less than maintaining it continuously through stories that haven't shipped yet. The design canvas predates this decision only in the sense that nobody had gone back to check it against `TASKS.md`'s stale unchecked boxes; the actual mockup work was already complete.

### 2026-09 | Documentation consistency pass after story 38 (observability) merged

Decision: after PR #81 (story 38) merged, a full pass across `PROJECT_STATE.md`, `TASKS.md`, `ROADMAP.md`, and `ARCHITECTURE.md` found and fixed several pieces of drift unrelated to story 38 itself, caught while checking it. First, a real story-ID collision: `ARCHIVE.md` already had an archived "Story 47" (replacing `SongTag` with a genre field and adding real paper-size export), while `PROJECT_STATE.md`/`TASKS.md`/`ROADMAP.md` separately used ID 47 for a newer "naming consistency" story introduced by the roadmap-restructuring PR. The naming-consistency story is renumbered to 49 (the next free ID) rather than disturbing the already-shipped, already-archived genre story. Second, `ROADMAP.md`'s batch-plan checklist had batches 12, 13, 15, 16, 17, and 19 (stories 33, 27, 37, 36, 44, and 42/43) still unchecked despite each one's PR having merged into `dev` long before story 38's; batch 14 (story 38) is checked too, since the checklist tracks a batch's PR merging, not the underlying story reaching `Implemented`, and PR #81 has merged even though story 38 itself deliberately stays `Ready`. Third, story 39 (Group)'s `PROJECT_STATE.md` row still read bare "Ready" despite its backend being fully built on `feature/group`, the same deferred-frontend-tasks shape stories 10 and 11 already carry as "Implemented" with a caveat; promoted to match. Fourth, `ARCHITECTURE.md`'s "What's built"/"Not yet built" summary was badly stale, still describing Discogs, pgvector dedup, the playlist/song relational fix, rate limiting, and song search by link/keyword as unbuilt when all had already shipped; rewritten against the current `PROJECT_STATE.md`/`ARCHIVE.md` state.

Why: `TASKS.md` is what work actually happens from and `PROJECT_STATE.md` is the backlog's source of truth, so a stale or colliding story ID risks a future session picking up the wrong story's context under a shared number, and a stale `ARCHITECTURE.md` summary risks re-litigating or re-building something that's already done. None of this was caused by story 38's own changes; it surfaced only because reviewing story 38's doc updates prompted a full cross-file check rather than a narrow one.

### 2026-09 | Two earlier open items resolved: verified-promotion criteria and build-into-microservice

Decision: two open items left hanging in earlier entries are now resolved, recorded here rather than by editing those entries.

The 2026-08 "Community verification through reports, not thumbs up or down" entry closed with "what promotes a reported or newly submitted song to fully verified is not yet decided." That is decided and built: story 18's lock rule promotes a song to `VERIFIED` only on exact agreement among MusicBrainz, Discogs, and Wikidata, with no LLM call; anything short of that lands at `NEEDS_REVIEW` through Wikipedia extraction and four-source reconciliation, and a total no-answer at `MANUAL_ENTRY`. The rule and its tiers were fixed in the 2026-09 "Metadata pipeline final shape" and "Verification schema" entries and shipped to `dev` in batch 20 (`feature/verification-promotion`).

The 2026-09 "Metadata pipeline final shape: two-tier lock-or-LLM" entry closed with an open item asking "whether any of this gets built into the real AI microservice versus staying validated-but-unbuilt in the spike." That is decided and built: the 2026-09 "Story 20 greenlit" entry committed to building the validated pipeline into the real microservice, and it shipped to `dev` across batches 20 (verification pipeline, story 18), 21 (catalog seeding and bulk import, story 40), 22 (content safety, story 41), and 23 (parallelized fetches, story 24). The pipeline now runs in `ai/app/metadata/`, not only in `ai/spikes/`.

Why: both items were phrased as still-open in entries this log never revisited, so a reader reaching them has no signal that the question closed. Recording the resolution as its own append-only entry, pointing back to the entries it settles, keeps the log honest without editing past text.

### 2026-09 | ROADMAP.md's batch plan retargeted to story 28's screen clusters

Decision: `ROADMAP.md`'s "Batch plan" section, originally one story per PR sequencing Phase 1 and Phase 2, is replaced rather than removed outright or left as a stale checklist. Nearly every story it sequenced has since shipped, several out of the order it originally picked, through branches it never named, so the old list no longer describes how to reach for the next unit of work. The only piece of genuinely sequential work left toward Local is story 28's implementation phase, so the new batch plan sequences that instead, split into the same screen clusters `docs/design/hittiguess-design.html` and `FRONTEND_CONTENT.md` already group its 53 mockups into (existing pages, planned playlist screens, song review and search, admin views, gameplay screens, and a final cross-cutting batch for the component/token boundary and accessibility pass).

Why: a batch plan earns its place by giving a session a starting point without re-deriving one; a plan describing finished work no longer does that, and deleting the section entirely would lose a genuinely useful pattern, one ordered PR-sized list, for the one sequential stretch of work that remains. Story 28 is that stretch: its own tasks in `TASKS.md` are just two broad implementation bullets with no PR-sized breakdown, so retargeting the batch plan section is where that breakdown belongs, grouped by the same screen categories the design and content docs already use rather than inventing a new taxonomy.

### 2026-10 | Beta uses Azure Container Apps with Supabase, then moves to Hetzner if sustained cost requires it

Decision: Beta deploys the Next.js frontend on Vercel, the Spring core and FastAPI AI service as separate Azure Container Apps in one Consumption environment, and data in two new Supabase projects. The transactional Postgres+pgvector project is shared by both backend services. The separate analytics Postgres project is used only by the Spring core. The core app has external HTTPS and WebSocket ingress, while the AI app has internal-only ingress. The core app remains at one replica until the realtime broker and process-local session state are externalized. Azure resource limits, game-admission limits, budget alerts, and a shutdown workflow protect the whole-deployment ceiling of roughly $20 per month. If sustained Azure use exceeds that ceiling, the same two container images and reverse proxy move to one fixed-price Hetzner server. Vercel and both Supabase projects stay in place.

Why: Azure Container Apps supplies the public cloud deployment, container operations, managed HTTPS, internal service networking, revision workflow, and observability integration wanted for Beta. The game has a small expected user base, direct peer-to-peer media, and a realtime core that cannot yet scale horizontally. A fixed-price Hetzner server is therefore the cost-control path once steady WebSocket activity removes the benefit of scale-to-zero pricing. Keeping Vercel and Supabase unchanged makes that future migration a deployment change rather than a data or frontend migration.

### 2026-10-17 | Players whose browser cannot capture audio are skipped as DJ

Decision: a player whose browser cannot share audio, in practice Firefox and Safari, is skipped when the DJ rotation picks the next DJ. They still join the group, use voice chat, and guess every round, and they see a short notice explaining why they are not a DJ. The client reports its capability when the player joins.

Why: a DJ without audio capture plays the song only through their own speakers, so nobody else can hear it in a remote game. Skipping them keeps every round playable without blocking those browsers from the rest of the game.

### 2026-10-18 | Firefox and Safari may try to share audio for now

Decision: desktop Firefox and Safari players get the share prompt again, and every attempt is logged, until real tests show whether they can capture audio. The earlier skip rule stays in the code behind one flag.

Why: the earlier skip was based on documentation, not on a test in those browsers.

### 2026-10-19 | The Fly.io deployment is gone

Decision: the Fly.io backend app is deleted and its configuration file, `backend/fly.toml`, is removed from the repository. Azure Container Apps is the only backend host.

Why: production moved to Azure and the Fly app only kept an always-on machine billing. The 2026-07 decision to move off Fly.io stays in this file as history.

### 2026-10-31 | API client regeneration for audio check and recheck candidate types

Decision: the generated frontend API client, models, and Zod schemas are regenerated using Orval against the running backend's OpenAPI endpoint (`/v3/api-docs`). Hand-written definitions for audio check endpoints, share statuses, and recheck candidates are replaced by the generated definitions.

Why: manual client edits introduced during recent audio check and whole-catalog recheck tasks lacked automated schema synchronization. Regenerating against the live backend ensures types and endpoint hooks precisely match the server's OpenAPI specification without behavioral drift.

### 2026-10-31 | Light mockup for admin song recheck

Decision: `AdminSongRecheckLight.dc.html` provides the light-theme Catppuccin Latte mockup for `/admin/songs/recheck`, covering the month list, sticky action bar, confirmation dialog, and result toast. The artboard is placed alongside `AdminSongRecheckDark.dc.html` in `canvas.json` and embedded in `hittiguess-design.html`.

Why: all admin console screens require dark and light mockups in the design canvas to define layout, spacing, and styling in both themes.

### 2026-10-31 | Joined-tab copy and library filter feedback

Decision: the Joined tab in `frontend/app/(app)/playlists/page.tsx` renders the "Join playlist" end tile as designed in `YourPlaylistsJoinedDark.dc.html` and `YourPlaylistsJoinedLight.dc.html`, and provides distinct empty-state messages for empty search queries and empty library filters.

Why: the playlist library requires distinct feedback when a filter has no items versus when a search query yields no matches. Maintaining the clean "Join playlist" card keeps the Joined tab consistent with the Owned and Saved end tiles without visual clutter.

### 2026-10-31 | Desktop 1440x900 theme and mockup audit reconciliation

Decision: all primary application routes and states at 1440x900 in both dark (Catppuccin Mocha) and light (Catppuccin Latte) themes conform to the design board specifications, including user identity and truncation rules, popup placement and dismiss behavior, playlist action menus, difficulty tier and custom playlist selection, playlist import flows, gameplay phase countdowns and lock-ins, results podium and export actions, admin consoles and review drawers, and game history views. The Explore playlist card container radius aligns to `rounded-2xl` (16px) matching the library card standard.

Why: maintaining visual consistency across themes and screens prevents styling regressions and ensures that interactive dialogs, status badges, and layout anchors match the approved design board across desktop viewports.

### 2026-10-31 | Mobile landing page 390x844 responsive comparison

Decision: the landing page responsive layout at 390x844 conforms to `LandingMobileDark.dc.html` and `LandingMobileLight.dc.html` across both themes, verifying hero typography and card deck tilts, the mobile SVG winding path for round steps, section highlight offsets and backdrop containers, full-width call-to-action buttons, and mobile footer link labels.

Why: the marketing landing page is the only view with a dedicated mobile design artboard in the design specification. Confirming exact 390x844 breakpoint behavior in both light and dark palettes ensures mobile visitors experience the intended visual presentation before entering the app.

### 2026-10-31 | Mockup reconciliation and published canvas validation

Decision: all 145 source artboard documents and `canvas.json` in `docs/design/source` are embedded with exact equality into `docs/design/hittiguess-design.html`, incorporating account settings (`AccountSettingsDark.dc.html`, `AccountSettingsLight.dc.html`), audio check (`AudioCheckDark.dc.html`, `AudioCheckLight.dc.html`), admin song recheck (`AdminSongRecheckDark.dc.html`, `AdminSongRecheckLight.dc.html`), and all library, lobby, and session artboards without drift.

Why: maintaining complete parity between standalone source artboards and the published single-file design canvas guarantees that design reviews, mockup references, and visual test fixtures inspect identical markup and layout structure.

### 2026-10-31 | Production database inspection, service boundaries, and idle wake verification

Decision: production database histories, schema integrity, TLS settings, and service boundaries are audited and verified against both Neon projects. The core transactional database has applied 53 migrations (V1 to V53) with zero failed records. The pgvector extension (version 0.8.6) and HNSW cosine index `songs_embedding_hnsw_idx` on `songs` are verified active. The analytics database has applied 2 migrations (V1 and V2) matching repository definitions with zero drift. Both databases enforce TLS connections with `sslmode=require`. Service boundaries isolate the analytics database exclusively to the core service; the AI container app holds database credentials solely for the transactional database and has no network access or secrets for analytics. The frontend client holds no database credentials. First-request connection and query latency after Neon idle compute suspend was measured at 0.256 seconds; HikariCP's default 30-second connection acquisition timeout accommodates cold wake-ups without request timeouts or configuration changes. Inspection script `scripts/inspect_databases.py` and unit test `scripts/test_inspect_databases.py` provide ongoing auditability.

Why: validating schema migration records, extension states, and network boundaries confirms that production data stores operate in accordance with documented architectural contracts. Verifying that Neon's serverless compute wake time remains well under HikariCP's connection timeout ensures cold starts do not drop user requests.

### 2026-10-31 | Shared public footer and public route registration

Decision: a reusable public footer component `PublicFooter` (`frontend/components/public-footer.tsx` and `public-footer.css`) is created to unify public navigation across the landing page, legal documents, credits, about, and contact pages. It replaces the plain-text spans formerly in `LandingPage` with working routes for Privacy Policy (`/privacy`), Terms of Service (`/terms`), Copyright (`/copyright`), Credits and Licences (`/credits`), About (`/about`), Contact (`/contact`), and GitHub (`https://github.com/dariusturcu22/hittiguess`). External links enforce `target="_blank"` and `rel="noopener noreferrer"`. The routing proxy in `frontend/proxy.ts` is updated to include `/privacy`, `/terms`, `/copyright`, `/credits`, `/about`, `/contact`, and `/legal` in `PUBLIC_ROUTES`, allowing unauthenticated visitors to navigate to public and legal informational pages without being redirected to `/login`. Comprehensive unit tests in `public-footer.test.tsx`, `proxy.test.ts`, and `page.test.tsx` verify link targets, route accessibility without an active session, and responsive rendering.

Why: legal disclosures, about information, and community resources must be publicly reachable from all marketing and informational surfaces without requiring an account. Extracting a shared footer component ensures visual consistency and eliminates duplicate navigation markup across future public routes.

### 2026-10-31 | Public about page implementation

Decision: a public informational page is added at `/about` (`frontend/app/(marketing)/about/page.tsx`) and linked from the shared public footer. The page explains the core premise of hittiguess as a Hitster-inspired multiplayer music trivia game designed for friend groups. It details how a round works in four concise sentences covering YouTube playback without title revelation, timeline card placement, token wagering by other players, and year revelation with scoring. It confirms that the project is completely free, open source under the MIT licence, operated with zero advertisements, and built with zero third-party tracking scripts or profiling cookies. Authorship is attributed to Darius Turcu and open-source contributors on GitHub. Automated unit tests in `about/page.test.tsx` verify the presence of all required explanations, the four-sentence round rules, author attribution, and shared public footer integration.

Why: visitors and players need a concise, transparent overview of the game mechanics, community philosophy, non-commercial status, and privacy standards before signing up or joining a session.

### 2026-10-31 | Unified 404 and application error pages with Sentry reporting

Decision: dedicated 404 and error boundaries are implemented across the Next.js frontend via `frontend/app/not-found.tsx`, `frontend/app/error.tsx`, and `frontend/app/global-error.tsx`. All three templates are styled using existing design tokens (`bg-background`, `bg-card`, `border-border`, `text-primary`, `text-destructive`) and support light and dark themes through the design token CSS variables. Each template provides clear user-facing messaging, action buttons to return home (`/`) or navigate to sign-in (`/login`), and retry actions (`reset()`) for recoverable render faults. The root `global-error.tsx` defines its own HTML structure and reports critical exceptions directly to Sentry using `Sentry.captureException(error)`. Comprehensive unit and error boundary tests in `not-found.test.tsx`, `error.test.tsx`, `global-error.test.tsx`, and `error-boundaries.test.tsx` verify that unknown routes render the 404 view, thrown component render errors render the interactive error boundary, and unhandled errors report to Sentry.

Why: broken URLs and runtime render exceptions must degrade gracefully to branded, theme-consistent interfaces rather than default browser error pages or raw stack traces. Automatic exception reporting to Sentry ensures immediate developer visibility into production client errors.

### 2026-11-01 | Open Graph and Twitter card preview images

Decision: social share previews and rich embed cards are implemented for root routes and invite join links. Dynamic 1200x630 pixel images are generated using Next.js `ImageResponse` via `frontend/app/opengraph-image.tsx`, `frontend/app/twitter-image.tsx`, `frontend/app/(join)/opengraph-image.tsx`, and `frontend/app/(join)/twitter-image.tsx`. The primary site share image displays the hittiguess waveform logo, branding, and core tagline ('Hear the song. Guess the year. Build your timeline with friends.'). Invite links (`/playlists/join/[inviteCode]` and `/groups/join/[inviteCode]`) receive a generic preview inviting players to participate without leaking private room identifiers or playlist contents. In addition, brand vector and raster assets from `logo-export/` are imported to `frontend/public/brand/` for permanent repository availability. Root and join layouts export matching `openGraph` and `twitter` metadata. Unit tests in `share-images.test.ts` verify the dimensions, content types, and metadata properties.

Why: social messaging platforms and link expanders require 1200x630 Open Graph and Twitter Card images to display rich previews. Providing generic previews on invitation routes preserves game session privacy while delivering clear context to invite recipients.

### 2026-11-01 | Web app manifest and progressive web application icons

Decision: a web application manifest is implemented at `frontend/app/manifest.ts`, defining application identity ('hittiguess'), display mode ('standalone'), light theme color (`#eff1f5`), dark background color (`#181825`), and standard 192x192 and 512x512 icons, including maskable icon configurations for mobile launchers. Source icon assets from `logo-export/` are processed and placed in `frontend/public/` (`icon-192.png`, `icon-512.png`, `icon-maskable-192.png`, `icon-maskable-512.png`) and mirrored in `frontend/public/brand/`. The existing SVG favicon (`icon.svg`) uses media queries (`prefers-color-scheme`) to dynamically display high-contrast green (`#499f36`) on light browser chrome and pastel green (`#a6e3a1`) on dark browser chrome. Automated tests in `manifest-and-icons.test.ts` verify manifest configuration, icon binary file existence and dimensions, and SVG media query support.

Why: progressive web application installation and browser home screen shortcuts require compliant web app manifests and multi-resolution maskable icon assets to avoid clipping across diverse operating systems and display densities.

## Story 52: Live playtest fixes

A Chrome and Firefox playtest on the production site found that DJ audio never reached the other players, a player cannot leave a running session, and several voice and layout problems. Voice chat, playlists, and song adding worked.

DJ audio (the most important batch):

- [x] Confirm in a two-Chrome production run that the DJ's shared audio reaches the other players (the third playtest found audio working end to end)
- [x] Share once per match: a DJ who has not yet shared is asked for the screen share with system audio first, and only then does the Open on YouTube button appear; the share stays alive for the rest of the match, so later rounds do not ask again
- [x] Share the DJ's audio only during that player's own DJ turn: outside it the captured audio is not mixed into the voice stream and nobody receives it, and the audio stops when the DJ locks in; only the current DJ's audio is sent to the other players, never to the DJ; unit tests for the gating
- [x] Detect browsers that cannot capture audio (Firefox, Safari), report the capability to the server when a player joins, and skip those players in DJ rotation; they still play and guess, and see a short notice explaining why; a rotation with no capable player shows the group a clear message; unit and backend integration tests
- [x] Open the YouTube link in a new tab of the same browser window, not a popup window
- [x] The card's sound wave moves for every player from the DJ's audio and ignores voice chat; the DJ's own wave follows the shared audio

Leaving and ending:

- [x] A player can leave a running session while the game continues without them: Leave game also leaves the group, because a member of a locked group is sent back into its game
- [x] The voice indicator shows a player in voice only after they joined; find and fix the state that marks a player as in voice without joining; unit test
- [x] A player whose tab closed or whose connection dropped is removed from voice after 2 minutes; backend scheduler and integration test

Voice controls:

- [x] Volume sliders for the microphone and the speaker next to the device pickers; the microphone level meter and the speaker test tone already existed

Visual:

- [x] Card colors that are too dark on the dark theme get a readable variant; check every song color
- [x] Investigated the `wss://api.hittiguess.com/ws` closed-before-established message: it appears when a page unmounts its socket while connecting and needs no change

## Agent setup and release audit

- [x] Run the dev scripts and frontend tests on macOS
  - Where: `Makefile`, `scripts/dev.sh`, `scripts/use-project-java.sh`, `frontend/vitest.config.ts`, `docs/DEV_SETUP.md`.
  - Done when: `make dev` starts all services on macOS with JDK 25, and stopping it also stops the child processes.
  - Tests: the frontend Vitest suite passes on a Node version with a built-in `localStorage`, and `bash -n scripts/dev.sh` passes.
- [x] Set the working rules for agents
  - Where: `CLAUDE.md`, `AGENTS.md`.
  - Done when: `CLAUDE.md` loads `AGENTS.md` through an `@AGENTS.md` import and no longer says that Claude Code reads it without one; `AGENTS.md` states how agents work with the owner and stays under 24,000 bytes.
  - Tests: a new Claude Code session in the repository lists `AGENTS.md` among its loaded instructions.
- [x] Set up the local handoff between Claude and Antigravity
  - Where: the untracked `.handoff/` folder, described in `.handoff/README.md`.
  - Tests: tests for the handoff tooling, covering a handoff in each direction.
- [x] Install the agent skills the owner has approved
  - Tests: each installed skill appears in the agent's skill list and loads.
- [x] Add an app verification skill that starts the app and checks a change in the running app
  - Tests: one run of the skill against the local stack.
- [x] Release audit: architecture
- [x] Release audit: security
- [x] Release audit: bugs, including the rate limit hit at game start
- [x] Release audit: UI at desktop and phone widths
- [x] Write the release audit findings as tasks in this file
  - Done when: each finding has a task with its location, a done condition and its tests; each bug task lists a test that reproduces the bug.
  - Depends on: the four release audit tasks above.

## Original wording of shortened decisions (2026-12-15)

## 2026-07 | DJ model refined: link out to the real YouTube instead of embedding

Decision: stop embedding the YouTube player entirely. The DJ is sent to the real YouTube page, a new browser tab, for remote sessions, or the real YouTube app for in-person sessions. Physical cards encode the YouTube URL directly in the QR code.

Why: an earlier prototype hid the iframe and blocked ads, a direct violation of YouTube's developer policies. This exposure doesn't shrink just because the audience stays small or grows without active marketing. It depends on what the software does, not on audience size. The fix is architectural: a plain outbound link to YouTube's own page or app is not an embedded player at all, so the rules governing embedded players don't apply. This holds regardless of user count.

Trade-off accepted: no programmatic access to the playback state on a page we don't control, so round reveal is a manual trigger instead of automatic. Ads always play, unmodified.

Supersedes: the 2026-06 DJ model entry, mechanism only. The underlying DJ-per-round principle is unchanged.

---

## 2026-07 | Split the backend: Spring Boot core, Python/FastAPI AI microservice

Decision: split the backend into two services. Spring Boot keeps auth, CRUD, game session, and WebSocket. A Python/FastAPI service takes over the metadata pipeline, LLM synthesis, and embeddings. Spring AI is removed from the Java side.

Why: Python has a stronger, faster-moving ecosystem for LLM and embeddings work than the Java equivalent. The metadata pipeline was already a distinct component; this gives it its own process and dependency footprint, separate from the core app's CRUD and auth concerns.

Why not a full rewrite to Python instead: the existing Spring Boot auth and CRUD layer already works. Rewriting it would discard working infrastructure for no functional gain.

Implementation notes: the core service calls the AI microservice over an internal endpoint, not publicly exposed. The core service owns all migrations; the AI microservice never alters schema. Both services run in the same Azure Container Apps environment.

---

## 2026-08 | Community verification through reports, not thumbs up or down

Decision: replace the earlier thumbs-up/thumbs-down concept with a report flow: a report button, a free-text message, a field for the year the reporter believes is correct, and separate fields for one or more sources.

Why: a simple up or down vote trusts the crowd without capturing any actual information behind the disagreement. Separate structured fields, year and sources, give an admin or a future automated process something concrete to act on, instead of an unexplained vote count.

Open item: what promotes a reported or newly submitted song to fully verified is not yet decided.

---

## 2026-08 | Voice chat: mesh peer-to-peer, no media server, Cloudflare TURN as fallback

Decision: voice chat between players in a session uses a mesh WebRTC topology, signaling over the existing WebSocket layer, capped at 8 participants per session. Cloudflare's pay-as-you-go TURN service is used only as a fallback for connections that can't be established directly. Video is out of scope for now.

Why: a full media server removes the participant limit and enables group video, but requires either self-hosting a real-time media server or paying a per-participant-minute provider, both ruled out. At realistic group sizes for this game, mesh audio-only is well within what peer-to-peer can handle reliably; video mesh is not, since video bitrate is far higher than audio and mesh bandwidth scales with each additional participant. A relay, TURN, is still required regardless of group size, since a meaningful share of real-world network connections can't establish a direct path due to NAT type. At this usage scale, the actual relay cost is negligible, well under the cost of any managed media server or self-hosted alternative.

Why not self-hosting a TURN server instead: self-hosting only becomes cheaper than a pay-as-you-go relay at usage volumes far beyond this project's expected scale. Below that threshold, a managed relay is both cheaper and less operational work.

---

## 2026-08 | Round mechanic: active player has priority on valid placements

Decision: the player whose turn it is places their guess and locks it in first. Other players holding a token may then bet on their own guess, first come, first served. If the active player's placement is correct, including when it shares a release year with an existing card on the timeline, they keep the card regardless of any bet, and the bet is lost.

Why: this matches the official Hitster ruling for the equivalent situation. A same-year tie doesn't override a correct placement, and a bettor only wins the card if the active player was actually wrong.

---

## 2026-08 | Project state as a story backlog, with a task gate

Decision: `PROJECT_STATE.md` holds a table of stories with stable IDs and a status: Implemented, Ready, In Progress, or Needs Definition. `TASKS.md` holds concrete, checkable tasks. A story can have draft tasks written against it while still marked Needs Definition; that alone doesn't unlock feature work. A story becomes Ready only once its tasks have been checked against the real codebase and confirmed accurate. Feature work requires a Ready story with tasks; fix, chore, and docs work, including bugs listed directly in TASKS.md, doesn't need a story at all. Fully implemented stories move out of both files into `ARCHIVE.md`.

Why: without a defined-before-built gate, an AI coding agent will happily start implementing a half-formed idea. Separating "a task exists" from "a task is confirmed against real code" matters specifically because task breakdowns written during planning, without access to the actual repository, can turn out to be wrong once the real code is visible. Archiving completed stories keeps the active files from growing indefinitely.

---

## 2026-08 | Metadata source set: MusicBrainz, Discogs, Wikidata; Genius, Last.fm, and live Wikipedia search dropped

Decision: the metadata pipeline's structured sources are MusicBrainz, Discogs, and Wikidata. Genius, Last.fm, and Wikipedia's live search API are dropped, not paused.

Why: reading each source's own current license and terms directly, not a summary of them, MusicBrainz's core fields (title, artist credit, release date) and Discogs's monthly data dumps are both CC0, public domain. Wikidata's entire structured dataset is CC0 and explicitly cleared for commercial or personal reuse, and it supersedes Wikipedia's live search entirely: same underlying project, cleaner license, structured data instead of a fact regex-matched out of article prose. Genius's terms restrict commercial use and broadly prohibit automated data gathering without a clear carve-out for their own API. Last.fm's license is non-commercial by default and explicitly terminable at their discretion. Both were only ever secondary sources for a release date; the license friction on both makes dropping them the cleaner call over trying to fix them.

Note: MusicBrainz's release-group `first-release-date` field, not a specific release's date, is the correct field for an original release year; a plain recording or release search can return several results tied at the same confidence score with different dates (a genuine reissue vs. the original), verified against live queries during this review. Sources reduce how often the LLM has to guess a year, they don't remove the LLM's role reconciling disagreements between sources.

---

## 2026-09 | iTunes Search API reviewed and rejected as a metadata source

Decision: the iTunes Search API is not added to the metadata pipeline's source set.

Why: its terms of use are scoped to Apple's Affiliate Program, promotional use only. Content must sit proximate to a store badge or purchase link and "is not used for independent entertainment value apart from its promotional purpose," with required "provided courtesy of iTunes" attribution on any preview use. None of that fits a backend metadata source with no iTunes purchase links or store badges anywhere in the product, the same mismatch that got Genius and Last.fm dropped in the entry above. Its rate limit (about 20 calls/minute) is also far below MusicBrainz/Discogs/Wikidata's. Rejected on terms alone, without live testing, matching how Genius and Last.fm were handled.

---

## 2026-09 | Metadata pipeline call/reconcile shape: MusicBrainz, Discogs, Wikidata

Decision: for each of the three structured sources, query both the submitted track and its parent album, then take the earliest valid release year across every candidate either query returns, not the first or top-scored candidate alone. Compare and select by extracted year, never by raw date string.

Why: validated against 42 real songs (a hand-picked mainstream/mid-tier/niche/Romanian set, and a real 34-song YouTube playlist), a track-only query missed the true original date repeatedly, always in the same direction: it found a reissue, remix, or standalone-single release instead of the earliest one. A niche vaporwave track's own MusicBrainz release-group gave a 2019 reissue date instead of 2011; a real playlist song ("Hey Mama") has its own 2015 single release on Discogs but is also track 10 on a 2014 album, and trusting whichever master a search result listed first picked the later one. Comparing by extracted year rather than raw date string matters too: Wikidata zero-pads an unknown month/day to "-00-00", which sorts as numerically earlier than a fully-precise same-year date in naive string comparison despite not being an earlier real day, and the schema only stores `releaseYear` as a plain int regardless.

Per-source specifics, each confirmed against live data, not assumed:
- MusicBrainz: query the release-group endpoint, never the plain recording/release endpoints (settled already in this file's 2026-08 entry). Scan every release-group tied at the top score, not just the first, prefer the type matching query intent (Single for a track-level query, Album for an album-level one, confirmed necessary: an album query for "Thriller" collided with the unrelated same-titled "Thriller" single without this), and take the earliest first-release-date among whichever are dated.
- Discogs: a release search returns individual pressings and reissues; follow to the master resource for the canonical year, but a track can belong to more than one distinct master, its own single release and the album it also appears on, so check every distinct master found among the results, not just the first, and take the earliest. Treat a master year of `0` as unknown, Discogs uses that instead of null.
- Wikidata: search the title alone, a combined "artist title" query returns nothing. Use a wide result window (20, not the platform default of a handful), a common title can bury the real song several results down. Prefer whichever result's description mentions the artist; if none do, fall back only to a result whose description sounds like an actual music release, never to an unrelated top-ranked result, a narrow-window, no-fallback-check version of this search resolved "Dark Horse" to a 2008 Nickelback album instead of Katy Perry's 2013 song. A song's own `P361` ("part of") claim, when present, resolves its parent album directly, more reliable than guessing the album's title and searching for it separately.
- Title preprocessing: strip a `(feat. X)`/`(ft. X)` clause before querying MusicBrainz or Wikidata, both return zero matches otherwise; Discogs' search tolerates the clause as-is. The featured artist names aren't discarded, they're extracted into a separate list, feeding story 23's open question on multi-artist storage.

Note: this settles how the three structured sources are called and reconciled against each other. It does not settle two adjacent, still-open questions: how their combined result reconciles against the LLM synthesis step when sources genuinely disagree past a one-year single/album gap (the existing confidence-guideline logic in `prompt.py` already exists for this, unchanged by this decision), and how the pipeline gets a usable artist name at all when a YouTube video's title and channel don't carry one, confirmed on real anime openings across three different channels, where only the description states the real artist, in a different format every time. That gap is decided separately (see `TASKS.md`'s spike entry): a structured-output LLM call, not per-channel regex, extracts title/artist/featured-artists from the raw title, channel, and description when the channel doesn't look like a real artist.

---

## 2026-08 | Group and game session are separate entities

Decision: what was one ephemeral "session" is now two entities. A group is the persistent lobby, invite-link membership, an admin role, live-synced game settings, chat, and voice, that a game session lives inside. The game session is the round-by-round gameplay itself, created only when the group's admin starts one, and still fully ephemeral, purged when it ends except for a downloadable results export. A group can run more than one game session over its lifetime.

Why: a single-tier model (Gartic Phone's approach, in-memory, gone when the round ends) doesn't fit a product with persistent chat and voice, replay without recreating an invite link, or an admin able to configure settings before anyone commits to starting. Splitting the two lets chat and voice exist before, between, and after games without tying their lifetime to one round of play.

Note: the group's lifecycle runs on fixed timers, not activity tracking, deliberately. An activity-based timer (reset by any interaction) was considered and rejected: it opens a loophole where starting and immediately abandoning a game session resets the clock indefinitely. Fixed timers: 30 minutes from group creation to the admin starting a session, 30 minutes from a session ending to the admin starting another, 10 minutes with zero connected players before an in-progress session is torn down as abandoned. Reconnecting to a still-active group happens through account state on app load, not by reusing the invite link, the link is for joining a group for the first time only.

Note: the game session's win condition is an admin-configured setting, not an automatic formula: minimum 5 cards always, maximum 20 for a 2-3 player group, maximum 15 for a 4-8 player group.

See story 10 (game session), story 39 (group), and stories 9, 12, and 13 in `PROJECT_STATE.md`, and `ARCHITECTURE.md` and `GAME_DESIGN.md` for the full shape.

---

## 2026-09 | Whole-deployment cost ceiling: target $0, tolerate up to ~$20/month total

Decision: cost stays low deliberately. The entire deployment, every service combined (backend, AI microservice, frontend, database, observability, everything), targets $0/month and tolerates up to roughly $20/month total if there's a real reason, such as a genuine skills investment, not convenience. That ceiling applies to the whole stack, not per service. If real usage outgrows what fits the budget, the response is gameplay balancing, capping concurrent sessions, queuing players, or similar, not paying for more infrastructure.

Why: the project is non-commercial and small-scale by design (see the open-source decision above); infrastructure spend should match that, not creep upward service by service across a multi-service architecture.

---

## 2026-09 | Game session mechanics: reconnect, leave, token earning, betting timing

Decision: a disconnected player keeps their timeline, tokens, and turn order untouched, marked only `isConnected: false`. An explicit leave, or a disconnected active player's turn going unanswered for 90 seconds, marks them `Left`: excluded from future turns and DJ rotation, but their existing timeline cards still count toward the final results. Guessing a song's artist and title is a separate action from timeline placement, available to the active player for the whole turn; a fully correct guess earns a token. After timeline placement locks in (with a sound effect), a 3-5 second countdown leads into a 15-second betting window, skipped entirely if no player holds a token, endable early with a skip-betting action, and concurrency-safe so only the first bet is accepted and a losing attempt doesn't cost a token.

Why: mirrors the same disconnect-versus-leave distinction already decided for groups, applied down to the player level inside a session, rather than leaving session-level reconnect behavior unspecified. The betting sequence's timing gives players who already heard the song enough time to act without dead air.

---

## 2026-09 | Group additions: join code, per-group identity, voluntary admin transfer

Decision: a group can be joined by a 4-letter code as well as the existing invite link. On joining, a member is prompted for a per-group display name and avatar, defaulting to their account's own but editable and private to that group, other members never see the real account profile. The admin can voluntarily promote another member to admin at any time, independent of the existing auto-promote-on-leave path.

Why: a join code is easier to share verbally or in person than a link. Per-group identity lets someone play under a different name or avatar with people they don't want to share their main profile with, coworkers versus close friends, for example.

---

## 2026-09 | License: MIT

Decision: the project is licensed MIT, a permissive license anyone can fork, redistribute, and self-host, including a competing hosted instance, with no restriction.

Why: AGPLv3 and the Business Source License were both considered first, on the assumption that a hosted fork by someone else was worth guarding against. Neither actually protects anything real here: there's no revenue or user base to lose to a competing fork, since the project has no monetization plan and isn't being marketed for growth (see the open-source/non-commercial decision above). MIT is also the stronger choice for the project's actual purpose, a portfolio piece: it's the license every engineer and recruiter recognizes instantly with zero friction to clone and evaluate, where a non-standard restrictive license would need explaining and could read as mismatched against a project that describes itself as small-scale and non-commercial.

---

## 2026-09 | Metadata pipeline final shape: two-tier lock-or-LLM, Wikipedia added as a fourth source

Decision: the metadata pipeline for resolving a song's release year has two tiers, both now final. Patient tier (the admin backlog drain, and full verification of anything the fast tier touches): query MusicBrainz, Discogs, and Wikidata always; lock the year immediately with no LLM call at all when all three agree exactly; when they don't, fetch and extract Wikipedia (a dedicated reading-comprehension LLM call) and reconcile all four sources' candidates with a second LLM call. Fast tier (on-the-spot, answers immediately): dispatch each song to exactly one of MusicBrainz or Wikipedia, never both, whichever is free grabs the next song under dynamic work-stealing dispatch rather than a fixed split; every fast-tier answer is provisional and gets re-queued through the patient tier afterward. Wikipedia is added as a fourth structured/LLM-assisted source, alongside MusicBrainz, Discogs, and Wikidata. Model choice: gpt-5-nano reconciles among structured candidates, DeepSeek-V4-Flash reads Wikipedia's prose, two different models for two different jobs, not one model for everything.

Why: validated against a real 70-song test set spanning mainstream, adversarial, and niche/regional cases, not guessed at. The patient tier scored 99% (69/70), with 53% of songs locking without any LLM call at all. The fast tier scored 90% (63/70). Wikipedia earned a permanent seat in the pipeline specifically because its errors are largely uncorrelated with the other three sources': it solved cases (a single-vs-album date trap, a case where two independent structured sources agreed with each other on the same wrong year) that all three structured sources missed together, at the cost of a few new mistakes of its own that the other sources don't make. The two-model split exists because a real test found gpt-5-nano notably worse at the reading-comprehension extraction task specifically, despite being the stronger reconciler of the two, one model wasn't uniformly best at both jobs.

Open item: this settles the pipeline shape itself, not expected to be revisited again barring a real problem found during implementation. What a genuine no-answer (no source has anything at all) does downstream, and whether any of this gets built into the real AI microservice versus staying validated-but-unbuilt in the spike, are both still open, see `TASKS.md`.

---

## 2026-09 | Verification schema: one release-year field, four-tier verificationStatus, reportable at every tier

Decision: release year is one mutable field plus `verificationStatus`, not a separate `submittedYear`/`verifiedYear` pair. `verificationStatus` has four tiers: `UNVERIFIED` (default, not yet processed), `VERIFIED` (story 18's lock, all three structured sources agreed, immutable except through the report/re-verification process), `NEEDS_REVIEW` (an LLM-reconciled year, not locked), and `MANUAL_ENTRY` (a human-entered year for a song no source, including Wikipedia, had any data on at all, the least-trusted tier). Every card, at every tier including `VERIFIED`, can be reported; a report against an already-`VERIFIED` card sinks to the bottom of the admin review queue rather than being blocked outright.

Why: a single field plus a status is simpler than two year fields and still gives a clear audit trail, whether a year is locked, LLM-guessed, or human-entered is exactly the information that mattered about "was this corrected," not preserving a separate original-submission value alongside it. `MANUAL_ENTRY` exists as its own tier, below `NEEDS_REVIEW`, because a human guess with zero source corroboration is a genuinely different confidence level than an LLM reconciling real, if disagreeing, source data. Allowing reports on locked cards too, rather than exempting them, keeps one code path for every card; the admin-queue priority ordering (lowest confidence first, already decided) does the real work of not wasting review time on a report against a card three independent official sources already agreed on.

Open item: the report's own data shape (message, suggested year, one or more sources) was already decided in the 2026-08 "Community verification through reports" entry above. How a submitted report actually gets resolved, whether that stays fully manual or has any automated assist, and how the community thumbs-up signal on `NEEDS_REVIEW`/`MANUAL_ENTRY` cards works mechanically (a vote threshold, what it does to `verificationStatus`, if anything, on its own) are still under discussion, not settled here.

---

## 2026-09 | Flutter kept, held to the same DJ-model rule as the web app

Decision: the Flutter app is kept, not dropped or repurposed. In the meantime, it follows the same non-negotiable rule as the rest of the product: the DJ is never shown an embedded or hidden YouTube player, playback happens on the real YouTube app.

Why: settles the "keep, repurpose, or drop" question that had been sitting open since Flutter was deprioritized behind the web-based game. Compliance with the DJ-model rule doesn't wait for a future repurposing decision, it applies now, the same way it already applies to the web app.

---

## 2026-09 | Report and confirmation resolution: fully manual, ranked by a five-tier priority queue

Decision: a submitted report never changes `verificationStatus` on its own, an admin decides every case manually. The admin review queue ranks cards by priority, not submission time: (1) converging reports, two or more independent reports on the same card suggesting the same year, ranked highest regardless of current status, including an already-`VERIFIED` card; (2) reported without convergence, a single report or several that disagree with each other, ranked below convergent reports by confidence tier; (3) unreported `NEEDS_REVIEW`/`MANUAL_ENTRY` cards with at least one community confirmation (a thumbs-up, distinct from a report, shown only on these two tiers), ranked by confirmation count, a fast confirm rather than research; (4) unreported cards with no confirmations, ranked by confidence tier alone; (5) `VERIFIED` cards with no report never enter the queue. Convergence is defined as two independent reports agreeing on the same year, not three. The review surface shows the admin the actual signals behind a card's rank (report count, whether they converge and on what year, confirmation count), not a single opaque score.

---

## 2026-09 | Story 9 built (backend): DJ link-out endpoint, no server-side "opened the link" state

Decision: story 9's backend slice is a single DJ-gated read endpoint, `GET /api/sessions/{sessionId}/link-out`, returning the current round's YouTube video id and canonical watch URL through `RoundLinkOutDTO`. Access is restricted to the round's own DJ (a non-DJ player and a non-member are both denied) and refused once the round is `REVEALED` or `SCORED`, since by then the song is already public and the DJ's playback window is over. The watch URL is built by a new `YoutubeLinkParser.buildWatchUrl` from the stored video id rather than assembled from a hardcoded string inline. This exists because `RoundDTO` deliberately withholds a song's `youtubeId` until the reveal, so a DJ client otherwise has no way to reach the video to link out. Round flow stays driven by the active player's placement-lock-in timers, not by the DJ opening the link, so "the DJ opened the link" carries no server-side state and is a story-28 client concern. The guess-lock-in audio-stream cutoff is likewise a story-28 client reaction to the existing `GUESS_LOCKED` broadcast, not new backend state. The DJ view, the "Open YouTube Link" action and its audio-sharing warning, WebRTC tab-audio capture, and deep-link handling are all deferred to story 28 under the standing all-frontend-in-story-28 policy.

Why: the one real backend gap for story 9 was that playback data never reached the DJ. Everything else the story lists is frontend or WebRTC, which lives in story 28. Gating the link-out to the DJ and only before the reveal keeps the endpoint from becoming a way for any player to read an unrevealed song's identity, which would defeat the round. Building the watch URL through a named helper keeps the compliance-critical "real YouTube page, never an embedded player" rule in one place rather than scattered as string literals. Adding a server-side "DJ opened the link" flag was rejected because nothing in round flow reads it: the timers already fire off placement lock-in, so such a flag would be dead state.

Why: at this project's scale (100-200 users), full manual review is not a burden, and any automation that lets a report or a vote count flip `verificationStatus` on its own risks trusting a single anonymous claim, or a small group's coordinated votes, over reconciliation that already ran against real sources, against the project's own "professional-grade, not just working" standard. A confidence-only queue and a report/confirmation-blind queue were both considered and rejected: confidence alone ignores real evidence a report or a wave of confirmations represents, and treating every report identically regardless of convergence wastes review time on isolated, likely-mistaken reports ahead of ones where multiple people independently agree. The two-independent-reports convergence bar, not three, accounts for how few people are ever going to report the same niche song's error at this user scale; a higher bar would mean most genuine errors never reach it.

---

## 2026-09 | Multi-artist storage: ordered list with roles, equal for guessing, remix/cover/mashup split into their own songs

Decision: a song's artists are an ordered list, each entry tagged `MAIN` or `FEATURED`. More than one `MAIN` artist is allowed, a joint credit like "Queen & David Bowie" has two, neither featured. The role tag is a display concern only: a physical card prints the main artist(s), then "featuring" the featured ones. For guessing and scoring, every artist on the list is treated identically, naming any single one correctly earns the token, not all of them. A `(feat. X)`/`(ft. X)` clause is stripped from the song title and its artist extracted into the list instead, superseding the AI microservice's existing title-cleaning rule, which currently keeps that clause in the title text. A remix, cover, or mashup clause is the only thing that survives in the title, and each becomes its own separate `Song`, its own artist list and release year, not a variant of the original; story 16's pgvector duplicate check must not treat one as a near-duplicate of the track it's based on.

Why: a flat, equally-weighted list is simpler than modeling a strict single-main-plus-features hierarchy, and matches how real credits actually work, some songs have multiple co-equal artists with no featured credit at all. Keeping the main/featured role as display-only, rather than scoring-relevant, avoids penalizing a correct guess just because the player named the featured artist instead of the main one. Splitting a remix/cover/mashup into its own song follows from treating it as what it actually is, a different recording, often by a different artist, with its own release date, not the same song with an alternate title.

---

## 2026-09 | Database split: one explicit boundary, transactional versus analytics

Decision: the project has exactly one database split, and it's given its own story (42) rather than staying implicit inside story 33's provisioning task: the transactional Postgres+pgvector instance holds every entity either service reads or writes today (users, groups, sessions, rounds, guesses, songs, playlists, embeddings), and story 33's separate append-heavy store holds only usage/event data. No per-service database (one for the core service, a separate one for the AI microservice) is planned.

Why: story 33 already decided to provision a separate analytics store, but the actual domain boundary, which entities live where, was only ever implicit in that story's tasks. Giving it its own story documents the boundary at the architecture level once, instead of restating it inconsistently across stories 33 and 34.

---

## 2026-09 | Session-long guess leaderboards, open to every player except the DJ

Decision: every player except the DJ, the round's active player included, can submit a title/artist guess. The active player's guess works exactly as it already does, both correct earns the token, independent of placement correctness, either one wrong earns nothing. Every guess, active or not, also feeds two running per-player tallies for the session: "Most Artists Guessed" (every individual artist name correctly given, main or featured, from any song, counts once, regardless of how many total artists that song has) and "Most Titles Guessed" (every fully-correct title). Both leaderboards are shown alongside the main card-count ranking at session end.

Why: the existing mechanic only lets the active player guess, meaning everyone else has no reason to pay attention to a round's title and artist at all. A second, token-independent leaderboard gives every player a reason to engage every round without changing the core token/betting economy, since these tallies never affect card ownership or win condition.

---

## 2026-09 | Story 30: country/language filter dropped in favor of a sitelinks-based international default, and public playlists

Decision: a country/language filter dimension for difficulty-generated sessions is dropped. A difficulty-generated set defaults to international scope instead, a song counts as international if its Wikidata sitelinks count (the number of language-edition Wikipedia articles covering it) clears a threshold, decided once there's enough real catalog data to check it against, not guessed now. Separately, playing from an existing playlist now covers three cases: a playlist the player owns, one they're a member of, and one someone has published publicly for anyone to use, a new capability.

Why: a dedicated country/language filter adds a real design and data-modeling surface (whether it's its own dimension, how it interacts with difficulty tiers) for a need the sitelinks-based international default already covers more simply, distinguishing a globally-known hit from a domestically-known one in the same language or country, without needing a separate filter a user has to think to apply. The sitelinks signal itself was already validated during the metadata-sourcing spike, this decision is about how to use it, not new testing. Public playlists exist because "select a playlist you have access to" was previously limited to ownership or membership, with no way for one person's curated set to reach anyone outside their own group.

---

## 2026-09 | Typo-tolerance threshold for in-round title/artist guesses: normalized, flat edit-distance budget of 1

Decision: a title or artist guess is checked against the canonical answer by normalizing both strings (lowercase, strip all punctuation, strip diacritics, collapse out all whitespace) and comparing the result with Damerau-Levenshtein edit distance, where an adjacent-letter transposition counts as one edit rather than two. A guess counts as correct at an edit distance of 1 or less; anything higher fails, regardless of how long the title or artist name is. This applies identically to the title guess and to each artist-name guess, naming any single artist correctly on a multi-artist song already earns the token per the existing rule.

No separate word-count, word-order, or per-word-ratio rule is needed: normalizing away spacing and punctuation before computing a single whole-string edit distance already produces the right answer for every calibration example worked through, including cases that originally looked like they needed their own handling. A missing word ("Beatles" for "The Beatles"), a reordered pair ("Rhapsody Bohemian"), and an added word ("Bohemian Rhapsody Song") all land at an edit distance well past 1 once compared as one string, without a dedicated rule for any of them. A short, unrelated real word swapped in for another ("App" for "Up", "and" for "N'" in "Guns N' Roses") fails the same way a long word's typo passes: the rule cares about edit distance, not word length or meaning, so "Guns and Roses" does not count as correct.

A length-scaling budget (more characters allowing more tolerated edits) was tested directly against real examples up to 8 words and 30+ characters, two independent one-letter typos in a title of that length still did not count as correct. The crossover point where a longer title would earn budget for a second typo, if one exists at all, sits above the length of nearly any real song title or artist name in this catalog, so scaling was dropped in favor of a flat budget of 1 everywhere.

Why: the mechanism was already decided as edit-distance/fuzzy matching, not semantic or ML-based, so a rule has to hold up character by character, not by recognizing that "N'" means "and." A flat, unscaled budget of 1 is also the simplest rule that fits every calibration example from both sessions, and calibration explicitly tested and rejected the alternative (scaling with length) rather than assuming it away.

---

## 2026-09 | Story 28 scoped: one unified redesign pass, fresh visual direction

Decision: story 28's UI redesign covers the existing implemented pages (landing, auth, dashboard/playlist and song CRUD) and the not-yet-built gameplay screens `GAME_DESIGN.md` already specs (timeline, guess box, voice sidebar, chat overlay, DJ view, results/leaderboards) in one unified pass, not two separate efforts. The visual direction starts fresh rather than building on the current shadcn/Tailwind theme tokens, though the underlying shadcn component library stays unless a specific component doesn't hold up under the new direction. Mockups are built as a multi-artboard canvas through the `design` skill (Claude Design's canvas editor, available directly in this environment) rather than an external tool, reviewed before any implementation code is written.

Why: the gameplay screens don't exist as code yet, so designing them separately from the existing pages would mean shipping two visually disconnected halves of the same app. A single pass keeps the whole product consistent from the start instead of redesigning the existing pages once now and the new ones again later.

---

## 2026-09 | DJ controls the round's flow, reveal is the DJ's alone

Decision: the DJ, not any player, controls a round's flow, pause, play, close the YouTube tab or app, end the current turn, and reveal. The 2026-07 DJ-link-out entry's "any player can reveal" trade-off is superseded by this: reveal still can't be automatic, there's no programmatic access to a page the app doesn't control, but it's the DJ's manual trigger specifically, fired only after the betting window closes, not a power every player holds. Separately, screen or system audio sharing for a remote session's WebRTC tab capture only starts when the DJ clicks "Open YouTube Link," paired with an explicit UI warning that doing so broadcasts their tab or system audio to the group. The active player's own audio stream cuts off immediately once they lock in a guess, regardless of what's still playing on the DJ's end.

Why: letting any player reveal was a placeholder from when reveal was first designed as a stopgap for the lack of programmatic playback access, not a deliberate multiplayer-UX choice. The DJ already controls playback, giving them the rest of the round's flow controls too keeps one person responsible for pacing the round instead of leaving reveal timing to whichever player clicks first. The audio-sharing warning exists because starting tab capture is a real, consent-relevant action, a player should know before it happens that their audio is about to broadcast.

---

## 2026-09 | Story 30 cut to two top-level modes: Difficulty-Based and Custom, theme generation dropped

Decision: story 30's playlist/session selection is exactly two top-level modes, Difficulty-Based (Auto-Generated), a card set assembled on the spot and scored for the group's actual players, and Custom, the player starts a session from an accessible playlist or pastes one directly. Theme-request generation, absorbed from story 21 into an earlier version of this story, is dropped entirely, and story 21 itself is now Dropped rather than Consolidated. The owned/member/published-public three-way access model for playing from an existing playlist stays: a playlist a player owns, is a member of, or that's been published publicly are all valid under Custom mode, and publishing a playlist publicly stays a real capability with its own `isPublic` flag and publish/unpublish endpoint.

Why: theme generation depended on catalog search (story 14) and new genre/popularity fields that existed for no other reason than to serve it, real scope for a feature that hadn't proven it was worth building yet. Cutting it down to the two top-level modes that matter, an on-the-spot generated set and a player's own accessible playlist, ships a simpler, real feature instead of carrying speculative scope. The three-way access model stays because publishing a playlist publicly is a real, wanted capability independent of the top-level mode count, dropping it was a miscommunication during the original cut, not a deliberate scope decision.

---

## 2026-09 | Story 40's YouTube-ID check and story 16's pgvector check: exact-match sequencing decided

Decision: story 40's exact YouTube-ID check runs first; only a genuinely new ID reaches story 16's pgvector embedding check. A high-confidence pgvector match against an existing `Song` means the new ID is another upload of an already-known song, not a new one: link it into story 40's alternate-ID table against that existing `Song` and stop, no full pipeline run. The full metadata pipeline only runs once both checks come up empty.

Why: this was previously left open pending story 16 actually existing. The two checks solve adjacent but different problems, an exact ID match versus a near-duplicate under a different upload, and stacking them in cheapest-first order (no external calls, then an embedding comparison, then the full pipeline only as a last resort) avoids ever running the expensive pipeline for a song the catalog already has under a different YouTube ID.

---

## 2026-09 | Wikidata sitelinks count also weights story 30's difficulty tiering

Decision: a song's Wikidata sitelinks count, already used as story 30's international-scope gate, also weights which songs each difficulty tier draws from. Easy weights song selection toward higher-sitelink, more widely-recognized songs; hard carries no such weighting and can pull from low-sitelink, niche/obscure catalog entries same as anything else; medium sits between. This blends with, not replaces, the per-song aggregate guess-correctness score and the personalized collaborative-filtering layer, and is what a newly-verified song with no real guesses yet falls back on until it has enough play history for the aggregate score to mean anything.

Why: sitelinks count is a real popularity proxy, a song covered by many language editions of Wikipedia is a widely-recognized one, and it's available the moment a song is verified, unlike the guess-based signals, which need real play history to exist first. Difficulty-based generation is meant to favor popular, recognizable tracks for its easy tier and only reach into the niche/underground catalog this project otherwise deliberately supports (`CLAUDE.md`) as the tier climbs, not treat every verified song the same regardless of how many people would actually recognize it.

---

## 2026-09 | Song editing narrows to MANUAL_ENTRY once verificationStatus ships

Decision: once story 23's `verificationStatus` field exists, editing a song's fields directly is restricted to `MANUAL_ENTRY` songs only. `VERIFIED` and `NEEDS_REVIEW` songs lose the edit action entirely and keep only the report affordance (`NEEDS_REVIEW` also keeps story 17's thumbs-up confirmation once that ships). Today's live Song Detail page, which has no `verificationStatus` field yet and lets any song's fields be edited, is unaffected until story 23 lands; this decision governs the shape editing takes once it does.

Why: surfaced during story 28's design pass. `VERIFIED` data already went through source agreement or an admin's manual review, hand-editing it back out undermines the trust tier the pipeline just established; `NEEDS_REVIEW` data came from LLM reconciliation of real, if disagreeing, source data, correcting it by hand the same way a `MANUAL_ENTRY` song would skips the review process story 17 already defines for exactly this case. `MANUAL_ENTRY` is different in kind, a human guess with zero source corroboration, the least-trusted tier specifically because nothing else vouches for it, so it's the one tier where letting the submitter (or another member) fix it directly by hand is a real improvement rather than a bypass.

---

## 2026-09 | Import songs from an existing playlist, and its background-import UX, given their own scope

Decision: two pieces of new scope surfaced during story 28's design pass, neither previously tracked. First, a third way to add songs to a playlist alongside search-and-add (story 14) and YouTube-playlist import (story 40): copying songs directly from a playlist the player already has access to (owned, a member of, or published publicly) into the one they're editing, instant, no metadata pipeline involved since every song is already a resolved catalog row. Given its own story, 45, blocked on story 15's song/playlist join table. Second, the background-import UX for story 40's YouTube-crawl path specifically: a temporary left-sidebar icon and a fading toast, both reopening the import screen with live progress, so leaving the screen doesn't cancel an in-progress crawl. Added as frontend tasks under story 40 rather than a new story, since it's UX for a capability story 40 already owns.

Why: both were reasonable, wanted features once the design pass reached the "add songs to a playlist" screens, but CLAUDE.md's task gate means design work surfacing new scope gets written into the backlog before it's built, not folded silently into mockups with no corresponding story or task.

---

## 2026-09 | Playlist membership: owner/admin, granular permissions, kick versus ban, per-playlist identity

Decision: a playlist gets a real owner/admin, today's `Playlist.users` many-to-many has no such concept. Only the owner can rename the playlist, change its cover/color/description, toggle it public, delete it, or manage other members. Each non-owner member holds three independently revocable grants: read, write (add songs), and delete (remove existing songs), not a single role. Removing a member is two distinct actions: kicking (membership ends, the invite link or code still lets them rejoin later) and banning (membership ends and rejoining is blocked outright). Separately, joining a playlist by invite prompts for a per-playlist display name and avatar, defaulting to the account's own but editable, the same pattern `GAME_DESIGN.md` already specifies for joining a group, now extended to playlists.

Why: surfaced during story 28's design pass on the Edit playlist and Join by invite screens. Even read being revocable, not just write and delete, was a deliberate call: it lets an owner temporarily shut a member out without removing them from the playlist outright, distinct from a kick. Extending per-space identity to playlists mirrors the reasoning that already justified it for groups, playing under a different name or avatar with people who don't share every space, without conflating a playlist's own membership model with a game group's.

---

## 2026-09 | DJ holds no in-app round controls; reveal and turn advance run automatically

Decision: the DJ's only in-app action is "Open YouTube Link." Pause, play, close, end turn, and reveal, all previously listed as DJ-only controls, are removed. Playback control happens entirely on the real YouTube page or app, not mirrored into the game. The round's own flow no longer waits on a DJ trigger anywhere: the betting countdown and window already run on their own timers once the active player locks in a placement, so reveal firing automatically once the betting window closes, and the active player role advancing automatically once scoring resolves, both fall out of timers the game already has running rather than needing a new one.

Why: surfaced during story 28's design pass on the DJ view screen. Mirroring play/pause/close into the app duplicates controls the DJ already has open on the real YouTube tab for no benefit. End turn and reveal looked like they needed a manual trigger, but the betting window was already timed, closing it and firing the reveal off the same clock removes a step without changing when either happens.

---

## 2026-09 | A flagged prompt-injection attempt is an abuse-visibility event

Decision: when story 41's injection-detection check flags a submission, that flag itself writes an abuse-visibility event, the same category as story 34's rate-limit-exceeded and report-submitted events, not just an ambiguous-content outcome.

Why: an attempted prompt injection is evidence of intent, not the same kind of uncertainty as a song the non-music classifier genuinely can't place. Tracking it the same way as the other abuse-visibility signals keeps a pattern of injection attempts reviewable later, the same reasoning already applied to rate-limit and report abuse. Depends on story 34's event pipeline existing.

Open item: whether a flagged submission is also outright rejected, versus routed to manual review, still needs a call, not made here.

---

## 2026-09 | Story 20 greenlit: the validated metadata pipeline is built into production

Decision: the local/cheap LLM spike's validated two-tier pipeline and model choice (gpt-5-nano for reconciliation, DeepSeek-V4-Flash for Wikipedia extraction, the patient/fast tier shape) is built into the real AI microservice, not left validated-but-unbuilt in `ai/spikes/`. Story 20's own remaining scope narrows to exactly the client infrastructure this needs beyond what already exists: a DeepInfra (OpenAI-compatible) client for DeepSeek-V4-Flash, copied and adapted from `ai/spikes/openai_compatible_spike.py`'s validated implementation. gpt-5-nano needs no new client, the existing `openai_client.py` already calls OpenAI by model name.

Why: the spike ran real accuracy numbers against a 70-song test set (99% patient tier, 90% fast tier) and turned up no reliability concern worth re-testing before building; the only thing left open was whether to actually ship it, not whether it works. The winning design isn't a genuinely local, self-hosted model, llama.cpp's accuracy came in well below its own hosted twin under quantization, so "local LLM option" narrows in practice to "the cheapest hosted models that actually clear the accuracy bar," which the spike already identified.

---

## 2026-09 | Story 39's timer lifecycle runs on a scheduled sweep, not a per-group in-JVM timer

Decision: the group lifecycle's two 30-minute timers (creation to first session, and session end to the next one) share a single nullable `expiresAt` column on `Group`. A `@Scheduled` job (`GroupExpirySweeper`, running every 60 seconds) deletes any group whose `expiresAt` has passed, covering both windows through the same mechanism rather than one timer implementation per case. `expiresAt` is null while a session is actually in progress, since neither timer should run then.

Why: a per-group `Timer` or `ScheduledExecutorService` task can't be exercised in a test without actually waiting out its delay. A sweep can: a test sets `expiresAt` to an already-past instant and calls the sweep method directly, no real waiting involved. This is also the first `@Scheduled` usage in the backend, `@EnableScheduling` is added on `BackendApplication` for it.

---

## 2026-09 | Story 11: STOMP config, JWT handshake auth, and the group-event messaging pattern

Decision: the core service gets one STOMP-over-WebSocket endpoint (`/ws`, no SockJS fallback), one application-destination prefix (`/app`), and one simple-broker prefix (`/topic`), configured in `WebSocketConfig`. The WebSocket handshake authenticates the same JWT the REST side already validates, but through a `ChannelInterceptor` on the STOMP CONNECT frame rather than an HTTP handshake interceptor: a browser's WebSocket handshake can't carry a custom `Authorization` header, so the client sends the token as a native STOMP header on CONNECT instead, and `StompAuthenticationChannelInterceptor` reads it there, matching the token-based-authentication pattern Spring's own documentation recommends over the HTTP-session-oriented handshake-interceptor approach.

Per-group STOMP destinations follow `/topic/groups/{groupId}/membership`, `/topic/groups/{groupId}/settings`, `/topic/groups/{groupId}/chat`, and `/topic/groups/{groupId}/voice` (`GroupDestinations`), plus a reserved client-to-server `/app/groups/{groupId}/admin` for a future WebSocket-driven admin action, unused today since every admin action (settings, start session) still runs over REST and broadcasts from `GroupService`'s own methods. Chat and voice are naming reservations only, story 13 and story 12 own the actual send/receive and signaling logic. Story 10's game-session batch extends this same convention in parallel under `/topic/sessions/{sessionId}/...` and `/app/sessions/{sessionId}/...`, documented in `GroupDestinations`' javadoc rather than built now, since no session model exists yet.

`GroupService` doesn't talk to STOMP directly. It publishes a `GroupBroadcastEvent` (an event type plus the fresh `GroupDetailDTO` snapshot) through Spring's `ApplicationEventPublisher`, no prior usage existed in this codebase, this is the first. `GroupBroadcastListener` picks the event up, serializes it to JSON with the application's own Jackson `ObjectMapper`, and forwards it to the matching topic via `SimpMessagingTemplate`. Broadcasting the whole group snapshot on every change, rather than a bespoke delta payload per event type, keeps the client side of this simple: replace the local copy of the group on any message. `GroupService` broadcasts member joined, member left, settings changed, and game session started as the story's task list names, plus member-connection-changed (disconnect/reconnect) and admin-transfer, both genuine "membership changes" a client needs reflected live even though the original task list didn't spell them out individually. A client's WebSocket disconnect is handled for the group-member half only: `GroupSessionEventListener` reacts to Spring's `SessionDisconnectEvent`, resolves the member from the socket's authenticated principal (not a request-scoped `SecurityContext`, which doesn't exist on a socket event), and calls a new `GroupService.disconnectMember(groupId, userId)` overload. The in-session-player half of disconnect handling has no code to write against yet, story 10 owns the `Player` entity.

A client registers presence by subscribing to its group's membership topic right after creating or joining the group over REST; `GroupSessionEventListener` reacts to that subscription (via Spring's `SessionSubscribeEvent`) to record the socket session against the group in `GroupPresenceRegistry`, an in-memory session-id-to-group-id map read back on disconnect. Group-side state events (membership, settings changes) log as a single structured line, `groupEvent type=... groupId=...`, a shape story 12's WebRTC connection lifecycle logging can append to later without redesigning the log format.

This batch's tests couldn't exercise a real network socket: this sandbox's JDK cannot open even a loopback TCP connection under any NIO selector provider (embedded Tomcat's `NioEndpoint` fails with "Unable to establish loopback connection" the same class of constraint `GroupLifecycleIntegrationTest`'s own comments already document for `java.net.http.HttpClient` construction against the OAuth2 client beans). `GroupWebSocketIntegrationTest` drives the real Spring message channels and the real simple broker directly instead: sending genuine STOMP SUBSCRIBE/DISCONNECT frames into `clientInboundChannel` and publishing the `SessionSubscribeEvent`/`SessionDisconnectEvent` the WebSocket transport layer would normally publish, then asserting against the broker's own `SubscriptionRegistry` (which session is subscribed to which destination right now) rather than capturing delivered frames, since actual frame delivery also passes through `SubProtocolWebSocketHandler`, which needs a live `WebSocketSession` this sandbox can't create. The subscription registry is what determines delivery in production, so asserting against it directly still proves the reconnect guarantee (no stale or duplicate subscription survives a disconnect-and-resubscribe cycle) without depending on that transport-facing code.

Why: a ChannelInterceptor on CONNECT is Spring's documented approach for token-based STOMP authentication and mirrors the REST side's own Authorization-header path, rather than inventing a cookie-forwarding scheme for the handshake. An event-publisher-then-listener indirection keeps `GroupService` ignorant of the transport layer entirely, the same separation the existing codebase already draws between `GroupService` and `GroupMapper`/`JwtUtil`; it also means the existing Mockito-based `GroupServiceTest` only grew an `ApplicationEventPublisher` mock rather than a `SimpMessagingTemplate` mock scattered across every test that touches a mutating method. Broadcasting member-connection and admin-transfer changes was a deliberate small extension past the story's literal four-event list: leaving a peer's connection dot stale in every other client's UI until their next unrelated group event would be a worse outcome than the story text technically not naming it. The subscription-registry-based test strategy is the sandbox-driven adaptation of this batch's testing, in the same spirit as `GroupLifecycleIntegrationTest`'s minimal JPA-only context: prove the guarantee against the real component that provides it, without requiring infrastructure this environment cannot stand up.

---

## 2026-09 | Story 10: round-timer scheduling, betting concurrency, and round-rotation rules `GAME_DESIGN.md` left unspecified

Decision: every round-level timer (the 3-5 second lock-in countdown, the 15-second betting window, the 90-second active-player turn timeout, and the 10-minute auto-abandon check) is split into a plain, directly-callable effect method on `GameSessionService` and a thin scheduling layer, `GameSessionScheduler`, that wraps a single injected Spring `TaskScheduler` bean. `GameSessionService` never waits on real time itself: `lockInPlacement` schedules `startBettingWindowEffect` after the countdown, `startBettingWindowEffect` schedules `revealEffect` after the betting window (or calls it immediately if no eligible player holds a token), `disconnectPlayer` schedules `turnTimeoutEffect` when the disconnecting player is mid-turn, and `checkAutoAbandonEffect` is scheduled the instant every player is disconnected. Every effect method is idempotent against being called more than once or after the state it expects has already moved on (a status check at the top returns early), since a manual call, a real timer, and a skip action can all reach the same effect. A dedicated `TaskScheduler` bean (`SchedulingConfig`, a pooled `ThreadPoolTaskScheduler`) is added for this; `GroupExpirySweeper`'s existing `@Scheduled` sweep now also runs on this pool instead of Spring's single-threaded default, a side effect of the bean existing at all rather than a deliberate change to that sweep.

Betting concurrency is handled with one atomic conditional `UPDATE`, not application-level locking: `RoundRepository.tryAcceptBet` sets a round's `bettor_player_id` only `WHERE bettor_player_id IS NULL`, and Postgres's own row-level locking serializes concurrent attempts against the same row, so exactly one caller's update affects a row and every other caller's affects zero, with no retry loop or `SELECT ... FOR UPDATE` needed. A token is deducted (`PlayerRepository.deductToken`, itself a guarded conditional `UPDATE`) only after that round's bet is actually accepted, so a losing attempt truly costs nothing, matching `GAME_DESIGN.md`'s betting rule exactly.

`GAME_DESIGN.md` describes DJ mode ("fixed" or "rotating") without saying how the DJ role interacts with the active-player rotation. Resolved: in `FIXED` mode, one player (the earliest in turn order at session start) is the permanent DJ for the whole session and never enters the active-player rotation at all, playing music but never taking a timeline turn themselves; the remaining players rotate the active-player role among themselves, skipping anyone marked `Left`. In `ROTATING` mode, every player rotates through the active-player role in turn order, and each round's DJ is whichever player is next up after that round's active player, so DJ duty and playing your own turn never collide for anyone. If fewer than two players remain with `ACTIVE` status after a round resolves (through timeout or explicit leave), the session can't continue and is abandoned rather than completed, since no win condition was reached.

Song selection is a fixed, non-randomized queue: at session start, one song per player is popped off the group's combined playlist songs (in playlist order) as their starting anchor card, and the remaining songs form an ordered queue popped from the front as each round starts. `GAME_DESIGN.md` doesn't specify a selection algorithm; a real shuffle is left for a later pass, since nothing in this story's rules or tests depends on song order being unpredictable, and a deterministic queue is what let the round-flow tests construct exact placement/scoring scenarios without needing to intercept a random source.

A completed or abandoned session's rows (roster, rounds, guesses, timeline cards) are deleted immediately as `GAME_DESIGN.md` and `ARCHITECTURE.md` require; the one thing kept past the purge, a completed session's results export, lives in a small in-memory `SessionResultsStore` keyed by group id rather than its own database table, since nothing in the story calls for keeping it forever, across a restart, or queryable by anything other than the group it belonged to.

Why: splitting a timer's effect from its scheduling mechanism is what makes round-level timers (measured in seconds) unit-testable at all, the same reasoning `GroupExpirySweeper`'s sweep-based design already established for the group lifecycle's 30-minute timers, extended here to real wall-clock scheduling for the cases (the full lifecycle, auto-abandon, and disconnect/timeout integration tests) that need to prove the wiring itself works. Two different test doubles cover that proof: an immediate-fire `TaskScheduler` for the lifecycle and disconnect tests, which turns a scheduled effect into a synchronous call so a multi-round game plays out instantly instead of over real minutes, and a real `ThreadPoolTaskScheduler` for the betting-concurrency test, which needs a round's `BETTING` state actually committed and visible to other database connections before racing real threads against it. An atomic conditional `UPDATE` for betting concurrency was chosen over pessimistic locking because it needs no explicit lock management and is trivially correct under Postgres's own row-level locking, the same reasoning a unique-constraint-style guard would get for any single-winner race. The DJ-rotation rule was resolved by picking the interpretation that keeps every round structurally sound (the DJ and the active player are never the same person, matching `GAME_DESIGN.md`'s "separate roles" framing) while giving `FIXED` mode a real, distinct meaning from `ROTATING` rather than collapsing into it.

---

## 2026-09 | Story 12: voice-chat backend is a signaling relay, a presence broadcast, and a config-gated TURN endpoint

Decision: voice chat's server side is three pieces, and only three. The WebRTC mesh itself lives in the browser and belongs to story 28's gameplay pass, so the backend builds only what cannot run client-side.

Signaling relays over the existing STOMP layer, not a new transport. `VoiceSignalingController` handles `/app/groups/{groupId}/voice/signal`, resolves the sender from the CONNECT-frame principal the same way `GameActionController` does, gates on group membership through a new read-only `GroupService.isGroupMember(groupId, userId)`, and forwards the signal onto the group's existing `/topic/groups/{groupId}/voice` topic. The relayed message carries the signal type (offer, answer, or candidate), the sender's user id taken from the principal, the target member's user id echoed from the request, and the opaque SDP or ICE-candidate payload the server never inspects. Fanning one signaling step out to the whole voice topic and letting each peer ignore anything not addressed to it matches the group layer's broadcast-the-whole-thing convention and avoids configuring the broker's user-destination support, which nothing else in the codebase uses. The sender id comes from the authenticated principal, never the request, so a member cannot forge signaling as another member.

Presence rides the same event indirection story 11 built. `GroupService.joinVoice` and `leaveVoice` already flipped `Member.isInVoice`; they now also publish a `GroupBroadcastEvent` of a new `VOICE_PRESENCE_CHANGED` type, and `GroupBroadcastListener` routes that type to the voice topic while every other non-settings type still routes to the membership topic. The broadcast is the fresh group snapshot, whose `MemberDTO` already carries `isInVoice`, so no bespoke presence payload is needed.

TURN credentials come from a member-gated `GET /api/groups/{groupId}/voice/turn-credentials`, gated by reusing `GroupService.getGroup`, which already throws for a non-member. `TurnCredentialsService` always returns a STUN entry so most peers connect directly, and adds a Cloudflare TURN entry only when both a key id and an API token are configured. The Cloudflare key does not exist in any environment yet, so the key-absent branch returns STUN-only credentials with `turnAvailable=false` rather than failing, and the actual short-lived-credential mint against Cloudflare's API is deferred behind the key. Both config values are read from properties with blank defaults, never hardcoded, and the API token is treated as a secret in `.env.example`.

The 8-participant cap is structural, not a new counter. A group is already capped at `Group.MAX_MEMBERS` (8) and only members can join voice, so a voice room can never exceed the group size; the mesh's own per-peer connection budget is a client concern.

Why: relaying over the existing group STOMP layer reuses story 11's authentication, membership, and broadcast machinery instead of standing up a parallel transport for one message shape, and keeping the payload opaque leaves every WebRTC decision where it belongs, in the browser. Handing out STUN unconditionally and TURN only behind a configured key means the endpoint is useful the moment the frontend exists, degrades to direct-only rather than erroring when no relay is provisioned, and needs no code change once the key lands, only configuration. Testing followed the same Mockito-driven approach the group broadcast layer already uses: the relay controller and the routing switch are proven against a mocked `SimpMessagingTemplate` with an `ArgumentCaptor`, and the TURN service's key-absent behavior against a direct constructor call, none of which needs the real network socket this sandbox cannot open.

---

## 2026-09 | Song deletion reversed: a song is independent of any playlist, never deleted for having zero

Decision: removing a song from a playlist only ever unlinks the join row. `PlaylistService.deleteSong` no longer deletes the `Song` row itself under any circumstance, including when that removal leaves it with zero remaining playlists. `checkSongBelongsToPlaylist` also moves off `song.getPlaylists()`'s in-memory collection (a stream filter over every playlist the song belongs to) onto a single repository existence query (`SongRepository.existsByIdAndPlaylistsId`) against the join table directly, since the check only ever needs to know about one playlist, not load them all.

Why: a song is a standalone catalog entity in its own right, not something that exists only in service of being in a playlist. Treating "zero playlists" as a deletion trigger, the prior decision's compromise, still destroys real data the moment a song is unlinked from its last playlist, exactly the kind of destructive surprise that decision was trying to avoid for a song shared across playlists, just triggered by a smaller number of playlists (one) instead of several. A song sitting with zero playlists is a normal, permanent, valid state, not a signal that something needs cleaning up. The access-check query change is a plain efficiency fix: filtering a fully-loaded collection in Java does strictly more work than a direct exists query against the join table for a check that only cares about one specific playlist.

---

## 2026-09 | SongTag replaced by a genre field, reading the settled design mockups back into the backend

Decision: `SongTag` (`PLAYLIST`/`SPECIAL`/`ANIME`) and the `song_tags` table are dropped outright, with no automatic backfill into anything, existing tag data doesn't carry forward. `Song` gets a nullable `genre` string instead, populated later by the metadata pipeline rather than user-submitted, so it's absent from `CreateSongRequest`/`UpdateSongRequest` the same way `confidence` and `metadataRaw` are. `GET /api/enums/tags` is removed with it, there's no fixed enum left to enumerate. Separately, `CardGenerator`'s printed card is redrawn to match the settled look in `docs/design/source/CardOptions.dc.html`: one flat color per card instead of a two-color gradient, rounded corners, a thick border, a hard offset shadow, and only artist/year/title on the face, no tag triangle or country flag (the tag triangle's removal also drops the last thing that read a playlist's color for card rendering, superseding a fixed placeholder color a different PR had introduced there in the meantime). The card/QR export endpoints gain a `PaperSize` parameter (A4, Letter, defaulting to A4), and the page grid is now computed from that paper's real pixel dimensions at 300 DPI instead of a fixed constant that never actually corresponded to a real sheet of paper.

Why: `docs/design/source`'s mockups (built during story 28's design pass, before this schema and before story 28's own implementation phase) were never cross-checked against the current backend when they were made. Going through them now: no mockup shows `PLAYLIST`/`SPECIAL`/`ANIME` or a multi-select tag picker anywhere, `SongDetailLight.dc.html` instead shows a single genre chip next to the year, and no submission-flow mockup lets a user set one, consistent with it being pipeline-derived. `CardOptions.dc.html` explicitly settles the card's visual shape and states plainly what's on it and what isn't. This work is backend only; the frontend side (a real genre/tag input surface, and a still-undesigned print-settings screen for choosing paper size) is deferred to story 28's implementation phase, where the two get reconciled directly against whatever the frontend actually needs instead of guessed at now.

---

## 2026-09 | Story 14's song search is catalog-wide, backend built first

Decision: story 14's search endpoint (`GET /api/songs/search`) searches the whole `songs` table, not one playlist or one user's playlists. It's a plain authenticated top-level route rather than nested under a specific playlist's URL, since a catalog-wide search has no single playlist to check membership against, and needs none of `PlaylistService`'s per-playlist access checks. A query is matched by exact YouTube ID if it parses as a bare video ID or a YouTube link (watch URL, `youtu.be` short link, or embed URL, the same shapes `AddSongForm.tsx`'s `extractYoutubeId` already recognizes, now replicated server-side as `YoutubeLinkParser`), and otherwise as a case-insensitive keyword against title and artist name. This work is backend only, the same split the song-genre-and-print-redesign batch used: wiring `AddSongForm.tsx` to check search results before submission, and building the search UI itself, are deferred to story 28's implementation phase.

Why: the task list's own motivating use case, checking whether a song is already in the catalog before it's resubmitted as a near-duplicate, only makes sense against every song, not one playlist's subset. This mirrors story 16's pgvector dedup check, also catalog-wide against every `VERIFIED` song, so the two dedup paths (plain keyword/link versus embedding-based similarity) end up covering the same scope. Building the endpoint now and the UI later avoids guessing at a search surface against mockups that predate this decision, the same reasoning already applied to the genre field and the printed card.

---

## 2026-09 | Story 16 built: pgvector duplicate detection, similarity threshold, AI microservice database client

Decision: story 16's dedup check runs in `metadata/service.py`'s `resolve_metadata`, before the source-fetch/LLM step. It normalizes `artist + title` (lowercase, diacritics stripped, punctuation removed, whitespace collapsed, the same normalization shape already used for in-round guess matching), embeds the result with `text-embedding-3-small`, and compares it by cosine distance against every `VERIFIED` song's stored embedding. A distance at or below 0.08 (roughly 0.92 cosine similarity) counts as high-confidence: the existing song's data is reused and the LLM call is skipped entirely. Any failure in this check (an unreachable database, an embedding API error) is treated as no match, not a hard failure, so the full pipeline still runs. The core service's Flyway migration `V7__enable_pgvector_and_add_song_embedding.sql` enables the `vector` extension and adds a nullable `embedding vector(1536)` column plus an HNSW cosine-ops index to `songs`; the local dev Postgres image (`backend/docker-compose.yml`) and every Testcontainers-based backend test moved from `postgres:18-alpine` to `pgvector/pgvector:pg18`, the same Postgres major version with the extension binary bundled in. The AI microservice gets its own direct Postgres connection (`ai/app/dedup/database.py`, a new `database_url` setting) using `pg8000`, a pure-Python driver, rather than `psycopg`: `psycopg`'s compiled bindings failed to load under this project's actual Windows development environment (an OS-level Application Control policy blocking the native DLL), while `pg8000` has no native extension to load at all. Both are officially supported by the `pgvector` Python package's own driver adapters, so the switch cost nothing in capability. The AI microservice only ever reads and writes rows through this connection, never DDL, consistent with `CLAUDE.md`'s schema-ownership rule. Storing an embedding for a verified song (`store_verified_song_embedding`) is implemented and tested but has no caller yet: no code path anywhere in the backend today actually promotes a song to `VERIFIED` (story 18's promotion criteria isn't built), so there is no real trigger to wire it to yet. It becomes story 18's natural hook once that promotion flow exists. Story 15's song/playlist join table was an unmerged, un-landed PR when this story was built; today's dedup check only ever compares against `songs` rows directly and doesn't consider playlist relationships at all, so whether a near-duplicate match should behave differently when a song can belong to multiple playlists is an open question, to be revisited now that story 15 has actually merged.

Why: text-embedding-3-small clusters near-identical short "artist title" strings (differing only in casing, punctuation, minor wording, or an upload's extra qualifiers) far tighter than 0.08 cosine distance, while distinct songs land well above it in practice; ARCHITECTURE.md flagged the exact threshold as an open question, and this is a deliberately conservative starting point rather than a value tuned against production data that doesn't exist yet, revisit once real submissions accumulate. Swallowing dedup-check failures rather than propagating them keeps a best-effort optimization from becoming a new way for the whole submission pipeline to fail. Picking a database client that only needs to satisfy this one project's actual development machine, rather than defaulting to whichever driver is more popular in the wider Python ecosystem, avoids a dependency the team's own environment can't reliably load; pg8000 is a mature, actively maintained driver with first-class pgvector support, not a fallback of last resort. Leaving `store_verified_song_embedding` uncalled rather than inventing a fake trigger for it keeps the story's scope to what it actually owns, and having the function already built, tested, and correct removes real work from whichever story wires the real trigger later.

---

## 2026-09 | Owner leave and ownership transfer: leadership passes automatically, and the owner can hand it off at any time

Decision: the playlist owner can leave at any time. If other members remain, the member who joined earliest is promoted to owner automatically as part of that same leave; a playlist with other members left is never without an owner. Separately, the owner can transfer ownership to any current member at any time through a dedicated endpoint; the previous owner is not removed and keeps their existing membership and grants, just without the owner-only powers.

Why: blocking the owner from leaving until everyone else was gone, the prior decision, forced a departing owner to kick or ban every other member first just to leave their own playlist, destroying those memberships as a side effect of an unrelated decision to leave. Automatic promotion by join order gives every playlist a deterministic next owner without asking the departing owner to choose one under pressure. The separate transfer endpoint covers the case where the owner wants to hand off leadership deliberately, without leaving.

---

## 2026-09 | Story 38 observability: everything short of the account-dependent pieces built now, degrading safely to no-op without credentials

Decision: story 38 is split at the boundary of what needs a real third-party account and what doesn't, and everything on the no-account side is built now rather than deferred alongside the account-dependent pieces. The core service uses `spring-boot-starter-actuator` and `micrometer-registry-prometheus`, exposing `/actuator/health` and `/actuator/prometheus`. The AI microservice uses `prometheus-fastapi-instrumentator` for a `/metrics` endpoint and a plain `/health` route. Both services get OpenTelemetry instrumentation: the core service via `opentelemetry-spring-boot-starter` (`io.opentelemetry.instrumentation:opentelemetry-instrumentation-bom` pinned at 2.30.0), the AI microservice via `opentelemetry-instrumentation-fastapi` with a manually installed `TracerProvider`. Both default to producing real in-process spans without exporting anywhere: the core service through `otel.sdk.disabled`, defaulting to `true` until `OTEL_SDK_DISABLED=false` is set; the AI microservice by only attaching an OTLP exporter when `OTEL_EXPORTER_OTLP_ENDPOINT` is actually set. Both services get Sentry SDK wiring (`sentry-spring-boot-4`, `sentry-sdk`), inactive by the SDK's own default behavior whenever no DSN is configured, so `sentry_sdk.capture_exception` and its Java equivalent are safe no-ops until a real DSN exists. Structured logging in both services renders each log line as one JSON object (timestamp, level, logger, message, request id, trace/span id) to stdout, a shape a Loki/Promtail pipeline can scrape without either service depending on a live Loki endpoint to run or be tested; the core service uses a small hand-written Logback encoder rather than a third-party JSON encoder library, avoiding a dependency whose Jackson-version compatibility with this project's already-bleeding-edge Spring Boot 4 stack couldn't be confirmed without a real build. A `CorrelationIdFilter` (core service) and `CorrelationIdMiddleware` (AI microservice) assign or reuse an `X-Request-Id` header per request, attach it to the active OpenTelemetry span as a `request.id` attribute, and a `ClientHttpRequestInterceptor` forwards it onto the core-service-to-AI-service RestClient call. Each metadata source's fetch failure and the OpenAI synthesis call's failure are now logged distinctly and routed through the Sentry capture path, rather than disappearing into the pipeline's generic swallowed `status="ERROR"` response. The Grafana dashboard (request rate, error rate, latency percentiles for both services) is checked in as a dashboard-as-code JSON file at `observability/grafana/hittiguess-overview-dashboard.json`, following Grafana's own dashboard JSON model, ready to import once a Grafana instance exists. Left undone: creating the actual Grafana Cloud account and Sentry project, pointing the built metrics/log/trace pipes at them, the live dashboard itself, uptime monitoring (no production deployment exists yet), and the free-tier usage-limit check (depends entirely on those accounts).

Why: building the account-independent instrumentation now, rather than deferring the whole story until account creation happens, means the moment a Grafana Cloud account and a Sentry project exist, they're pointed at working, tested instrumentation instead of becoming a second, larger implementation task. Every account-dependent task is bounded by a hard rule: agents don't create third-party accounts on the user's behalf. Defaulting every export path to a safe no-op absent explicit configuration means the instrumentation can be merged and run in every environment, including this sandbox's own test suite, without a live collector, Sentry project, or Grafana Cloud account ever being reachable from it.

---

## 2026-09 | Story 38's account-dependent pieces built: Grafana Alloy for metrics, OTLP for logs, two real bugs fixed

Decision: with real Grafana Cloud and Sentry accounts now created, the remaining account-dependent pieces of story 38 are built. Metrics ship through a new Grafana Alloy container (`observability/alloy/config.alloy`, added to `backend/docker-compose.yml`) rather than the application pushing them directly: neither service runs as its own container (`make dev` starts both as plain host processes), so Alloy scrapes `/actuator/prometheus` and `/metrics` through `host.docker.internal` and remote-writes the result to Grafana Cloud's hosted Prometheus. Logs ship through Grafana Cloud's unified OTLP gateway instead of a Loki-specific push path, the same endpoint and credentials traces already use: the core service gets a second Logback appender (`OpenTelemetryAppender`, from the newly added `opentelemetry-logback-appender-1.0`, which needed importing `opentelemetry-instrumentation-bom-alpha` alongside the existing stable BOM since the appender isn't part of the stable one), and the AI microservice gets an OTLP `LoggingHandler` from `opentelemetry-instrumentation-logging`.

Two real bugs surfaced while verifying this against live Grafana Cloud credentials, both AI-microservice-specific, and both fixed here. First, `tracing.py` passed `settings.otel_exporter_otlp_endpoint` directly to `OTLPSpanExporter`'s `endpoint` argument; doing so skips the OpenTelemetry SDK's own per-signal path resolution, which only runs when the SDK reads the endpoint from the environment itself. Every trace export was silently 404'ing against Grafana Cloud's gateway, confirmed by a direct HTTP request against the same endpoint with and without the `/v1/traces` suffix. The fix appends the correct suffix explicitly (`/v1/traces`, `/v1/logs`) rather than relying on environment-variable auto-detection, since `pydantic-settings` loads `.env` into its own `Settings` object, not into the real process environment, so the SDK's own env-reading path was never going to see it regardless. Second, the new logging bridge's handler was initially attached to the root logger, following the OpenTelemetry example almost verbatim; that immediately created an unbounded feedback loop, since the OTLP exporter's own HTTP calls log through `urllib3`, which the root-attached handler re-exports, triggering another HTTP call and another log line, forever. Reproduced directly (the process hung until killed) before fixing it by attaching the handler to the `"app"` logger specifically, the parent of every `logging.getLogger(__name__)` call in this codebase, which sits outside the namespace OpenTelemetry's and urllib3's own loggers use.

Why: Alloy over a direct in-app push avoids adding a second metrics-export code path per service when neither runs as a container Alloy could otherwise scrape without help; one shared agent doing the scraping keeps that logic out of application code entirely. Routing logs through the same OTLP gateway as traces, rather than standing up a separate Loki-specific credential and push path, means one less credential set to manage for a signal Grafana Cloud already accepts over OTLP. Both bugs were caught by testing against real Grafana Cloud credentials rather than trusting the code as written, confirming CLAUDE.md's own testing discipline extends to third-party integrations exactly where they're hardest to verify from unit tests alone: an HTTP call to a real external endpoint, and a runtime feedback loop that only manifests once a handler is actually attached and receiving real log volume.

---

## 2026-09 | Story 44 built: TEST role, Spring profiles as the environment mechanism, startup guard instead of a CI check

Decision: story 44 introduces real Spring profiles (`spring.profiles.active`, wired to the existing `APP_ENV` variable) as the environment mechanism, rather than a hand-rolled property. `EnvironmentGuard.isProduction()` wraps `Environment.acceptsProfiles` and is the one place that defines what Production means; `TestRoleAccessGuard` and `TestAccountSeeder` both go through it. Every `TEST`-role guardrail this story adds only ever disables behavior when `EnvironmentGuard.isProduction()` is true, it never depends on a `TEST`-role row's mere absence. The "startup or CI check" task is built as an application startup guard (`ProductionTestAccountStartupGuard`), not a CI pipeline step: CI has no access to the real production database to check against, so a CI job could only ever check a database that isn't the one the task cares about. The seeded test account's credentials are documented in a new `docs/DEV_SETUP.md` rather than `CONTRIBUTING.md`, since story 36's `CONTRIBUTING.md` hasn't merged into `dev` yet; this content moves into `CONTRIBUTING.md` once that branch merges.

Why: `spring.profiles.active` and `@Profile` are Spring Boot's own supported mechanism for exactly this kind of environment-gated behavior, confirmed against the current Spring Boot 4.1 documentation rather than assumed from memory, and it composes with `Environment` and `@Profile` anywhere in the codebase instead of requiring every new check to re-read a custom property by hand. Reusing the existing `APP_ENV` variable instead of introducing a second, separately-configured environment signal keeps `CookieUtil`'s existing `app.env` check and the new profile check from ever disagreeing about which environment is active. A CI-pipeline version of the "fails loudly" check was considered and rejected: nothing in a CI run has a connection to the actual Production database, so the check that matters can only run where the application itself runs, at its own startup, against its own real connection.

---

## 2026-09 | Story 37 built: song attribution survives account deletion, legal pages are markdown for now

Decision: `Song.addedBy` becomes a nullable foreign key (`V11__make_song_added_by_nullable.sql`). Deleting an account clears `addedBy` to null on every song it submitted instead of blocking the deletion or deleting the songs; `SongDTO.addedBy` and `SongMapper.toDTO` are updated to allow and handle a null value. `deleteUser()` also now applies `leavePlaylist()`'s existing departure logic (delete a playlist the user was the last member of, promote the earliest-joined remaining member to owner if the user owned a playlist others still belong to) once per playlist the deleted user was in, factored into a shared `departFromPlaylist` helper. That helper explicitly deletes the departing membership row through `PlaylistMembershipRepository` rather than relying only on the parent collection's orphan removal: when the departing user's own account row is deleted in the same transaction, Hibernate's flush ordering can otherwise try to null the membership's not-null `user_id` column before it resolves that the row needs deleting outright, which fails the same way the original FK violation did. A new `GET /api/users/me/export` endpoint and `PersonalDataExportService`, separate from the existing playlist-content `ExportService`, return a full GDPR personal-data dump: account fields, every playlist membership, and every submitted song. The privacy policy and terms of service live as markdown at `docs/legal/privacy-policy.md` and `docs/legal/terms-of-service.md`; a cookie-consent notice stays out of scope until story 34 (first-party analytics) ships, since no third-party trackers exist to consent to yet.

Why: a song is already treated as independent of any playlist it belongs to (see the "Song deletion reversed" entry above); letting its submitter attribution survive that same way, rather than blocking account deletion or deleting the song, keeps that same principle consistent across both relationships. Reusing `leavePlaylist()`'s ownership-transfer logic for account deletion instead of inventing separate behavior keeps one rule for what happens when a user stops belonging to a playlist, regardless of why. The GDPR export endpoint stays a separate service rather than an extension of `ExportService`, since that service exists to generate printable playlist PDFs, a different concern that happens to share the word "export." The legal pages stay markdown rather than becoming real Next.js routes because this batch is backend-focused (the bug fix and the export endpoint); wiring them into the frontend's actual page structure is deferred to story 28's implementation phase, the same deferral pattern already used for other backend-first stories in this project.

---

## 2026-09 | Story 36 built: open-source collaboration readiness

Decision: `CODE_OF_CONDUCT.md` adapts the Contributor Covenant, version 2.1, rather than a custom document, with only the enforcement section rewritten for a single-maintainer project instead of the template's committee-based process; reports route to the maintainer's own email. `CONTRIBUTING.md`'s secrets section documents the three variables a new contributor needs sandbox-safe values for to run the app at all (`YOUTUBE_API_KEY`, `OPENAI_API_KEY`, `INTERNAL_SERVICE_API_KEY`), plus `DISCOGS_CONSUMER_KEY`/`DISCOGS_CONSUMER_SECRET` as a fourth, called out separately since it's a real production source (story 25, already shipped) rather than optional, it just degrades gracefully instead of blocking startup when unset. `ai/.env.example` lists several more variables than that: DeepInfra's client exists in code but nothing in the live `resolve_metadata` path calls it yet, story 18 hasn't wired it in, and the rest (Wikidata/Wikipedia bot logins, and the story 20 spike's other candidate providers) are explicitly commented in `ai/.env.example` itself as unused by the production microservice. Documenting setup instructions for those would describe accounts nobody actually needs today.

Why: the Contributor Covenant is the de facto standard for open-source codes of conduct; writing a custom one from scratch would trade a widely recognized document for a bespoke one with no real benefit at this project's scale. Scoping the secrets section to the variables a contributor actually needs, distinguishing "required to start" from "a real source that degrades gracefully" from "not called by production code at all," keeps `CONTRIBUTING.md` honest about what each one actually is, rather than either overstating a spike-only variable's importance or silently omitting a real one.

---

## 2026-09 | Story 27 built: Bucket4j for the core service, a hand-rolled sliding-window limiter for the AI microservice

Decision: the core service adds Bucket4j (`bucket4j-core`, framework-agnostic, no Spring dependency of its own) and applies time-window rate limiting through a single servlet filter, `RateLimitingFilter`, layered after `JwtAuthenticationFilter` in the security chain. Every request is keyed by authenticated user where one exists, by client socket address otherwise, at a general limit of 60 requests per minute. `/auth/login` and `/auth/register` are always keyed by socket address regardless of authentication state, sharing one stricter bucket at 5 requests per minute, since those are exactly the endpoints credential-stuffing and account-enumeration attempts target. The socket address, not `X-Forwarded-For`, is the key in both cases: this deployment has no reverse proxy in front of it to set that header honestly, so it is fully attacker-controlled, and keying on it would let an attacker bypass either limit by sending a different value on every request. This sits alongside `SongMetadataService`'s existing single-in-flight-request-per-user gate on `/api/metadata/song` rather than replacing it, the two solve different problems: one in-flight request at a time versus no more than N requests in a time window. Every 429 the core service returns, the filter's own and the existing in-flight gate's, now uses the app's `ErrorResponse` record; the in-flight gate's `RateLimitExceededException` replaces the `ResponseStatusException` it used to throw, which rendered as Spring's default `ProblemDetail` instead of the app's own error shape. The AI microservice gets an independent limit on `/metadata/resolve`, a hand-rolled in-memory sliding-window counter (`app/rate_limit.py`) keyed by client address at 30 requests per minute, evaluated before the `X-Internal-Api-Key` check so repeated attempts to guess that key are limited too. No new dependency (`slowapi` or otherwise) was needed for it, and no Redis or other shared store either: both services run as a single instance each, so per-process in-memory state is correct, the same reasoning already used for `SongMetadataService`'s in-flight set.

Why: Bucket4j is the standard choice for Spring rate limiting and has no Spring Boot 4 compatibility issues to check, since it depends on nothing from the framework at all. A single filter rather than per-controller annotations covers every public-facing endpoint uniformly and keeps the auth-specific limit and the general limit as one mechanism instead of two. Keying login and register by address unconditionally, rather than falling back to the general per-user/per-IP key logic, matters because an attacker enumerating accounts or stuffing credentials never has a valid session to be keyed by user in the first place. Trusting `X-Forwarded-For` without a trusted proxy actually setting it would have made the limiter worse than not having one for exactly the attack it exists to blunt, a real forwarded-header-aware fallback becomes worth adding once a specific hosting platform (stories 7/8) puts a real proxy in front of this deployment. Standardizing the 429 shape removes the one place in the app where a client had to handle two different error response formats for the same status code. The AI microservice's own limit exists because anyone holding the shared internal API key, not just the core service, can call `/metadata/resolve` directly, and the core service's per-user limiting offers that endpoint no protection at all in that case.

Note, 2026-11-13: partly superseded by 2026-11-06 (per-endpoint auth limits) and 2026-11-01 (proxy header handling). The shared 5 requests per minute login and register bucket and the "no reverse proxy" reasoning are outdated. The Bucket4j choice, the single filter, the 60 per minute general limit, the standardized 429 shape and the AI microservice limit on `/metadata/resolve` still stand.

---

## 2026-09 | Story 33: analytics store is a second Postgres database, not a new store technology

Decision: the append-heavy analytics/event store story 42 already carved out gets provisioned as a second Postgres database, `analytics-db` alongside the existing `db` service in `docker-compose.yml`, rather than a dedicated time-series or event-store technology. It carries its own Flyway migration history under `db/analytics-migration`, run through a separate `DataSource`, `Flyway`, and `JdbcTemplate` wired in `AnalyticsDataSourceConfig`, fully independent of the core service's `spring.datasource`-bound datasource and its V1-V10 migration history. The schema is a single `analytics_events` table (event type, timestamp, JSONB payload), with a typed payload record per event kind in code rather than a dedicated column set per event type. Retention defaults to 180 days, configurable through `analytics.retention.days`, enforced by a daily `@Scheduled` sweep following `GroupExpirySweeper`'s existing shape. Nothing yet calls the write API; story 34 instruments the real event-producing call sites.

Why: this is a solo-developer hobby project already running Postgres through Testcontainers for every other integration test and through `docker-compose` for local development. A second Postgres database keeps both of those working paths unchanged, needs no new technology to operate, back up, or reason about, and still gives the isolation story 33's tests require: two independent connection pools and two independent Flyway histories, so an analytics write cannot touch or block the transactional database's schema or its rows. A dedicated time-series or event-store technology would add real operational and testing weight (a new container to run locally, a new client library, a new set of failure modes) for a project at this scale, with no concrete requirement here that Postgres can't satisfy. A single JSONB-payload table over one table per event type avoids a schema migration every time a new event type is added, at the cost of losing column-level constraints on payload shape, an acceptable trade for a store nothing queries yet.

---

## 2026-09 | All frontend work consolidated into story 28; every other story is backend-only

Decision: story 28 (UI redesign implementation) is the single home for all frontend work. Every other story, including the gameplay stories 9, 12, and 13, is backend-only: its frontend tasks (pages, components, WebRTC/browser-side pieces, frontend tests) are tracked under story 28 and built there, wired against the real backends the prior batches shipped, not built in the story's own batch. A backend story is complete when its backend code and backend tests pass; its inline frontend tasks stay listed for traceability but don't gate that story's batch.

Why: the frontend was the real bottleneck and cross-cutting risk across stories 9, 12, 13, 28, and 30, all of which needed frontend that mostly doesn't exist (the frontend today is auth plus playlist/song CRUD only). Building each story's slice of frontend in its own batch, against a design system story 28 hasn't applied yet and gameplay screens that don't exist, would mean redoing it when story 28 lands. Consolidating every frontend piece into story 28 lets each backend batch be cleanly backend-testable with no frontend dependency, and lets story 28 build the whole UI once against a complete, real backend. This also extends the pattern stories 10, 11, 14, and 46 already used (deferring their frontend to story 28) to every remaining story uniformly.

---

## 2026-09 | Story 34 abuse-visibility event writes are stubbed until story 34 ships

Decision: where a story would write an abuse-visibility event (story 41's flagged-injection event, story 17's report-submitted event, story 27's rate-limit-exceeded event), it writes a stubbed no-op instead, a structured log line marked `TODO: story 34`, rather than a real event. Story 34 (first-party usage analytics, Phase 3) replaces these stubs with real writes into its event pipeline when it ships.

Why: story 34's analytics event store and write path are Phase 3 and not built, but stories 41, 17, and 27 (all earlier) reference writing abuse-visibility events. Blocking those stories on story 34, or pulling a partial story 34 forward, both cost more than a clearly-marked stub. The stub keeps each earlier story's own logic complete and testable (the flag fires, the log line proves it) while leaving one obvious integration point for story 34 to wire, the same deferral shape the project already uses elsewhere.

---

## 2026-09 | Story 41 flagged-injection submissions are rejected outright; story 26 cache skipped

Decision: two open items from earlier entries are settled. A submission whose raw YouTube text is flagged by story 41's prompt-injection check is rejected outright, not routed to manual review; the abuse-visibility event is still written (stubbed per the entry above). Separately, story 26 (cache metadata pipeline results) is not built: its scope-review decision resolves to skip, since story 40's batch YouTube-ID lookup and story 16's pgvector near-duplicate check already cover the exact-repeat and near-duplicate cases, leaving only a rare same-ID double-submit burst that isn't worth a caching layer at the 100-200 user scale.

Why: an attempted prompt injection is evidence of intent, not an honestly ambiguous song, so treating it as disqualifying (reject) rather than sending it to a human matches its nature; a false positive is a recoverable resubmit. Story 26's only unique gap over the two existing dedup paths is a burst of the identical YouTube ID arriving before the first submission persists, a case rare enough at this scale that a whole cache layer with its own invalidation and backend-choice questions isn't justified.

---

## 2026-09 | Story 17 report resolution: uphold semantics without a re-resolution pipeline

Decision: upholding a song's open reports marks those reports upheld and, for a song still in an editable status (`UNVERIFIED` or `MANUAL_ENTRY`), moves it to `MANUAL_ENTRY`. A locked song (`VERIFIED` or `NEEDS_REVIEW`) keeps its year and status unchanged when its reports are upheld; the upheld reports surface it for admin judgment but nothing overwrites the locked year. Dismissing a song's open reports moves them to dismissed and changes nothing about the song. Confirmations are accepted only on `NEEDS_REVIEW`/`MANUAL_ENTRY` cards. A report is allowed on any card, including `VERIFIED` ones.

Why: story 40's re-resolution pipeline does not exist yet, so uphold cannot trigger an automated re-fetch. Routing an editable song to `MANUAL_ENTRY` puts it in the tier an admin fills in by hand, which is the available manual path today. The locked-year rule reuses `PlaylistService.EDITABLE_VERIFICATION_STATUSES` so a report can never do through the back door what a direct edit is already forbidden from doing. The report-submitted abuse-visibility event stays a stubbed structured log line until story 34 ships its event pipeline.

---

## 2026-09 | Story 13 group chat: history bound, deletion cascade, and where the length limit lives

Decision: group-scoped text chat is a `ChatMessage` row (`group_id`, `sender_id`, `content`, `created_at`) in the `chat_messages` table (migration `V14`), scoped to the group's whole life rather than a game session's. Send rides the same STOMP convention story 11 fixed: a client sends to `/app/groups/{groupId}/chat` (`GroupChatController`), and `ChatService` persists the message and broadcasts it to `/topic/groups/{groupId}/chat` through `SimpMessagingTemplate`, serializing with the application `ObjectMapper` the same way `GroupBroadcastListener` does. History is a member-only REST read, `GET /api/groups/{groupId}/chat/messages`, returning the most recent `HISTORY_PAGE_SIZE` (50) messages most-recent-first.

Three points settled here. The history read is bounded to a fixed most-recent page rather than returning a group's entire chat: a group lives at most a short, timer-bounded window and its overlay only ever shows recent lines, so an unbounded read buys nothing and a page size is the honest contract for what a joining or reconnecting client loads. Deletion cleanup is a database-level `ON DELETE CASCADE` on the `chat_messages` group foreign key, not a mapped `@OneToMany` cascade on `Group`: messages are not part of the group aggregate the way `members` is, and loading every message into memory just to delete a group would be wasteful, so the cascade lives in the schema and the expiry sweep's plain `groups` delete carries the messages with it. The 500-character limit is validated in `ChatService` against `ChatMessage.MAX_CONTENT_LENGTH` (which the column length also uses) rather than as a bean-validation annotation, because a STOMP payload does not pass through the REST `@Valid` path; the per-user rate limit (5 per 10 seconds) reuses `RateLimiterRegistry` keyed by group and user, and a breach rejects the send and writes the stubbed `TODO: story 34` rate-limit event through `AbuseVisibilityEvents`.

Why: reusing the existing STOMP destination convention, broadcast indirection, membership check, rate limiter, and stubbed-event pattern keeps chat consistent with the group and report code already on `dev` instead of inventing parallel machinery. The chat overlay UI, unread indicators, and the input box stay with story 28, the single home for frontend, so this batch is backend only.

---

## 2026-09 | Story 45 import from playlist: reuse existing mechanisms, defer the public-source path

Decision: importing songs from one playlist into another links the source playlist's existing `Song` rows into the target through story 15's `song_playlists` join table, using `Playlist.addSong`. Songs already present in the target are skipped rather than re-linked or erroring. The requester must be able to read the source (owner or member, through `PlaylistAccessService.requireRead`) and write to the target (`requireWrite`). The endpoint is `POST /api/playlists/{playlistId}/imports`, where the path playlist is the target and the body carries the source playlist ID. No new schema ships with this story.

The draft tasks described the source read check as accepting a public source (`isPublic`). `Playlist` has no `isPublic` field: public playlists are story 30, which is not built. The public-source path and its test are deferred to story 30 rather than inventing a public flag ahead of that story. Source readability today is owner-or-member, matching every other playlist read in the codebase.

Why: the copy is a catalog-level link operation, not a metadata fetch, so it reuses the join table and the grant checks that already gate every playlist read and write. Building the public-source branch now would require adding the story 30 mechanism early and guessing its shape, so it waits for the story that owns it. The frontend picker is story 28, per the standing all-frontend-in-story-28 policy.

---

## 2026-09 | Story 30 backend: the difficulty model lives in the core service, computed on the fly, with the play-data tier scaffolded

Decision: story 30's difficulty model is built in the core service under `org.dariusturcu.backend.difficulty`, not the AI microservice, because it reads core JPA entities (`Song`, and the story 10 `Round`/`Guess` data) and makes no external call, and because the core service owns the schema the play-derived signal aggregates over. It is computed on the fly with no schema change: the per-song play signal is a grouped aggregate query (`RoundRepository.aggregatePlacementStatsBySong`) over scored rounds, not a stored `SongDifficulty` table or view, so it stays current with no refresh job and needs no migration. `SYSTEM_REFERENCE.md` lists a planned `SongDifficulty` table; it is not needed for the on-the-fly model and is left unbuilt.

A song's difficulty is one score in `[0, 1]`, where lower is easier. `SongDifficultyScorer` blends two signals: the play-derived correct-placement fraction (an easier song is placed correctly on the timeline more often, so difficulty is the complement of that fraction) and a Wikidata sitelinks popularity proxy (a more widely covered song is more recognizable, so a higher sitelinks count maps to lower difficulty). Thin play history is blended with the sitelinks proxy in proportion to how many scored rounds exist, so one lucky or unlucky round does not decide a song's tier; a song with no signal at all sits at the neutral midpoint. Every weight and threshold is a named constant carrying an initial heuristic value, not one fitted against data. No real play data exists to fit them against, so they are the deliberate starting point to tune once real rounds accumulate.

Group difficulty follows the tier: easy takes the lowest individual predicted score so the least experienced player is protected, hard takes a plain average, medium takes the median, matching `GAME_DESIGN.md` and the earlier tiering decision. Difficulty-tuned selection (`DifficultyTunedSongSelector`) scores the verified catalog for a group's players, keeps the songs whose group score bands into the requested tier, and returns them capped at the target card count, reusing the existing `Song` and `Round` repositories. An empty catalog and a tier with no matching songs both return an empty list rather than failing.

The Wikidata sitelinks count is not persisted yet. It exists only in `ai/spikes/wikidata_spike.py`, not in the real metadata pipeline (`ai/app/metadata/`), and the AI microservice never alters schema, so persisting it is a story-23 change to `Song` and the metadata write path. The scorer reads it through an `Optional` seam and falls back to the neutral default while it is absent, so real values flow in with no scorer change once the column and its capture land. The international-scope filter that gates on the same count is deferred with it.

The personalized collaborative-filtering tier is scaffolded, not built. `PersonalizedDifficultyPredictor` is the plug point and `AggregateBaselinePredictor` is the shipped implementation, returning the per-song baseline for every player. A trained model, its retraining job, and the accuracy-versus-baseline monitoring check are deferred: they need enough accumulated `Guess` data to beat the baseline, which does not exist until real rounds are played over time, and inventing tuned values against nonexistent data would be dishonest. The Difficulty-Based generation endpoint, the Custom-mode endpoint, the `Playlist` public flag those depend on, and all frontend are also deferred; the scoring and selection core they call is what this slice builds.

Why: difficulty reads core-owned entities and needs no external call or LLM, so the core service is where it belongs, and computing it from existing rows avoids a table that would need its own refresh path to stay accurate. Naming every weight and threshold as an initial heuristic, rather than presenting fitted numbers, keeps the model honest about the absence of real play data to tune against, and the `Optional` sitelinks seam plus the predictor interface keep the deferred pieces (sitelinks persistence, the trained model) as clean attach points rather than half-wired code.

---

## 2026-09 | Betting is positional, not a blind right-or-wrong flag

Decision: a bet carries a position, the bettor's own chosen insertion index into their own timeline, staked at the same moment as the bet itself and validated in range the same way the active player's own placement already is. The bet only wins if the active player's placement was wrong and that stated position also turns out correct once the song is revealed, checked with the same `isPlacementCorrect` logic used for the active player, applied to the bettor's timeline instead. A wrong stated position discards the card exactly like a round with no bettor at all. `RoundRepository.tryAcceptBet` sets `bettor_player_id`, `bet_placed_at`, and the new `bet_position` column in the same atomic conditional UPDATE, so the position is claimed by the same race-winning bet rather than a separate step. A winning bettor receives only the card, never a bonus token, in every case.

Why: the original `GAME_DESIGN.md` text and the initial story 10 implementation described betting as a blind flag, accepted whenever the active player was wrong with no actual position guess involved, which under-specified what the project owner's own design mockups always showed: the bettor staking a token between two specific cards on their own timeline. This closes that gap rather than reversing a prior deliberate decision. The reveal mockup's "+1 token" reward for a correct bet is confirmed wrong and is not implemented; the only reward for a correct bet is the card.

---

## 2026-09 | Betting targets the active player's shared timeline, one bet per interval, not one bettor per round

Decision: the previous entry's model, one bettor per round staking a position on their own separate timeline, is wrong and is superseded by this entry. Every bet is placed against the ACTIVE PLAYER's own timeline, the same one the active player locks their own guess into and the one every other player is already looking at during that round. During the 15-second betting window, multiple players can each place a bet, at the same time as each other, as long as each picks a different gap in the active player's timeline than every other bettor and none of them pick the gap the active player already locked in. A round can end with zero, one, or several accepted bets, one per distinct gap; a player still can't bet twice in the same round, still can't bet if they're the active player or DJ, and still needs a token, deducted immediately on acceptance. A `Bet` entity (`round`, `player`, `position`, `placedAt`) replaces the single `bettorPlayer`/`betPosition`/`betPlacedAt` columns on `Round`; the `bets` table's `(round_id, position)` and `(round_id, player_id)` unique constraints are what make accepting a bet concurrency-safe now, in place of the single conditional `UPDATE` `RoundRepository.tryAcceptBet` used before: `BetRepository.insertBet` does a plain `INSERT`, and a unique-constraint violation, caught as `DataIntegrityViolationException`, means the bet wasn't accepted, the same outcome the old zero-row `UPDATE` produced. Since exactly one gap in the active player's timeline is objectively correct for the revealed release year, and no two bets share a gap, at most one bettor can ever be sitting on it. If the active player's placement was wrong and a bettor is on that gap, that bettor wins the card, not the active player; it lands on the WINNING BETTOR's own timeline, at wherever it objectively belongs there, computed automatically rather than chosen by the bettor. Every other accepted bettor loses their token for nothing.

Why: this was surfaced directly by the project owner reviewing the first version of this fix: "not one bet per round. one bet per interval, and you can't bet on the interval that the active player guessed," on the active player's own timeline specifically, "when a player is playing, everyone sees that player's timeline, and that's where the other people bet," confirming a rule already settled during the project's own design planning that the first pass had gotten wrong. Modeling bets as a list against a shared timeline, rather than a single column against each bettor's own, is what makes "several people can watch and bet on the same round" representable at all.

---

## 2026-09 | Story 40: playlist-link expansion lives in the AI microservice, progress is a per-user STOMP channel

Decision: expanding a YouTube playlist link into its video IDs (`playlistItems.list`) is built in the AI microservice, alongside the existing single-video YouTube integration, not in the core service. `fetch_playlist_video_ids` in `ai/app/metadata/sources/youtube.py` paginates through `nextPageToken`, and `POST /metadata/playlist-video-ids` exposes it internally, gated by the same `X-Internal-Api-Key` check `/metadata/resolve` already uses. The core service calls it through a new `PlaylistExpansionService`, which also owns merging the expanded IDs with whatever IDs or links a caller submitted alongside the link, deduplicated. Both catalog-seeding paths use it: `BulkImportService.importImmediately` and `CatalogSeedingService.enqueue`'s new `AdminCatalogSeedingRequest` overload. A link that doesn't parse to a valid playlist, or an upstream fetch failure, raises `PlaylistImportException`, mapped to a 400 by `GlobalExceptionHandler`, rather than the import silently proceeding as if the link had been ignored.

Live per-song progress for the on-the-spot bulk-import path (`ImportPlaylistProcessingDark.dc.html`'s per-row states) is a new per-user STOMP channel, not polling. `BulkImportService` publishes a `BulkImportProgressEvent` for every submitted video ID as its resolution loop reaches it; `BulkImportProgressListener` forwards each one to `/user/queue/bulk-import-progress` through `SimpMessagingTemplate#convertAndSendToUser`, the per-user counterpart to `GroupBroadcastListener` and `SessionBroadcastListener`'s per-group and per-session broadcasts. This is new ground for the STOMP layer: `WebSocketConfig` previously registered only `/topic` as a broker prefix, which routes broadcasts but not the `/queue`-prefixed destination Spring's `UserDestinationMessageHandler` rewrites a per-user send into, so `/queue` is now registered alongside it. The admin catalog-seeding backlog does not get this channel: `AdminCatalogBacklogDark.dc.html` shows a backlog-count and quota summary rather than live per-item progress, so its enqueue endpoint stays synchronous request-response.

Why: the AI microservice is the only place in the system with YouTube Data API access, so a second, redundant integration in the core service would duplicate what already exists rather than extend it. A dedicated `PlaylistExpansionService` keeps playlist-link handling in one place both catalog-seeding paths share, instead of each reimplementing the expand-and-merge step. Per-user STOMP delivery matches what a bulk import actually is, one user's own request, rather than reusing a broadcast pattern built for shared group or session state; polling was rejected because the mockup calls for rows updating live as each song resolves, not on a refresh interval.

---

## 2026-09 | Story 30 public playlists: publish/unpublish, browsing, and saving without membership

Decision: `Playlist` gets a `boolean isPublic` field, default false, added by migration `V15`. Publishing is two owner-only endpoints, `POST /api/playlists/{playlistId}/publish` and `POST /api/playlists/{playlistId}/unpublish`, rather than a single toggle: this controller already models every other owner-only state change (promote, kick, ban) as its own named action per existing state rather than a generic toggle, so publish/unpublish follows the same shape instead of introducing a different one next to it. Both call `PlaylistAccessService.requireOwner`, the same check `updatePlaylist` and the member-management endpoints already use.

`PlaylistAccessService.requireRead` itself is extended to pass for any playlist with `isPublic` true, regardless of ownership or membership, rather than adding a separate public-read path alongside it. Every existing playlist read, including story 45's import source check, already calls `requireRead`, so extending the one check makes a published playlist readable and importable everywhere that check already gates, with no separate wiring per call site. This also resolves story 45's deferred task: importing from a public playlist the requester neither owns nor is a member of now works, with no change to `PlaylistImportService` itself.

Browsing is `GET /api/playlists/public`, open to any authenticated user, returning every playlist with `isPublic` true via a new `PublicPlaylistSummaryDTO` (id, name, color, songCount, and the owner as a `UserSummaryDTO`, the same DTO `SongDTO.addedBy` already uses). `PlaylistSummaryDTO` is left alone rather than extended with owner info, since its existing callers (a user's own playlist list) have no use for it.

Saving a public playlist into another user's library is a new `SavedPlaylist` entity (`user`, `playlist`, `savedAt`), its own `saved_playlists` table with a unique constraint on `(user_id, playlist_id)`, deliberately independent of `PlaylistMembership` and `PlaylistBan`: no grants, no per-playlist identity, no kick/ban interaction. `POST`/`DELETE /api/playlists/{playlistId}/save` and `GET /api/users/me/saved-playlists` are open to any authenticated user. Saving rejects a non-public playlist, the caller's own playlist, and an already-saved playlist, all as `ConflictException`, matching how `PlaylistService` and `UserService` already surface rule violations (an already-existing membership, a target that's already the owner). An already-saved playlist is treated as a conflict rather than a silent no-op, consistent with `joinPlaylist`'s existing already-a-member conflict.

Why: reusing `requireOwner` and `requireRead` instead of new checks keeps public playlists inside the access model every other playlist operation already goes through, rather than adding a parallel one. Modeling saving as its own entity instead of a flag on `PlaylistMembership` or a degenerate membership row keeps the two concepts, a bookmark versus real access, from ever being confused at the code level. This is a narrow, independently-decided slice of story 30, built ahead of the rest of that story, which stays open pending the difficulty-generation scope; see `PROJECT_STATE.md`'s story 30 row.

---

## 2026-09 | Admin report resolution can override a locked song, superseding the uphold-only lock rule

Decision: `POST /api/admin/song-reports/{songId}/uphold` is replaced by `POST /api/admin/song-reports/{songId}/resolve`, taking a `ResolveReportRequest` (`correctedYear`, nullable, and `verificationStatus`, required, one of `VERIFIED`/`NEEDS_REVIEW`/`MANUAL_ENTRY`). Resolving a song's open reports marks them upheld and applies the admin's chosen year and status unconditionally, including on a song currently `VERIFIED`. This supersedes the 2026-09 "Story 17 report resolution: uphold semantics without a re-resolution pipeline" entry's rule that a locked song's year and status stay unchanged when its reports are upheld, and narrows the "once locked, no code path may overwrite the year" rule from the story 18 lock-evaluation entries to exclude this one specific admin-driven path. Every other path, including a report simply being upheld with no explicit admin override, still respects the lock: `EDITABLE_VERIFICATION_STATUSES` is removed from `SongReportService` entirely since the resolve path no longer checks it and nothing else in that class needs it.

Why: `docs/design/source/AdminReportQueueDark.dc.html`'s admin report-resolution screen shows a song explicitly labeled "currently locked at 1983, VERIFIED" with an editable year field and a verification-status dropdown submitted together through a single "Resolve" action, and the project owner confirmed directly, after this contradiction with the standing lock rule was raised, that the design is the correct one. An admin manually resolving a report is the deliberate human review step the lock rule was always meant to route disputed `VERIFIED` songs into, story 40's automated re-resolution pipeline does not exist to do it any other way, so the lock has to yield to that one explicit, admin-driven action rather than leaving a correctly-identified wrong year permanently stuck.

---

## 2026-09 | Test account seeding grows from one account to three

Decision: `TestAccountSeeder` (story 44) now seeds three fixed `TEST`-role accounts (`test-agent-1`/`2`/`3@hittiguess.local`) instead of one, each idempotent independently. `seedTestAccount()` becomes a private per-account helper; the public entry point is `seedTestAccounts()`, iterating a `List<TestAccount>` record rather than three parallel constants.

Why: testing a real multiplayer round needs three genuinely separate, simultaneously logged-in sessions, one DJ, one active player, one other player, not one account reused across browser tabs, which shares cookies and can't hold three independent WebSocket connections at once. Three fixed, reusable accounts let an agent or a Playwright script log in as all three at once without registering throwaway accounts per run, the same reasoning that motivated one reusable test account in the first place.

---

## 2026-09 | Story 50 auth hardening: login blocks unverified accounts, totpSecret stays a plain column, and the 2FA login step uses a scoped JWT

Decision: an unverified local account (`emailVerified` false) cannot log in at all; `AuthService.login` throws `EmailNotVerifiedException`, mapped to 403 with a message distinct from `BadCredentialsException`'s 401, so a future frontend can tell the two apart without parsing text. This is the task list's own stated simpler default and nothing in the real code argued against it: there is no existing partial-access mode for an unverified account to fall into, and gating every downstream endpoint individually would be far more code for the same outcome. `POST /auth/register` no longer logs the caller in immediately; it creates the account, sends the verification email, and returns `AuthResponse` with no cookies set, since auto-login would otherwise hand out a working session to an account the login endpoint itself would reject a moment later. Existing accounts are backfilled `emailVerified = true` by migration `V18` (`ADD COLUMN ... DEFAULT TRUE`, then the default flipped to `FALSE`), since they already log in successfully today and retroactively locking them out on deploy would be a regression, not hardening.

`totpSecret` is a plain, unencrypted column on `User`. This codebase has no existing encryption-at-rest primitive for any column (`JWT_SECRET`, refresh tokens, and password hashes all rely on hashing or transport security, never column-level encryption), so adding one here would be new infrastructure built for a single field rather than a project-wide pattern, disproportionate to this story's scope. The safeguard is that no DTO or API response ever serializes `totpSecret` (covered by its own test), the same boundary `RefreshToken`'s hashed token and `User.password` already rely on. A database compromise that reaches `totpSecret` already reaches `password` and every refresh token, so this column is not a materially weaker link than what already sits next to it.

The intermediate two-factor login token is a JWT signed with the same key as the real access/refresh tokens, carrying `userId` and a `tokenType: "two_factor_pending"` claim, five minutes' expiration (`jwt.two-factor-pending-expiration`), issued by `JwtUtil.generateTwoFactorPendingToken`. It is never accepted by `JwtAuthenticationFilter`, which only reads the `access_token` cookie and skips `/auth/**` entirely apart from the three endpoints that need a real session (`/auth/2fa/setup`, `/confirm`, `/disable`); `AuthService.verifyTwoFactor` is the only code path that ever inspects a pending token, and rejects one missing the `tokenType` claim outright. A new claim on the same JWT shape was chosen over a second token store (a database-backed pending-login table) because the pending token is short-lived and stateless by nature, an intermediate step that either completes or expires, with nothing worth persisting if it never gets used.

`/auth/resend-verification`, `/auth/password-reset/request`, and `/auth/2fa/verify` were added to `RateLimitingFilter`'s existing IP-only strict bucket alongside `/auth/login` and `/auth/register`. The task list named only the first explicitly, but a second-factor code is a 6-digit brute-force target and a password-reset request sends a real email on every call; both fit the same rationale the login/register bucket already exists for, and leaving them on the general 60-per-minute limit would be a real gap in an "auth hardening" story.

Why: each of these is a real fork in the code that the task list left to judgment rather than a change the task list already settled. Blocking login outright is the simplest rule that actually stops an unverified account from doing anything, and pairing it with no-auto-login-on-register closes the one path that would have quietly defeated it. Plain-column `totpSecret` matches the security posture already implicit in the rest of the schema instead of introducing a one-off encryption scheme with no other column to share it with. A claim on the existing JWT keeps the two-factor login step stateless and consistent with how access and refresh tokens already work, rather than adding a new table and cleanup job for a value that lives for at most five minutes.

---

## 2026-09 | Story 28's retheme-only rule is superseded for pages whose mockup layout differs from the existing page

Decision: two implementation passes at story 28's existing pages both applied the new colors, fonts, and spacing tokens on top of the current pages' unchanged layouts. Several pages' mockups use a different structure than what already exists, most visibly the playlist list, where the mockup is a narrow icon-only nav rail next to a grid of cover-art cards and the app is a full sidebar with a text list and an empty content area. No token or class change turns one layout into the other. `docs/FRONTEND_IMPLEMENTATION_GUIDE.md` now governs implementation: a page's mockup is the literal spec for its structure, not only its styling, and a page gets rebuilt to match that structure rather than kept as-is and restyled, whenever the two differ. shadcn primitives are still required for every form control, button, dialog, and table; only the retheme-only constraint on overall page layout is lifted.

Why: the project owner's standing rule is that the design mockups are authoritative over existing backend or frontend code whenever the two disagree, and retheme-only silently overrode that rule for page structure specifically. A page that keeps the old layout and only changes its surface styling does not satisfy "the design is authoritative," no matter how closely the color and font tokens match, and two rounds of exactly that approach were rejected on review for looking like "the old version with a skin on top of it."

---

## 2026-09 | Metadata locks include corroborated Wikipedia and one-year source clusters

Decision: after the three structured sources fail their initial exact lock, Wikipedia is extracted as before. The pipeline promotes a result to `VERIFIED` without four-source reconciliation when at least three of the four source years agree exactly. It also promotes when at least three non-null source years all fall within a one-year range, using the earliest year. The existing earliest-candidate extraction rule remains unchanged.

Why: corroborated source evidence resolves these cases without paying for reconciliation, while a one-year range stays within gameplay tolerance. Requiring every available candidate to stay in that range prevents a distant outlier from being silently accepted.

---

## 2026-09 | Story 30 sitelinks persistence: nullable count column, separate count fetch, unknown stays null

Decision: `songs` gains a nullable `wikidata_sitelinks_count` integer column (`V21`), populated by both song persistence paths (`SongResolutionService` for pipeline-resolved songs, `PlaylistService` for user-confirmed creations). The AI microservice resolves the count with a dedicated `wbgetentities` call asking for `sitelinks` only, against the track candidate's entity id, rather than widening the existing labels and claims lookup, and threads it through `SongMetadataResult` into `AiMetadataContent` and `SongMetadataResponse`. A failed lookup resolves to null, never zero, and the difficulty scorer treats null as the neutral midpoint. The international-scope cutoff stays undecided until real catalog data exists to check a value against; the scorer's existing minima keep their heuristic values.

Why: a sitelinks payload carries every linked edition's full entry, so folding it into the lookup that runs for every candidate would bloat a call whose result is otherwise small, while the count is only ever needed for the single track entity. Null for unknown keeps a song with no capture history (everything resolved before this column existed, plus any failed lookup) from skewing easy or hard; zero would read as maximally obscure, which is a claim about the song, not a statement that nothing is known. Persisting through both creation paths matters because user-confirmed songs bypass the resolution service entirely.

---

## 2026-09 | Story 30 session starts: preview-then-confirm generation, staged pools, admin-only

Decision: Difficulty-Based starts split into a side-effect-free preview (`POST /api/groups/{groupId}/session/generate`, tier plus target count in, song previews out) and a confirm (`POST .../start-with-songs`, reviewed ids in), with Custom-mode (`POST .../start-custom`, exactly one of a playlist id or a pasted playlist link) beside them. All three are group-admin-only, matching the legacy start. The preview returns identity and release facts only, never the youtubeId the round flow withholds until the reveal. The confirmed or custom song ids reach the session through an in-memory staged pool keyed by groupId (`PendingSessionSongPool`, mirroring `SessionResultsStore`): the endpoint stages the pool, then runs the unchanged group lock and broadcast, and the existing start listener consumes the staged pool exactly once when the broadcast fires. A start that fails before the broadcast discards its staged pool, so nothing leaks into a later start. A pasted playlist link expands to video ids and maps each to its catalog song, skipping videos with no match; a link with no matches at all is a conflict, not an empty session. The international-scope cutoff for generation is 5 sitelinks, an initial heuristic to tune once real catalog data exists.

Why: previewing without starting is what the review step needs, and revalidating the confirmed ids on the way in keeps a stale or hand-edited review from starting a broken session. Routing through the existing lock and broadcast keeps every client in sync exactly the way the legacy start does, instead of growing a second session-creation flow with its own sync semantics. Withholding youtubeId from the preview respects the same rule that keeps it out of round state before the reveal. Skipping unknown videos rather than failing the whole link treats a playlist with some uncatalogued tracks as usable, while failing on zero matches tells the admin plainly there is nothing playable.

---

## 2026-09 | Pixel-art image rule: pixelized uploads stored as database bytes

Decision: playlist covers and profile pictures upload pixelized and persist as normalized PNG bytes in the database (`playlists.cover_image`, `users.avatar_image`, `V25`), never as hotlinked originals. The client shrinks uploads onto a 32-pixel grid with smoothing off; the server re-validates (decodable image, at most 64 pixels per side, 256KB cap) and normalizes to PNG before storing. Cover writes require playlist write access; both reads are public so plain image elements can load them without credentials, which pixel art needs and which is safe because the bytes carry no private data. Playlists without a custom cover keep the song-thumbnail mosaic, users without an avatar keep their initial.

Why: hotlinked originals leak whatever the source serves over time and bypass any size discipline, while tiny PNG bytes keep image storage inside the schema the core service already owns. Client-side pixelization sets the style, server-side validation keeps a hostile client from storing anything else. Public reads follow from how browsers load images, not from a judgment that covers are public content.

---

## 2026-09 | OAuth returnTo: additionalParameters round trip, validated on both ends

Decision: the invite returnTo survives Google sign in inside the OAuth2 authorization request itself. The login and register pages append a validated returnTo to the `/oauth2/authorization/google` link, a request resolver carries it into the saved authorization request's additionalParameters (persisted by the existing cookie repository), and the success handler reads it back and appends it to the frontend redirect. The redirect handler routes to the validated value instead of the fixed library path. Validation is same origin absolute paths only, applied when the link is built, when the request is saved, and when the redirect is sent, so a crafted value is dropped at each step rather than trusted once.

Why: the authorization request cookie is the only state that spans the round trip to the provider, so anything else (a query param on the start link alone, a request attribute) is gone by the time the callback runs. Keeping the value inside that request reuses the persistence the flow already has instead of adding a second cookie with its own lifetime and cleanup. Triple validation keeps each side safe on its own: the frontend never builds an off site link, the backend never saves or redirects to one.

---

## 2026-09 | Export duplex interleave replaces the combined single-face mode

Decision: the combined card face (QR printed beside the answer) is removed, and the third export mode is an interleaved duplex PDF: info page, matching mirrored QR page, next info page, and so on in natural order. The separate info and QR files keep their manual flip-the-stack behavior, including the QR sheet-order reversal. The interleaved file skips that reversal so a printer's native double-sided mode lines each pair up in one pass.

Why: a QR on the same face as the answer removes the hiding half of a physical card game. Interleaving keeps the per-card mirroring that aligns backs to fronts while letting the printer, not the user, handle the duplexing.

---

## 2026-09 | Group invite preview mirrors the playlist one

Decision: `GET /api/groups/invites/{inviteCode}/preview` returns member count and members with no authentication, mirroring the playlist preview endpoint, and both join pages render an invalid-link screen off the preview error instead of a form with placeholder data.

Why: a dead code should read as dead before the join click, not after it. The group page had no preview to gate on, so it gets the same endpoint shape rather than a different error path.

---

## 2026-09 | Featured artists ride a structured list, not the title string

Decision: the precheck prompt extracts featured credits into a `featured_artists` list while the title keeps only the song name, and the Java side persists them as `FEATURED` song-artist rows behind the `MAIN` one. Card rendering already reads those roles, so no card change was needed.

Why: embedding the credit in the title leaks the answer onto the card face and collapses two roles into one string every downstream reader would have to re-parse. A list keeps the split where the model already made it instead of reconstructing it with string matching later.

---

## 2026-09 | YouTube import progress lives on its own page with a slim playlist banner

Decision: the YouTube import page keeps the job open in place with a progress bar and per-song checklist instead of redirecting to the playlist, the playlist song list refetches as items finish rather than once at the end, and the sidebar indicator links to that progress page. The playlist banner trims to a single line linking there.

Why: redirecting away hid the only view that shows per-song state, and a banner with thumbnails duplicated what the sidebar and the page already cover. One progress view plus a pointer to it keeps all three surfaces consistent.

---

## 2026-09 | Import progress resumes from storage, 404 alone means done

Decision: the YouTube import page seeds its started state from the stored active-import job for that playlist, and only a 404 from the active-job poll counts as completion. Any other fetch error keeps the last known items on screen with a retrying note while the five-second poll continues.

Why: a stored job is the only record that survives a reload, and the backend answers 404 exactly when no job is active. Treating every error as done turned a blip into a false completion, while the job kept running server-side.

---

## 2026-09 | Dedup match carries artist lists split by role

Decision: the verified-song similarity query aggregates artist names into main and featured arrays by role instead of one comma-joined string, and the match, precheck, and result schemas carry both lists end to end. Structured-source queries and LLM prompts take the mains joined for display; persistence writes one row per name.

Why: the joined string collapsed roles the game needs apart, and a name containing a comma would have split wrong on the way back. Arrays keep the database's own role split intact through the fast path instead of reconstructing it.

---

## 2026-09 | STOMP subscriptions are authorized, and voice signals go to one user

Decision: every STOMP SUBSCRIBE passes through `StompSubscriptionAuthorizationInterceptor`. A `/topic/groups/{groupId}/...` topic needs group membership, a `/topic/sessions/{sessionId}/...` topic needs a player in that session, and a `/user/...` destination is always allowed because Spring resolves it to the subscriber's own session. Anything else is refused, including a direct subscription to a resolved per-user `/queue` destination. `VoiceSignalingController` now delivers each signal only to its target member on `/user/queue/groups/{groupId}/voice-signal` through `convertAndSendToUser`, and refuses a target outside the group. The group voice topic keeps carrying voice presence only. This supersedes the fan-out part of the story 12 entry above.

Why: authenticating CONNECT alone let any signed-in user subscribe to another group's chat, voice, settings, and membership topics, or another session's round topic, by guessing an id. Signals carry players' network addresses, so broadcasting them to the whole group exposed every member's addresses to every other member. The broker's user-destination support was already configured for bulk import progress, so the reason the entry above gave for fanning out no longer holds.

---

## 2026-09 | The AI service installs from a uv lockfile

Decision: `ai/uv.lock`, generated by `uv lock`, pins every direct and transitive dependency of the AI service, including the dev extra. CI installs with `uv sync --locked --extra dev` and runs the tests through `uv run --locked`, so a lockfile out of step with `pyproject.toml` fails the build instead of resolving fresh versions. `pyproject.toml` keeps its version ranges, and `uv lock` is rerun whenever one changes.

Why: the service had only unpinned `>=` ranges and no lockfile, so every install could resolve different versions, builds weren't reproducible, and there was no fixed set of versions to audit. uv reads the existing `pyproject.toml` unchanged and creates the same `.venv` the Makefile already runs from.

---

## 2026-09 | Game sessions recover from restarts and no longer stall

Decision: a player counts as connected while any of their sockets is subscribed to the session's round topic, and subscribing marks them connected again. A session needs at least players times the win condition in songs to start, and when the queue runs out it completes on the current standings. Each round has a three-minute placement deadline; an idle active player's card is discarded like a wrong placement with no bets, without marking them Left. Skip betting is open only to eligible bettors, and the window closes once every eligible bettor holding a token has bet or skipped. On startup, each in-progress session's current round timer is rescheduled from the round's stored timestamps, every player starts disconnected until a socket subscribes again, and the auto-abandon timer is armed. Completed session results are stored in the session_results table. A guess's result goes only to the guesser, and a player's first correct artist or title is broadcast without the answer.

Why: the reconnect path had no caller and every socket close counted as a disconnect, so a reload got an active player marked Left and could abandon a live session. An empty queue threw inside the scheduled advance and left clients on the reveal. Timers and results lived only in memory, so a restart stranded rounds. An idle but connected active player held the round forever, and any single player could end everyone's betting window. The placement deadline is generous because the active player listens through YouTube's ads first. The song minimum gives every player enough turns for a game with good placements to reach the win, and matches the set size the lobby already generates for difficulty starts. The skip rule follows GAME_DESIGN.md: the button ends the window early when no one wants to bet.

---

## 2026-09 | Shared songs, covers, member identity, and results are access-checked

Decision: a song can be edited directly only by someone who can write every playlist holding it; anyone else reports a correction instead. A playlist's custom cover needs the same read access as the playlist. A member's per-group display name is 1 to 30 characters with no control characters, and a per-group avatar URL must be an https Google profile image. A group's stored session results can be read only by the users who played that session.

Why: a song row is shared across playlists, so one playlist's writer could change a song everywhere it's used. The cover endpoint was public, exposing private playlists' covers by id. Every member's browser loads a member's avatar URL, and Google profile images are the only avatar URLs the app produces, so any other host would only serve tracking or abuse. Group ids are sequential, so an unchecked results endpoint let anyone read any group's results.

---

## 2026-09 | Imports are capped and metered, and group admins can remove members

Decision: an import holds at most 200 songs, on both the on-the-spot bulk import and the background playlist import. Each user gets 500 new songs resolved per UTC day across both paths, counted in the import_quota_usage table and reserved in one statement before any paid lookup starts; songs already in the catalog don't count. The bulk import checks write access to its target playlist before any lookup. Uploaded images are refused from their header's declared dimensions before any pixel data is decoded. Join codes allow ten attempts per user per ten minutes. A group admin can remove another member while no game session runs; the removed user can't rejoin that group, and their open sockets are closed after the removal commits.

Why: every new song costs OpenAI and YouTube calls, and both import paths accepted unbounded lists, so one user could run up the bill without limit. The reservation is atomic so concurrent imports can't together pass the day's limit. Four-letter join codes are guessable, and without removal an unwanted joiner could only be escaped by abandoning the group. A STOMP subscription is authorized only when it's made, so a removed member would keep receiving group messages until their socket closed; closing it forces every subscription through the membership check again.

---

## 2026-09 | Batch 7 preserves explained refusals and hides unexpected failures

Decision: the global handler preserves `ResponseStatusException` status and reason, returns 403 for `AccessDeniedException`, returns 400 with its message for `IllegalArgumentException`, which services throw for a request they refuse as invalid, and keeps the existing explicit exception mappings. Other runtime failures are logged server-side and return a generic 500 message. OAuth `returnTo` values are accepted only as slash-prefixed paths without backslashes, control characters, or a protocol-relative prefix. Production startup requires a Resend API key, while environments without a key silently skip email delivery and never write a token-bearing link to logs.

Why: explicit refusals are user-facing state that the frontend already shows. Infrastructure failures are not safe client detail. Browser URL parsing treats a backslash after a slash as an authority boundary and strips tabs and newlines, so path-prefix checking alone does not establish a local redirect. Email tokens grant account access and cannot appear in logs.

---

## 2026-09 | Batch 8 uses response headers and transactional locks for low-risk hardening

Decision: the frontend sends a CSP that permits the API origin and matching WebSocket origin, YouTube thumbnails, Google avatars, self-hosted fonts, browser media blobs, and Next inline scripts, plus `unsafe-eval` in development only, which React needs there. Production disables Springdoc. The AI service rejects an empty internal key at startup, uses a constant-time comparison, and exposes neither docs nor metrics. CSV formula prefixes are escaped with an apostrophe. Group joins lock the matching group row pessimistically before capacity is checked, through dedicated finders so read-only lookups such as the invite preview never take the lock.

Why: each CSP origin corresponds to a current runtime dependency. The group lock serializes joins on the only row whose member count establishes capacity. Documentation and metrics are not public endpoints for the AI service.

---

## 2026-09 | Rounds are full passes, games end at a round's end, and guessing is one shot per field

Decision: a round is one full pass through the active-player rotation; each rounds row is a turn inside it, and the round number shown to players advances once the rotation reaches a player who already had a turn in the current round. Reaching the win condition no longer ends the game on the spot: the game completes when the round in which anyone reached it closes, and all results use competition ranking, so players tied on cards, artists guessed, or titles guessed share a place. Players start with two tokens. The title gets one guess per turn. Artists are guessed one at a time: a correct artist counts and allows another, a wrong one closes artist guessing for the turn, and repeating an artist already guessed is refused. The active player earns one token per turn for the title plus at least one artist. When a session ends, the ended event carries the group id, the group broadcasts that it's open again, and the results screen reads the group from its URL. This supersedes the "fully correct guess, both artist and title" token rule and the single-turn round of the earlier gameplay entries.

Why: from playtest feedback. Ending mid-round gave players earlier in the turn order an extra turn over the rest, and it ruled out ties. Songs with several credited artists made "every artist" nearly unreachable, and unlimited resubmissions turned guessing into brute force. Sessions are purged when they end, so a client that learned about the end by refetching the session got a 404 and was stuck on it.

---

## 2026-09 | LAN playtests with voice run behind a local HTTPS proxy, and the DJ's audio share starts from the YouTube click

Decision: a LAN playtest that needs voice runs `scripts/lan-https-proxy.mjs`, a dependency-free Node proxy that serves one HTTPS origin on the LAN address with a keytool-generated self-signed certificate and forwards backend paths (`/api/`, `/auth/`, `/ws`, the OAuth handshake, API docs) to the Spring Boot service and everything else to the Next dev server. The DJ's "Open on YouTube to play" click requests the tab-audio capture first and then opens YouTube in its own named window with the opener link cut; phones keep the plain link to the YouTube app. A player's signalling socket connects before the join is announced. The voice sidebar keeps the left sidebar's 76px width in every state and shows only on the group lobby page or while its player is in the call.

Why: browsers expose `getUserMedia`, `getDisplayMedia`, and the Clipboard API only on secure origins, so voice and audio sharing could never work over the plain-HTTP LAN address. One proxy origin means one certificate to accept, no cross-origin API calls, and no TLS setup in either service. The capture request needs the click's user activation, so it goes before the window opens, and a separate window keeps the picker visible in the game window. Announcing the join first let other members send their offers before the joining socket was listening, so the first connection attempt was always lost and voice waited on the eight-second retry.

---

## 2026-09 | Every user YouTube import runs on the fast tier, in parallel, and the patient tier rechecks it

Decision: every user import of YouTube videos, the background playlist import and the on-the-spot bulk import alike and whatever its size, resolves new songs on the fast tier from the earlier two-tier entry, with no size threshold. The AI service exposes it as two calls: `/metadata/identify` (YouTube fetch, hard filter, verified-duplicate check, and the pre-check LLM call) and `/metadata/date-fast` (a provisional year from one lane, MusicBrainz or Wikipedia plus LLM extraction, whichever frees up first given the work in flight, falling back to the other lane when the first finds nothing). The backend dispatches every new song's identify call at once onto a bounded pool, and each song moves to its year lookup the moment its own identify returns, so no song waits on another. Each source's pacing in the AI service reserves request slots under a lock, so parallel songs queue at the source's documented pace instead of bursting. A resolved song joins the playlist immediately and is saved UNVERIFIED, then queued as a `FAST_TIER_RECHECK` backlog row carrying its provisional year; the patient drain records its own year beside it, and the admin backlog lists both with a run-now drain. A song neither lane can date goes through the full pipeline inline and isn't rechecked. A manually added song is queued as a `USER_ADD_RECHECK` the same way. Every existing limit still holds: the backend paces its own fast-tier calls to the AI service's per-minute cap, the full-pipeline fallback runs one song at a time to stay inside `/metadata/resolve`'s 30 a minute, a source's cooldown or back-off holds its shared pacer for every caller, the import page polls no faster than every five seconds so one user stays inside the core service's 60 requests a minute, and the 200-song import cap and 500-song daily quota are checked before any of it starts. Test account 1 is seeded as an ADMIN. This supersedes the 2026-09 entry's claim that the fast tier was built into the microservice: until now only the patient pipeline existed, and user imports ran it one song at a time and then again from the backlog.

Why: owner decision after the second playtest, where a playlist import took minutes because every song ran the full patient pipeline sequentially, and each was then run through the same pipeline a second time from the backlog. The fast tier's spike scored 90% at a fraction of the calls, and the patient recheck catches the rest without the user waiting on it. Linking each song as it resolves lets a user start playing before a large import finishes.

---

## 2026-10 | Production databases move from Supabase to Neon

Decision: the two production Postgres databases, the transactional core project with pgvector and the analytics project, run on Neon instead of Supabase. The app has a single production deployment, and the closed-beta access gate is a phase of that deployment, not a separate environment. The Azure Container Apps and Vercel plan from the earlier Beta entry is unchanged.

Why: Neon's Free plan suspends idle compute after five minutes and wakes it automatically on the next query in roughly half a second, while a Supabase Free project pauses after a week of inactivity and stays down until restored by hand. A paused database would take down a rarely visited production app without warning. Neon's Free plan also gives 1 GB per project, raised from 0.5 GB on 2026-10-02, against 500 MB on Supabase. Both providers offer standard Postgres with pgvector, so the Flyway histories and the Spring datasource configuration carry over with new connection URLs. Neon closes idle connections on suspend, so the Spring connection pool retires connections before that happens.

---

## 2026-10-09: Playlist metadata and lobby design requirements

Later approved product requirements supersede older mockups. The affected design sources and published canvas must reflect those requirements before serving as the visual reference. Library and Explore filters, playlist member popups, import inside Add song, and separate lobby playlist selection remain the intended behavior. Group-admin transfer requires confirmation and updates permissions after success.

New playlists retain their creation timestamp. Existing playlists have no reliable creation date and keep a null value. Song duration comes from the submitted upload's official YouTube metadata, including duplicate matches, and remains nullable. Stored durations expire after 29 days with hourly cleanup; they are not inferred from title, release metadata, or a different upload.

Account/profile/settings pages, legal-page UI, statistics, account-management controls, and disclosure/export-scope updates are deferred to a later documentation-review batch. Their missing implementation remains tracked rather than marked complete.

---

## 2026-10-09: Automatic YouTube duration refresh

The six-hour duration refresh supersedes the hourly deletion behavior in the earlier playlist metadata decision. Due video IDs are batched in groups of up to 50 through official videos.list using contentDetails, without the metadata synthesis pipeline. Successful lookups update freshness; missing videos clear duration. Failed lookups do not extend freshness and remain due for the next sweep. Expired cached values are cleared after a failed sweep.

A videos.list request costs one quota unit for up to 50 IDs. Refresh shares the project's quota with new-song lookups. Evenly spread refreshes of a million videos every 29 days use roughly 690 units daily, while expiry spikes, retries, and partial batches increase that cost. No separate daily refresh allowance is enforced yet; a catalog approaching the shared quota limit needs budgeting or an approved quota increase.

---

## 2026-10-09: Gameplay feedback and voice presentation

The approved gameplay behavior keeps automatic reveal after betting, full-pass rounds, joint winners, and guessing that closes at placement lock-in. Opening YouTube does not start the round timers. Older manual-reveal and first-to-target text is superseded.

The voice sidebar is a 76px rail without collapse. It appears on the lobby or during an active call, with join at the top outside a call. Per-group avatars, microphone speaking rings, and mute/deafen indicators use the existing voice peer connections. A reliable ordered data channel carries transient status, sends the current state when it opens, and clears remote state when the peer closes. Speaking detection excludes shared song audio.

Away state shows the active player, round, own tokens, and only the current phase's server deadline. An unlocked own turn produces a clickable banner and one sound per turn across reconnects. Audio starts after a browser interaction. Token drop feedback runs only for a new token award, with separate incorrect-guess feedback and reduced-motion support. Account and legal work remains deferred.

---

## 2026-10-09: Verified results populate the catalog independently of playlists

Every genuinely new fully verified pipeline result enters the shared catalog immediately, regardless of submission origin or whether the user confirms a preview. Playlist membership requires an explicit action. Unverified previews remain temporary until submission; imports and admin processing retain their existing persistence behavior. The ten-minute per-user/per-video preview cache avoids repeated processing for confirmation and does not delay verified catalog insertion.

Verified duplicate responses carry the existing song ID. The core service links an alternate upload to that song rather than inserting another Song. Reuse preserves its primary video, duration, metadata, and attribution. Primary inserts, alternate-ID links, and playlist confirmation share transaction locks by submitted YouTube ID. A provisional response cannot downgrade an existing verified song.

Admin origin never grants verification or bypasses the pipeline. The combined structured precheck handles extraction, classification, and injection detection; rejection stops downstream source gathering. Exact three-source agreement skips Wikipedia and year reconciliation, not the earlier precheck. These rules supersede older claims of immediate admin trust and a separate detector before every LLM call.

Automatic Topic-upload searches and upgrade suggestions, genre enrichment, and genre game modes are dropped. Existing nullable genre columns remain for compatibility. Raw-evidence storage, source-match safety tuning, and gather-boundary timeouts remain outside this change.

---

## 2026-10-09 | Core game history, prepared difficulty, and one-year analytics retention

Decision: user-visible game history and statistics live in core, alongside prepared song difficulty scores used by session generation. Analytics holds internal usage and research data. This supersedes the earlier plan to serve player history from analytics. Compact game and participant summaries persist before temporary session deletion, remain participant-only after group expiry, preserve ties and departures, and exclude song timelines, raw guesses, chat, and voice. Interrupted games do not count as wins.

History remains while any participant account remains. Account deletion removes identifying fields and access, leaves anonymous deleted-player results for other participants, and removes a summary after its last account-linked participant is deleted. Raw analytics retention changes from 180 to 365 days, including planned research observations. Anonymous per-song aggregates survive raw-event expiry. Research identity is subject to account deletion.

Difficulty calculation runs in the background from analytics observations and publishes prepared scores into core. Cold starts use popularity; personalization remains deferred. Confirm saves the tier without generating songs. Start selects a varied eligible pool using connected players times the win target times three, without exposing song previews or requiring analytics availability. The field contract and implementation tasks are recorded in SYSTEM_REFERENCE.md and TASKS.md.

---

## 2026-10-09: Durable research delivery and prepared global selection

Scored turns queue pseudonymous research observations in core within the gameplay transaction. Analytics delivery commits the observation, retry key, and anonymous aggregate together; core acknowledges only after that commit. Gameplay does not require analytics availability. Account deletion queues anonymization and removes the core identity mapping. Analytics tombstones prevent late deliveries from restoring that identity. Raw observations expire after 365 days, including observations still queued during an outage; anonymous aggregates survive.

Prepared core difficulty uses popularity for new verified songs and retained placement aggregates for measured songs. Background refresh runs every six hours and retains prior scores when analytics is unavailable. Start uses the tier and sampling-key index with a random pivot and wraparound, then shuffles the selected pool. Confirm persists the tier only. Compact core summaries retain participant history independently of temporary sessions and group lifetime. Personalized models remain deferred.

---

## 2026-10-10 | Azure runs the backend during the free trial, then Hetzner

Decision: The backend stays on Azure Container Apps with scale-to-zero while the free trial credit lasts, about three weeks from this date. It then moves to one fixed-price Hetzner server. Vercel and both Neon projects stay unchanged.

Why: A measured cold start after scale-to-zero is about 35 seconds, and Azure's usage-based pricing costs more than the project wants to pay for an always-on replica. The trial credit covers the beta period at no cost, and a fixed monthly price on Hetzner avoids a variable bill afterward. The C1-only JIT setting shortened Spring startup by under a second on Azure's single vCPU, so most of the cold start is Azure scheduling and cannot be tuned away in the app.

---

## 2026-10-16 | Backfill and user imports run through seven persisted stage queues

Each metadata stage (YouTube metadata, MusicBrainz, Discogs, Wikidata, Wikipedia, LLM reconciliation, embedding) has its own persisted queue and workers that lease jobs at the stage's own pace. A song is finalized when every stage it needs has finished. Wikipedia is queued only when MusicBrainz, Discogs, and Wikidata disagree. Core owns the job tables; the AI service workers lease from them. The earlier design resolved one song at a time through a single synchronous call, kept source pacing in process memory, and marked a song failed on any upstream error, so one slow source idled the others, a restart lost partial work, and an outage permanently failed songs.

Transient upstream errors retry with backoff and never fail a song; permanent errors store their real reason and stage. LLM usage has no cap and is tracked with an estimated cost from official prices. The fixed daily drain cap is replaced by the real YouTube quota with a reserve for user imports.

---

## 2026-10-16 | External API usage is recorded per day and priced on read

The AI service records every YouTube Data API request, chat completion, and embedding call in the core-owned `api_usage_daily` table, one row per day, provider, and operation, with call counts, YouTube quota units, and input and output tokens. YouTube days follow Pacific time, matching the reset of its daily quota; DeepInfra and OpenAI days follow UTC. Estimated cost is computed when usage is read, from the stored tokens and named price constants that carry the date they were read from the providers' official pages, so a corrected price also corrects history. Recording runs off the request path and swallows every failure, so it never changes a pipeline result or its pacing.

---

## 2026-10-16 | The stage pipeline job engine reclaims leases lazily and pauses a stage on a rejected key

Expired leases are reclaimed inside each lease call for that stage, with no scheduler polling the job tables, because every extra query keeps the serverless database awake. A lost lease counts as a failed attempt, so a job that keeps crashing its worker still gives up after the maximum attempts. A rejected API key pauses the whole stage and returns the job to its queue without using an attempt or failing the run, since every job of that stage would fail the same way until the key is fixed. Only one active run may exist per YouTube ID, enforced by a partial unique index and an advisory lock on the ID when a run starts.

---

## 2026-10-16 | AI stages share resolve functions and persist source pacing

The internal stage endpoints share identification, source lookup, and reconciliation functions with resolve. Stage calls propagate provider failures with a sanitized cause, provider, and upstream status so core can retry outages and pause rejected keys. Resolve keeps its existing best-effort fallbacks. Wikipedia returns lead text and a null earliest year; structured extraction stays in reconciliation to preserve the existing call sequence and usage accounting. Exact three-source agreement still skips Wikipedia extraction and reconciliation.

Core owns V45's `stage_pace` table. AI processes reserve source slots through one atomic update and sleep outside the database, keeping reservations and cooldowns across restarts. Stage calls defer pace waits over 30 seconds with 429 and `retryAfterSeconds`, reserving nothing; resolve keeps waiting. Database outages fall back to in-memory pacing with a warning and a 30-second database retry window. Response-time averages are written in the background. Core workers and queue cutover remain separate work.

---

## 2026-10-16 | Core stage workers use a disabled cutover flag and V41 executes embeddings

Core leases metadata stage jobs and calls AI's internal stage endpoints. This supersedes the earlier queue decision's claim that AI workers lease core jobs. Each metadata stage permits one in-progress job, enforced through a locked stage control row. Idle workers check cheaply for due work, and pace deferrals reschedule without consuming an attempt. Admin batches use the backfill lane; user patient rechecks use the user lane and promote existing backfill runs for the same video. Backfill YouTube leases stop below a configurable 1,500-unit reserve, while user jobs ignore it.

The cutover defaults off through `PIPELINE_STAGES_ENABLED`. With it off, the existing drain remains unchanged. With it on, the old scheduled and manual drains are disabled. Song persistence and run completion commit together, with save failures retrying the last stage. V41 remains the embedding executor, so the engine no longer creates a separate embedding job and the run finishes at song save. No production flag is enabled by this change.

---

## 2026-10-16 | Admin pipeline reporting keeps skipped counts and protects songs used by games

Core migration V46 stores skipped duplicates on each import batch so an empty submission batch can still report known or already-queued videos. Queue and song controls remain admin-only. Cancelling a batch prevents retry-all from restarting its failed runs. Embedding controls pause the V41 scheduler when the stage pipeline is enabled; its missing terminal history and hard attempt limit remain unknown in the API.

An explicit admin catalog delete removes playlist links, alternate IDs, reports, confirmations, and artists, and cancels unfinished runs for its video IDs. A song still used by a current game's rounds, cards, or future-song queue cannot be deleted. This preserves the existing rule that an ordinary playlist removal only unlinks a song, while allowing an admin to remove a catalog entry deliberately.

---

## 2026-10-16 | Pipeline stages overlap requests and wake after committed work

Stage leases enforce per-stage concurrency through the stage control row across core processes. YouTube identification defaults to four slots, reconciliation to three, and each other metadata source to two. A bounded executor holds stage calls while a separate scheduler handles polling and timers. Workers drain up to twenty jobs per burst. Committed job creation and stage completion wake the next worker immediately; retries schedule wake-ups. A combined poll remains as recovery, with an immediate startup check, five-second active polling, and a ten-minute idle interval. The idle interval exceeds Neon's default five-minute inactivity threshold. Missed or remote signals can wait one idle interval, and other periodic database users can still prevent suspension. The AI service keeps one Uvicorn process and raises its shared AnyIO worker-thread limit to 100. Source pace reservations remain serialized, while waits and upstream calls overlap.

Admin averages measure completed job duration over sixty minutes, separate from upstream response time. Ten-minute completion throughput, duration, concurrency and pace supply approximate drain estimates, which remain unknown without a measured basis. The overall estimate is the slowest current stage and excludes downstream jobs not yet created. Core V47 adds embedding claim and storage timestamps through triggers; the V41 queue remains its executor and has no hard failure limit or terminal job history. Successful jobs clear old failure fields, and read paths hide stale failures on completed work without rewriting historical rows. API failedTries and maxTries clarify the existing failed-attempt counters while preserving compatibility. Transient provider failures stay warning logs without error-reporter capture; unexpected failures stay errors.

---

## 2026-10-16 | The closed-beta gate is removed and the deployed app is fully accessible

Decision: the closed-beta access gate is gone. The `NEXT_PUBLIC_CLOSED_BETA` flag, the `BETA_ACCESS_PASSWORD` tester code, the `beta_access` cookie, the `/closed-beta` page, the `/api/beta-access` route, and the proxy redirect for visitors without the cookie are deleted from the frontend. Every visitor reaches the landing page, login, registration, and the rest of the app, which stays behind its normal authentication: the proxy still sends a request without a `session_hint` cookie from a protected route to `/login`, and the backend still authenticates every API call. The landing page renders its signed-in redirect for everyone again, and its calls to action lead to `/register` and `/login`.

Why: the gate limited the production deployment to invited testers while the app was verified. The app is now open to everyone, so the gate and its link to the legacy app no longer serve a purpose. The 2026-10 entry on Neon, which describes the closed-beta gate as a phase of the single production deployment, remains accurate history for that phase.

---

## 2026-10-17 | Persisted stages are the only backfill and patient-recheck pipeline

The sequential backlog drain, its daily song cap, scheduled sweeper, manual drain and status endpoints, and obsolete catalog-backlog page are removed. Core stage workers, completion, HTTP stage calls, and scheduling are unconditional. Catalog and dashboard queue state comes from pipeline runs and jobs, with V41 still executing embeddings. The synchronous user fast tier and previews keep their existing behavior. Historical `pending_imports` rows and patient years remain readable; no table or column is dropped and no migration is included.

The owner confirmed the production pipeline test before cleanup. Production already uses the stage path, so removal of the cutover flag preserves its behavior. A leftover `PIPELINE_STAGES_ENABLED` environment variable is ignored and can be removed by the owner after merge. YouTube reserve, stage concurrency, polling intervals, and source pacing remain configurable.

---

## 2026-10-17 | Container Apps definitions are updated from the live definition

A Container Apps YAML update replaces the whole container, so a file that lists only the image and the probes drops every environment variable, secret reference, and resource limit, and the new revision exits at startup. Changes to a running app's container are therefore built from the definition read from the running app, with the new setting added, and the update is checked for a lost environment variable before it is sent. `scripts/azure/apply-health-probes.ps1` follows this rule for the startup, liveness, and readiness probes: it waits for a healthy new revision and restores the previous definition when none appears. Core and AI both run the probes.

---

## 2026-10-17 | Production reuses the local Sentry, Grafana, and Cloudflare credentials

Decision: the production Container Apps use the same Sentry projects, Grafana Cloud stack, and Cloudflare TURN key as local development. `scripts/azure/set-observability-secrets.ps1` copies them from the local `.env` files into Container Apps secrets and verifies each stored secret against the file value. Metrics stay off in production until an Alloy container and an internal-only metrics port exist.

Why: none of the three services needs a separate key per environment, and a second set of accounts adds setup without isolating anything the environment tag does not already separate. Core's `/actuator/prometheus` requires authentication, so an Alloy scraper cannot reach it today, and exposing it publicly would be a security change that belongs in its own story.

---

## 2026-10-17 | DJ audio is shared once per match, and players can leave a running session

Decision: the DJ shares the entire screen with system audio once per match, and that share stays alive across rounds and DJs so no round asks again. The link opens as a tab in the same window. A player can leave a running session and return to the lobby while the game continues without them. A player whose tab closed or connection dropped leaves voice after 2 minutes.

Why: a production playtest showed that picking a window or tab raised before the YouTube tab existed produced a share without audio, and that browsers always require a user click to start a share, so the way to avoid repeated prompts is one long-lived share. Browsers that cannot capture audio, such as Firefox, cannot act as DJ. The playtest also showed players had no way out of a running session short of the whole group ending it.

---

## 2026-10-18 | The song travels on its own connection, separate from voice

Decision: the DJ's shared audio is sent over a separate set of peer connections for the game session, which every player joins automatically as a listener, and voice chat carries only microphones. Outside the DJ's own turn the shared audio is detached from the connections, not muted. The song is sent as stereo Opus at 128 kbps with voice processing off, and the microphone gets noise suppression, a noise gate, and an optional RNNoise filter. Game screens (lobby, loading, rounds) fit the viewport and do not scroll.

Why: the second playtest showed that sharing one call for voice and song meant no song for anyone outside voice, the DJ's voice was cut when the song was silenced, the card bars reacted to voice, and music inherited voice settings. Detaching keeps audio from leaving the DJ's computer outside their turn. A game screen that scrolls hides parts of the play area.

---

## 2026-10-18 | Difficulty selection widens past the requested tier when that tier is short

Decision: a Start on the saved tier takes the requested tier's prepared scores first, then the other prepared tiers, then VERIFIED songs in international scope that have no prepared row. The requested tier keeps priority whenever its band can fill the pool. Only a catalog still short after widening fails the start, and that message names how many songs are available and how many the game needs.

Why: the second playtest could not start Easy, Medium, or Hard. The start asked one tier band for connected players multiplied by the target card count multiplied by three, so a band smaller than that stopped the game even though the catalog held enough in-scope songs, and the refusal carried no numbers to act on.

---

## 2026-10-18 | The chat history endpoint stays newest-first and the panel reverses it

Decision: `GET /api/groups/{groupId}/chat/messages` keeps returning its most-recent page newest-first. The chat panel renders that page oldest-first so the newest message sits at the bottom, and scrolls to the bottom when it opens and when a message arrives, holding the reader's own position once they have scrolled up. Each sender keeps one avatar color derived from their sender id, and times render on a 24-hour clock.

Why: the endpoint's order is its paging contract, so the display order belongs in the client. Reading chat means answering the newest line, which belongs next to the input box. A color keyed on the render index reassigned every avatar each time a message arrived, so one sender appeared as several people.

---

## 2026-10-18 | Joining a group the caller already belongs to is idempotent

Decision: `POST /api/groups/join` returns the target group when the caller is already a member of it, without adding a second membership or publishing a join event. A caller who is a member of a different group gets a 409 that says to leave it first, and the join page offers to leave that group and retry. The join page shows the server's own message for every 409 and reserves "That invite link isn't valid." for a missing code. A group deleted when its last member left has no row, so its link is a plain 404.

Why: the second playtest had a player still a member after a closed tab open the same link in a second browser and see an invalid-link screen. Membership survives a closed tab by design, so that block was the membership, and its 409 message was hidden behind the invalid-link wording. A rejoin of the group the caller is already in has nothing to reject.

---

## 2026-10-18 | The game's song list is built and deduplicated at session start

Decision: at Start, the difficulty path and the custom path both build the game's song list once. Duplicates are removed by a normalized artist and title key, the list is shuffled, and the starting cards and the round queue are dealt from it. The list belongs to the session and is never saved as a playlist.

Why: the custom path dealt starting cards from an unshuffled, entity-distinct list, so two games on the same playlist opened identically, and the same artist and title can exist as more than one song row. The loading screen between the lobby and the first round already masks the work, so generation stays at Start rather than moving into the lobby.

---

## 2026-10-18 | Game screens fit the viewport and do not scroll

Decision: the group lobby, the loading screens, and every round phase fill the viewport and never scroll, and their content sizes to the available height instead of a fixed minimum. Playlists, the editor, import, explore, history, admin, auth, and results keep normal scrolling.

Why: the second playtest found the DJ and guessing card covering the round subtitle and the footer actions pushed off screen at laptop heights, because each game screen forced a minimum height taller than the viewport. A play area that has to be scrolled hides part of the board.

---

## 2026-10-19 | `main` is the only trunk and `dev` is retired

Decision: `main` holds the running production version and is the branch work lands on. Pull requests target `main`, the backend deploy workflow runs on pushes to `main`, and the pull request checks run on `main`. The `dev` branch no longer exists. `legacy` stays frozen.

Why: the whole `dev` history was merged into `main` once the new version became the production one, and keeping a second long-lived branch only added a promotion step. Earlier entries in this file that mention `dev` describe how the work was done at the time.

---

## 2026-10-28 | Countdowns run on the server's clock

Decision: every `RoundDTO` carries `serverTime`, the server clock when the payload was built. Clients keep the median of the last five offsets between `serverTime` and their own clock and count every deadline against that corrected clock. The offset is not corrected for network latency, so it can be early by half a round trip, under 100ms in practice.

Why: a machine whose clock was 27 seconds behind showed 30 seconds left when the round had 3, because every deadline was subtracted from the local clock. The server already publishes absolute deadlines, so the payload only needed to say what the server clock read when it built them.

---

## 2026-10-28 | Starting a playlist session asks what to do with an existing group

Decision: Start session on a playlist creates a group with the sidebar's defaults when the caller has none, then opens that lobby with the playlist preselected. A caller already in a group chooses between using that group and leaving it to create a new one. Leaving is disabled while the group has a running game.

Why: the button previously sent a caller who already had a group to their lobby and showed a toast to everyone else, so a caller without a group could not start a session from a playlist. Replacing an existing group is the caller's own state, so it is an explicit choice rather than a side effect.

---

## 2026-10-28 | Pages render a loader while a redirect they know about is pending

Decision: a page that will redirect once another query resolves renders its loading state until the redirect happens, instead of rendering content it is about to replace. The logged-in redirect from `/` runs in `proxy.ts`, where the session hint cookie is readable before the landing page renders.

Why: rendering the outgoing screen first produced a visible flash of content that was already obsolete, in the session page when a game had ended, in the lobby when a game was starting, and on the landing page for a logged-in visitor.

---

## 2026-10-28 | Placement previews carry the card's position so every player sees the drag

Decision: the active player's client publishes the placement preview as a phase (`IDLE`, `DRAGGING`, `DROPPED`), the hovered gap, and the card's center as fractions of the timeline track's box. The backend clamps the fractions and relays them on `PLACEMENT_PREVIEW` without persisting them, dropping previews beyond 30 per second per player. Every other client renders the same mystery card at those fractions with the same audio levels, small and floating in `IDLE`, full size and wobbling in `DRAGGING` with a 60ms position transition, and in the timeline gap in `DROPPED`.

Why: gap indices alone left spectators with a static placeholder and no card before the drag started, while the active player was moving a card above the timeline. Fractions map one client's screen onto another's, so a drag looks the same on a phone and on a 1440px display. The rate limit keeps pointer movement from flooding the session topic, and the next frame carries the current position anyway.

---

## 2026-10-28 | Game screens keep their design size and scale to the window

Decision: the group lobby, the round intro, and every game session phase render inside a fixed 1288x900 stage, the design artboard minus its two 76px rails. The stage scales uniformly to the space it is given, centers, never scrolls, and stops at 1.25 so large monitors do not enlarge it. Elements inside the stage use their design size only, and the `short:` and `very-short:` height variants are gone from these screens. The stage exposes its scale through a context that converts pointer coordinates into stage coordinates, so drag and drop math stays in design units. Dialogs and popups that portal to the document body stay outside the stage and unscaled. The scale is rounded down to the six decimal places a serialized transform keeps, so the scaled box never overflows its host by a subpixel.

Why: shrinking each element on its own schedule made some text and cards smaller while their neighbours stayed at design size, so the board no longer looked like the design at laptop heights. Scaling the whole board keeps every proportion, and converting pointer coordinates with the same scale keeps a dragged card under the pointer at any window size.

---

## 2026-10-28 | Game screens keep their design size and scale to the window

Decision: the group lobby, round intro, and all game phases render inside a fixed 1288x900 stage (artboard minus two 76px rails). The stage centers, scales uniformly up to 1.25x, never scrolls, and rounds scale down to 6 decimal places to prevent subpixel overflow. `short:` and `very-short:` height variants are removed. A stage context converts pointer coordinates to stage units for drag-and-drop; portaled dialogs stay outside and unscaled.

Why: element-by-element shrinking broke visual proportions at laptop heights, and scaling pointer math keeps dragged cards under the cursor.

---

## 2026-10-28 | Duration refresh treats a missing lookup time as due

Decision: the six-hour duration refresh selects every song with a YouTube id whose duration was never fetched or whose fetch time is older than the 29-day retention, and returns never-fetched songs first. A song whose video no longer exists records the check time with a null duration, so the next check waits for the retention window instead of running every six hours. A batch that updates no rows stops the sweep and logs a warning. A song imported without a duration keeps an empty fetch time and is due on the next sweep, and changing a song's video clears both its duration and its fetch time.

Why: the previous candidate query compared a null fetch time with the cutoff, which SQL evaluates as false, so the 50 songs created before durations existed were never selected and the AI service never received a duration request. Recording the check time for a missing video keeps it from occupying every batch. The zero-row guard prevents a sweep that cannot make progress from looping.

---

## 2026-10-29 | Catalog rows that predate pipeline tracking are LEGACY, not UNKNOWN

Decision: a song with no pipeline run and no retained `pending_imports` row is `LEGACY` in both `pipeline` and `addedByKind`, shown as "Before tracking" in the admin catalog. `UNKNOWN` now means queue evidence exists but does not name the pipeline or the adder. Retained `pending_imports` rows count as evidence, so a song with only historical rows is `UNKNOWN`, not `LEGACY`. No `added_by` value is invented for legacy songs.

Why: the oldest catalog songs were recorded before the stage pipeline and backlog tracking existed, so empty evidence meant "unknown" and the owner read it as a broken label. Missing evidence now says so directly, while `UNKNOWN` stays for a real gap in rows that do exist.

---

## 2026-10-29 | MusicBrainz looks up tracks by the first main artist and finds parent albums through recordings

Decision: MusicBrainz queries use the first main artist from the precheck, and a result is kept only when its artist credit names at least one of the song's main artists after case, accent, and punctuation normalization. Track candidates are the top-scored original release groups among those matches; a remix, live, or compilation release group does not set the track's year even when its search score is higher. The parent album is found through the recording endpoint rather than a release-group search, because YouTube supplies no album name. Each album candidate is an official Album or EP release group without a compilation, live, remix, DJ-mix, mixtape, or demo secondary type, and its date is the earliest release date among the releases that contain the recording, not the release group's first-release date. Soundtrack release groups stay when the recording is by the song's artist. This replaces the earlier rule that MusicBrainz must never use the recording endpoint, and the earlier rule that a release group's own first-release-date is always the correct album year.

Why: the joined artist phrase missed 55 of 101 multi-artist songs because MusicBrainz credits featured artists separately from the main artist string. The album lookup never ran without an album name, so a song released first on an album took its later single year. Keeping the first five results at any score also let unrelated low-score release groups set the year, such as Desire at 1951 and Try at 2003.

---

## 2026-10-29 | Live placement previews validate against in-memory round state

Decision: `PlacementPreviewGate` keeps each active session's placement-preview state in memory, updated from the committed `SessionBroadcastEvent` stream. A round event with status `AWAITING_PLACEMENT` stores the round id, the active player's user id and player id, and the active player's timeline size; any other round status or `SESSION_ENDED` closes the session's preview gate. `GameSessionService.previewPlacement` runs without a transaction and validates the sender, round status, and gap bounds from that in-memory entry. Only a cache miss, such as the first frame after a service restart while a round is already awaiting placement, loads the session from the database once under a per-session lock.

Why: the active player's browser sends up to 20 preview frames per second while dragging a card. Loading the session, its players, its rounds, and the active player's timeline from Neon on every frame cost roughly 20 multi-query round trips per second and held database connections for checks whose inputs only change at round boundaries.

---

## 2026-10-29 | Replacing a group is one server transaction, never two client requests

Decision: leaving a current group to create a new one or join another runs as a single database transaction via an optional `replaceCurrentGroup` flag on `CreateGroupRequest` and `JoinGroupRequest`. When true and the caller holds an active membership, the backend checks validity (codes, room capacity, group status), leaves the current membership, and creates or joins the target group in the same transaction. Membership leave events are published only when the whole operation commits. A running game session blocks replacement with a conflict error. The frontend makes one request for both flows rather than chaining a leave call into a create or join call.

Why: chaining two independent HTTP requests from the browser meant any failure on the second step left the user stranded with no group, having already relinquished admin rights or deleted their previous room. Combining both steps into one server transaction ensures that an invalid join or downstream failure leaves the original membership intact.

---

## 2026-10-29 | Discogs masterless releases are kept only when no master-based candidate exists

Decision: Discogs search queries use structured parameters (`artist`, `track`, and `type=release`), and results are filtered to match the main artists and exclude compilations, unofficial releases, and releases titled with "Various". Masterless release years are collected only as a fallback when no master-based candidate exists across the queried track and album for that song. When one or more master-based candidates exist, masterless candidates are discarded.

Why: masterless releases include promo compilations, samplers, and unofficial bootlegs whose release years frequently predate the canonical release or misattribute a compilation date to the song. Canonical master releases take precedence whenever they are present, while masterless candidates remain available for niche or independent releases that lack a master entry on Discogs.

---

## 2026-10-29 | One-year cluster lock requires at least two sources for the earliest year

Decision: within the one-year source cluster lock path in `_find_wikipedia_assisted_lock_year`, the earliest year is selected only when at least two sources report it. If only a single source reports the earlier year, the lock selects the year supported by the most sources, with any tie broken in favor of the earlier year. The exact-majority rule requiring three or more identical years remains unchanged.

Why: when sources disagree within a one-year window, a single dissenting source reporting the earlier year often reflects a promo compilation, pre-release sampler, or album reissue predating the official release of the song itself. Requiring two sources before accepting the earlier cluster bound prevents single-source outliers from locking a song one year too early.

---

## 2026-10-29 | Pipeline reruns propose year updates on verified songs instead of overwriting them

Decision: when a pipeline run completes for an already verified song, any differing year from the rerun is recorded as a proposal in `proposed_release_year` and `proposed_at`. The verified song's stored release year and verification status remain unchanged. When the rerun agrees with the stored year, any existing proposal is cleared. Administrators can review proposals in the song catalog and accept or dismiss them. Unverified songs continue to be updated directly on completion.

Why: catalog rechecks verify batches of songs against updated pipeline heuristics. Automatically overwriting existing verified songs could introduce false corrections into active playlists and game sessions without human verification. Recording differences as proposals lets administrators audit discrepancies and accept valid changes without risk of unwanted mutation.

---

## 2026-10-29 | A rerun of a catalog video skips its own song in the duplicate check and runs as an admin recheck

Decision: the youtube-metadata stage passes the video ID to the verified-duplicate check, and the check never matches a song that already owns that video as its main or an alternate YouTube ID. An admin rerun of one song and the catalog recheck queue their runs with the new `ADMIN_RECHECK` origin instead of `ADMIN_SEED`. The catalog shows such a song's pipeline as `FULL`, and an `ADMIN_RECHECK` run is never evidence of who added the song. The catalog recheck queues each run in its own transaction.

Why: every verified song with an embedding matched itself at distance zero, so the rerun returned the stored year as a duplicate and no proposal could ever appear; the recheck and the drawer's rerun did nothing for exactly the songs they exist to correct. Queuing the runs as `ADMIN_SEED` would also have relabelled every song added before tracking as an admin seed.

---

## 2026-10-29 | Pipeline completion guards against duplicate songs by normalized key

Decision: `PipelineCompletionService` computes a normalized key from the primary main artist and title before persisting a completed run. A Postgres transaction-level advisory lock keyed on the normalized key serializes parallel completions of the same track. If a song with the same normalized key exists in the catalog under any status, the completed video is linked as an alternate YouTube ID of that song rather than inserting a duplicate song row. An admin merge endpoint (`POST /api/admin/songs/{keepId}/merge/{dropId}`) moves playlist links and alternate IDs from the duplicate to the canonical song and deletes the duplicate, locking both songs in ascending ID order and refusing the merge while either song is in an active game session.

Why: the identification-time duplicate check only evaluated already-verified songs with embeddings, allowing parallel batch imports of different videos for the same track to miss each other and store multiple copies of the same song in the catalog. Deterministic key normalization and advisory transaction locking at completion serialize parallel saves and preserve single canonical song entries.

---

## 2026-10-29 | Songs store their normalized artist and title key for the completion guard

Decision: `songs.normalized_key` (V52, indexed, not unique) holds `GameSongList.normalizedKey` of the first main artist and the title. The pipeline save, the playlist add, and the playlist metadata edit set it, and `SongNormalizedKeyBackfill` fills empty keys on startup. The completion guard looks up another song with the same key by that index instead of loading the catalog. A change to the normalization ships with a migration that sets the column back to NULL so the next startup recomputes it.

Why: the guard first loaded every song with its artists on every completed run, which grows with the catalog and runs once per song during a full recheck. One indexed lookup per completion keeps the cost flat.

---

## 2026-10-30 | A song's year is the earliest release two sources support, measured on a benchmark

Decision: a song's year is the earliest date the song itself was out, as a single, an EP, or the first album edition that contains it. Discogs dates an album by the matching release that contains the track, not by the master. Wikidata finds the song by a full-text search on the title and first main artist and reads `en` and `mul` labels. MusicBrainz falls back to a word search that accepts a recording listed under a transliterated release title. The lock takes the earliest year at least two sources report among MusicBrainz, Discogs, Wikidata's track date, and the Wikipedia extraction; Wikidata's album date votes only when MusicBrainz reports the same year. The Wikipedia extraction and reconciliation prompts use the same definition. When no source has a year, the video's upload year is proposed for review. This replaces the one-year cluster rule from 2026-10-29. `ai/benchmark` holds 65 songs with known years and their recorded source answers; the lock is accepted only when it locks no wrong year there.

Why: the first catalog recheck proposed wrong years for Burn, Moves Like Jagger, Hips Don't Lie, and Beautiful Liar. Each was added to a later edition of an album, and Discogs's master and Wikidata's parent album both report the original edition's year, so two sources agreed on the wrong year. Wikidata answered nothing for many famous songs because a short title never reached the song in a label search and Wikidata moved names such as Rihanna's to `mul`. A later year from another source never contradicts an earlier release, while a lone earlier year is where bootlegs, promos, and wrong dates appear. On the benchmark the previous rule locked 61 correct and 1 wrong year with 3 left to review; the new rule locks 64 correct and none wrong, with 1 left to review.

---

## 2026-10 | Only browsers that can share system audio are offered as DJ, and groups start rotating

Decision: a browser is offered the DJ share only when it is a Chromium browser on Windows or ChromeOS, or on macOS from Chrome 141. Firefox, Safari, Chromium on Linux, older Chromium on macOS, and every phone or tablet (an iPad in desktop mode included, detected by its touch points) report that they cannot share audio. The DJ rotation passes over them whenever another player can DJ, and a dismissible warning in the lobby and the game screen says so; listeners are warned when the DJ cannot share. The old flag that let every desktop browser try is removed. New groups start in rotating DJ mode; existing groups keep their stored mode.

Why: the capture asks for the entire screen with system audio, because the YouTube tab does not exist yet when the share is requested. MDN's browser compatibility data lists Chrome's full system audio as Windows and ChromeOS only, with Linux and macOS limited to tab audio. A developer test found a macOS system audio option from Chrome 141 on macOS 14.2 or newer, which no official note confirms. Firefox lists audio capture as unsupported (Mozilla bug 1541425 is open), and Safari returns no audio track from a screen share (WebKit bug 186294). A fixed default would leave the whole group without the song whenever the one fixed DJ was on such a browser.

---

## 2026-10-30 | A request rejected for a replaced CSRF token is retried once

Decision: the frontend's response interceptor retries a request once when it fails with a 403 whose message names the CSRF token. The request interceptor reads the `XSRF-TOKEN` cookie again, so the retry carries the current token. Other 403 responses are not retried, and a retried request that fails again is returned as is.

Why: parallel first requests after a login can each receive a fresh `XSRF-TOKEN` cookie, so a mutation sent in that window carries a token the server has already replaced. The audio-capability report right after login failed this way, which left a phone that cannot share audio eligible as DJ because the server keeps its default of true.

---

## 2026-10-30 | Two-against-two year ties get no automatic tie-breaker

Decision: when two sources report one year and two report a later one, the lock takes the earlier year and the admin drawer is where a wrong result gets corrected. Two tie-breakers were measured on the 308 labelled catalog songs and neither is adopted. Letting Wikipedia's side win a tie scores 293 correct, the same as production: it fixes What Is Love and Be My Lover but breaks Hey Mama and Last Friday Night, where the earlier side is the album and Wikipedia states the later single. Keeping the earlier year when an album that contains the song backs it scores 294 against production's 293, a gain of one song that adds a special case to the rule. It is recorded as considered and not adopted for now, and can be revisited if more ties show up.

Why: no tie-breaker beat the plain rule by more than one song, and each one trades a set of wrong years for another. A special case that gains one song on 308 does not justify a rule that is harder to explain.

---

## 2026-10-30 | Promo and regional pre-releases do not count as the release year

Decision: a song's release year is the year of its commercial release as a single, an EP, or the first album edition that contains it. A promo, a sampler, or a regional first release that comes out before the commercial release does not set the year. The lock still takes the earliest year two sources report, so a promo year held by only one source is ignored.

Why: a lone earlier year is where bootlegs, promos, and wrong dates show up. What Is Love and Be My Lover are labelled with their commercial release year for the same reason; the lock cannot tell a promo from a release when two sources date it, which is why they land in the two-against-two tie above.

---

## 2026-10-30 | The year benchmark includes the production catalog

Decision: besides the 65-song `songs.csv`, `ai/benchmark/catalog.csv` holds the production catalog: 369 rows, 357 distinct songs because duplicates share a capture file, 308 of them labelled with a release year. `OBSERVATIONS.md` records the score, every miss, and the tie-breakers tried. On the labelled catalog songs the lock takes 293 correct years, 4 wrong, and leaves 11 to reconciliation and review; the previous rule took 256 correct and left 48. The 65-song set remains the offline test in `tests/metadata/test_year_benchmark.py`.

Why: 65 songs were too few to show how the lock behaves on the songs the product actually holds, including niche and non-English tracks. The catalog set measures a rule change against the real distribution before it ships.

---

## 2026-10-30 | The public launch is gated by an ordered release task list

Decision: the owner plans a public announcement (marketing and a LinkedIn post), so `TASKS.md` carries six ordered Release sections (legal and compliance, site basics, security audit, reliability and operations, product polish, launch) as story 56. The launch is reached when every task up to the end of Release 6 is ticked or waived by the owner in this log. Tasks that need an owner decision, an external account, or a manual step start with `Owner:` and are skipped by agents picking the next task. Sections for work on an unmerged branch are headed `In progress` and are skipped too. The decisions that unblock the most work are the legal basics (data controller, contact mailbox on the project's own domain, minimum age), the mobile scope for launch, and whether relaying the DJ's captured YouTube playback is acceptable under YouTube's terms.

Why: the closed-beta gate was removed on 2026-10-16, so access was already open, but the legal drafts predate voice, chat, game history, error reporting, and the LLM providers, the interface has no account settings, no policy pages, no 404 or sharing metadata, and the security and operations reviews have not been done. A public announcement sends strangers to the product, which raises the bar from a playtest group to a public service. Writing the work as ordered, self-contained tasks lets any coding agent take the next one without asking.

---

## 2026-10-30 | Every DJ shares once on an audio check before the game

Decision: Start game in the lobby opens an audio check instead of the game. The check is a group status, `AUDIO_CHECK`, between `OPEN` and `LOCKED`, so members can still join and leave and the requirement follows them live; the session and its players are created only when the host starts the game from the check. A rotating game needs every connected member to share and pass the test, a fixed game only its DJ, and nobody able to share blocks every start. The host can switch to a fixed DJ chosen among members whose share passed. The server checks the requirement on start. The test passes once the shared track's level stays above about -40 dBFS for half a second; a share without an audio track fails at once.

Each share runs for the whole match. The song mesh keeps one peer connection per pair of players for the whole session and swaps the DJ's long-lived track into the senders with `replaceTrack` only during that player's DJ turn before the reveal. Keeping the connections and swapping tracks was chosen over opening connections per turn because a turn change then never renegotiates, listeners stay connected, and a slow ICE setup can never cut into a turn.

A running game pauses while a player it needs has no working share: every remaining player who can DJ in a rotating game, the DJ in a fixed one. Round timers do nothing while paused and the current phase restarts with a full deadline on resume. A fixed DJ who leaves hands the role for the rest of the game to a remaining player who can share and is not taking the current turn, preferring one whose share passed; a replacement without one pauses the game until their share passes. The pause is driven by reports from the player's browser (share ended, or a reload without a share), not by socket presence, because leaving the session page to use the rest of the app also closes the session socket.

Why: per-turn sharing asked every DJ for the screen picker mid-game and found missing audio only when a song was already playing. A rotating game needs everyone to share for fairness, since each player DJs equally often, and checking all shares before the first turn finds the browsers that cannot share while the group can still switch to a fixed DJ.

---

### 2026-10-31: Bulk accept and dismiss of proposed release years

Decision: `POST /api/admin/songs/proposals/accept` and `POST /api/admin/songs/proposals/dismiss` take up to 500 song IDs and apply them in one transaction. Accept sets each song's release year to its proposed year and clears the proposal. A song that does not exist, has no proposal, or (for accept only) is in an active game is skipped and returned in `skippedSongIds`. Dismiss clears proposals and leaves years alone. The verification status is not changed.

Why: after a whole-catalog recheck hundreds of proposals need review, and one request per song is too slow. Skipping instead of failing lets a partly valid selection go through, and the skipped IDs tell the admin what was left. A year change for a song in an active game would alter a running game, so accept refuses those, the same rule the recheck and delete already apply.

---

## 2026-10-31 | Pausing a session when a required DJ disconnects

Decision: when a required DJ's socket disconnects, the server schedules a 10-second reload grace period (DJ_DISCONNECT_GRACE). If the player reconnects before the grace period ends, their disconnect timestamp is cleared and the timer does nothing. If the grace period expires while the player remains disconnected, their audio status is marked NOT_SHARED and the session pauses. While paused, the DJ detaches the song sender track and remote audio is muted for listeners. Resuming happens through the existing re-share and audio test flow.

Why: when a DJ closes their tab or browser, no client-side share-stopped report can be sent, which left the session running without audio. A short grace period allows legitimate page reloads without interrupting the game, while preventing sessions from stalling indefinitely when a DJ departs.

---

## 2026-10-31 | Reporting stopped audio share from the app shell

Decision: the active session widget in the app shell subscribes to the module-level capture stream. When a player who is a required sharer in an active running session has their share stop (via the browser share bar, window close, or navigation) while on any page other than the session page, the shell immediately reports NOT_SHARED to POST /api/sessions/{sessionId}/audio-status. This pauses the session at once without waiting for the DJ to return to the session page.

Why: the DJ's capture stream is held in song-capture.ts across in-app navigation, but previous audio status reporting was bound only to useSessionAudioShare on the session page. If a DJ navigated away and stopped sharing, the session continued playing on other players' screens until the DJ returned. Moving stopped-share detection into the long-lived app shell ensures sessions pause immediately upon share termination anywhere in the app.

---

## 2026-10-31 | Persisting staged songs across backend restarts during audio check

Decision: staged song IDs for reviewed difficulty sets and custom playlist starts are persisted in the `group_staged_songs` table, keyed by `(group_id, stage_position)`, mapped as an `@ElementCollection` on `Group`. The in-memory `PendingSessionSongPool` is removed. When the session starts or when the host cancels the audio check, the staged song IDs are cleared.

Why: `PendingSessionSongPool` kept staged song lists in memory during the audio check phase. A backend service restart during the audio check wiped out the staged pool, causing the subsequent game start to fall back to the group's default playlist pool instead of the reviewed or custom song selection. Persisting the staged list directly with the group ensures that backend restarts do not discard the host's selected songs.

---

## 2026-10-31 | Full query refetch on STOMP reconnect

Decision: STOMP reconnect handlers invalidate and refetch all domain queries that may have mutated while offline. In `useGameSessionRealtime`, reconnect refetches the session, the player's guess state, the current round link-out, and results if the game completed. In `useGroupRealtime`, reconnect refetches the group, active membership, and group chat history. In `GroupChatOverlay`, transitioning to the connected state triggers an immediate history refetch. When a player was removed while offline, refetching the group or active membership marks the player as not in the group, rendering the unavailable screen. When a session completed while offline, refetching the session triggers the transition to results.

Why: previously, `useGameSessionRealtime` only invalidated the session query and `useGroupRealtime` only invalidated the group query on connect. If a player lost connection across a round or phase change, guess state, link-outs, chat messages, active group membership, and session results could remain stale until an explicit event arrived or the page was manually refreshed.

---

## 2026-10-31 | Return 204 No Content for absent active import job

Decision: `GET /api/playlists/{playlistId}/import-jobs/active` returns 204 No Content instead of 404 Not Found when no import job is currently active for the playlist. Callers check for absence of active import data without treating it as an HTTP error, and the OpenAPI client is regenerated to reflect the updated contract.

Why: 404 responses are logged as network errors in browser developer tools and console telemetry, despite the absence of an active import being a normal, frequent poll state. Returning 204 No Content communicates that the endpoint resolved successfully with no active job, avoiding false error logs while maintaining straightforward absence checks in the frontend.

---

## 2026-10-31 | Song track attachment timing at DJ turn start

Decision: the DJ's captured song track attaches to peer transceivers immediately upon becoming the DJ for the round. Pre-attaching prior to turn start is omitted.

Why: WebRTC transceivers in the song mesh are maintained across all session players with `sendrecv` direction and negotiated Opus parameters throughout the session. Calling `replaceTrack` switches the audio source immediately without SDP renegotiation or ICE restart. The player becomes the DJ at the beginning of the round during the three-second round intro, multiple seconds before the DJ opens YouTube and starts playback. The sender is therefore fully warm before audio flows, with no audible start-up delay. Pre-attaching prior to round start would also risk audio leaking from the upcoming DJ's tab while the previous round's reveal and scoring screen is still visible.

---

## 2026-10-31 | Sound-bar canvas zoom scaling and reduced motion

Decision: `drawSoundBars` and `SoundBars` scale canvas backing dimensions by `window.devicePixelRatio` with a matching 2D context transform, maintain a static resting pattern when audio levels are silent or absent, and enforce the static resting pattern when `(prefers-reduced-motion: reduce)` matches. `SoundBars` listens to resize events, ResizeObserver changes, and `prefers-reduced-motion` media query updates to trigger redraws.

Why: scaling canvas backing stores by `devicePixelRatio` avoids blurriness and clipping across zoom levels (100%, 125%, 150%, 200%). Providing the static resting state when levels are at or below the silence floor ensures the card visualizer remains steady without audio. Respecting `prefers-reduced-motion` eliminates bouncing bar animations for players who prefer reduced motion, keeping the resting pattern displayed regardless of incoming audio streams.

---

## 2026-10-31 | Two-factor screens and second login step

Decision: the `/settings` route presents two-factor authentication controls alongside profile settings. When disabled, setup generates a TOTP provisioning QR code and secret, requiring confirmation code entry before returning one-time backup codes with copy and download options. When active, disabling requires proof via the account's current password or an authentication code. The login page (`/login`) handles `twoFactorRequired` responses by displaying a dedicated second verification step that accepts either a 6-digit TOTP code or a backup code.

Why: users require a clear, guided setup flow with visual QR scanning and manual secret entry to configure authenticator apps, immediate preservation of one-time recovery codes, and proof of possession or credential ownership to disable protection. Supporting both TOTP codes and backup codes seamlessly on the login page preserves account access even when an authenticator device is lost or unavailable.

---

## 2026-10-31 | Load test harness, container resource sizing, and active-game admission limit

Decision: a repeatable load testing tool is established in `scripts/loadtest` (`run_loadtest.py`) to simulate N concurrent games of 4 to 8 players across the full game lifecycle: registration, group invite joins, STOMP over WebSocket connections, WebRTC voice and song mesh signaling, pre-game audio check, active player card placements, and betting. Core enforces an active-game admission limit via `game.session.max-active-games` (default 50, environment variable `MAX_ACTIVE_GAMES`). When active sessions reach capacity, new session starts (both at audio check initiation and game start) return HTTP 503 Service Unavailable with the body message "Server is at maximum game capacity. Please try again shortly.". Container resource allocations in `scripts/azure/create-container-apps.ps1` are confirmed at 1.0 vCPU and 2.0 GiB RAM for core, and 0.5 vCPU and 1.0 GiB RAM for AI.

Why: core manages process-local game session state, timer tasks, and STOMP message brokering. Establishing an explicit admission ceiling of 50 concurrent active games keeps peak memory utilization safely below 1.5 GiB, preventing garbage-collection pauses from disrupting real-time round timers and WebRTC signaling. An immediate HTTP 503 response informs users clearly of temporary server capacity constraints rather than degrading existing matches.

---

## 2026-10-31 | Default tiered JIT compilation and always-on Azure Container App replicas

Decision: core retains default Tiered Compilation (C1 + C2) by removing `-XX:TieredStopAtLevel=1` from `backend/Dockerfile`, and `scripts/azure/create-container-apps.ps1` sets `$MinReplicas = 1` for both core and AI services.

Why: both Azure Container Apps run one always-on replica because core game and STOMP session states are process-local. With an always-on replica, startup time is incurred once at deployment rather than on user request. Under load testing across concurrent games, C2 optimizes hot execution paths (STOMP routing, Jackson serialization, JWT authentication), delivering lower p95/p99 action latencies and reduced CPU consumption compared to C1-only compilation, while total heap and metaspace memory remain safely within the 2.0 GiB container budget.

---

## 2026-10-31 | Production deployment smoke test script and AI reachability check

Decision: a deployment smoke test script `scripts/smoke-test-production.sh` is created to verify production environment health across both hosting tiers. It tests Core unauthenticated health probes (`/actuator/health`, `/actuator/health/liveness`, `/actuator/health/readiness`), public HTTPS API routes (`/api/enums/countries`), TLS WebSocket upgrade and STOMP handshake on `/ws`, frontend protected-route proxy redirection (`/playlists` returning HTTP 307 to `/login` without a `session_hint` cookie and passing through with HTTP 200 when present), and Core to AI service reachability via `AiServiceHealthIndicator`. Running the script against production (`https://api.hittiguess.com` and `https://www.hittiguess.com`) passed all checks with zero failures.

Why: post-deployment verification requires automated validation of the entire network path: DNS resolution, edge TLS termination, CORS and origin policy, frontend middleware routing, and internal inter-service communication between Container Apps. Consolidating these checks into a repeatable script provides immediate confirmation following releases.

Note, 2026-11-13: the AI reachability claim no longer holds. `PublicHealthController` (2026-11-06 entry below) checks the database only and returns a top-level status without an `aiService` component, so the script's check falls back to that status and passes without contacting AI. A replacement check is an open task in TASKS.md.

---

## 2026-10-31 | Hetzner single-server deployment specification, Caddy reverse proxy, and cutover plan

Decision: backend deployment for migration from Azure Container Apps to a single Hetzner Cloud virtual server (CPX31: 4 vCPU, 8 GiB RAM in Germany, priced at €13.60 monthly) is established. The deployment specification in `scripts/hetzner/docker-compose.yml` packages Caddy 2.9, Core, AI, and Grafana Alloy. Caddy manages automated Let's Encrypt TLS certificates on ports 80 and 443, proxies API and WebSocket traffic to Core on an internal Docker bridge network, blocks external access to `/actuator/prometheus` with HTTP 403, and exposes `/caddy-health`. Core and AI containers publish no host ports and communicate via `internal_network`. Grafana Alloy scrapes Core and AI metrics over the bridge network and remote-writes to Grafana Cloud Prometheus. Secrets are documented in `scripts/hetzner/.env.hetzner.example`. An isolated rehearsal script `scripts/hetzner/rehearse_isolation.py` and unit test suite `scripts/test_hetzner_deployment.py` validate compose syntax, resource limits, Caddy routing, and environment variable coverage. DNS cutover (with 60-second pre-cutover TTL reduction) and instantaneous DNS rollback procedures are documented in `docs/ARCHITECTURE.md`.

Why: Azure Container Apps hosting incurs consumption costs and complexity that are eliminated by consolidating the backend onto a single fixed-price Hetzner server well within the $20 monthly project ceiling. Specifying Docker Compose, automated Caddy TLS, and isolated network boundaries in advance allows end-to-end rehearsal before the Azure free trial credit expires, providing low-risk DNS cutover with immediate rollback capability.

---

## 2026-10-31 | Core management port isolation, dashboard import tooling, and telemetry delivery verification

Decision: core management and Prometheus scraping are isolated on an internal-only management port via `management.server.port=${MANAGEMENT_SERVER_PORT:8081}`. In `SecurityConfig`, requests arriving on the management port are permitted, allowing internal scraping by Grafana Alloy without requiring user JWT authentication. The public application port (8080) does not serve the Prometheus scrape endpoint, and `PublicHealthController` serves `/actuator/health` and probe endpoints on port 8080 when the management port is active. Grafana Alloy configurations in `observability/alloy/config.alloy` and `scripts/hetzner/config.alloy` scrape `core:8081/actuator/prometheus` and `ai:8000/metrics`. Dashboard import tooling `scripts/observability/import_dashboard.py` uploads `hittiguess-overview-dashboard.json` to Grafana Cloud. Uptime monitoring is verified via `scripts/observability/setup_uptime_monitoring.py`. Telemetry delivery across Sentry (envelope ingestion), OpenTelemetry (traces and logs gateway), and Grafana Cloud Prometheus is audited via `scripts/observability/verify_telemetry_delivery.py` with credential gating and strict secret masking.

Why: scraping Prometheus metrics requires an unauthenticated endpoint for Alloy, but exposing Prometheus metrics on public application ingress would leak internal JVM and application metrics to the internet. Isolating Actuator on internal port 8081 ensures public ingress on port 8080 cannot reach Prometheus metrics while internal scrapers operate freely without login friction. Automating dashboard import, uptime monitoring, and credential-gated delivery validation completes production observability.

---

## 2026-10-31 | Data retention category lifetimes, database cascading, and automated retention sweepers

Decision: explicit retention periods are defined across all data categories in `docs/legal/privacy-policy.md` and enforced by automated background sweepers in the core backend. Unverified local accounts (`email_verified = false`) are tracked via a new `created_at` timestamp on `users` (migration V55) and purged after 7 days by `AccountRetentionSweeper` (calling `AccountRetentionService`). Foreign keys on `refresh_tokens`, `password_reset_tokens`, and `email_verification_tokens` are migrated to cascade on delete, and `TokenRetentionSweeper` (calling `TokenRetentionService`) runs hourly to purge expired refresh tokens, expired or used password reset tokens, and expired email verification tokens. `PipelineRetentionSweeper` (calling `PipelineRetentionService`) runs daily to purge terminal pipeline runs (`DONE`, `FAILED`, `CANCELLED`) completed over 30 days ago along with their stage jobs, and cleans orphaned terminal jobs. Ephemeral group chat messages cascade-delete automatically upon group expiration or admin deletion via the existing `GroupExpirySweeper`, while raw analytics events continue to be retained for 365 days by `AnalyticsRetentionSweeper`.

Why: privacy compliance and database hygiene require bounded lifetimes for all categories of personal and operational data. Adding `created_at` to `users` allows distinguishing stale abandoned registrations from active accounts without relying on transient token state. Cascading foreign keys ensure account deletion and unverified account cleanup never leave orphaned security tokens or trigger foreign key violations. Isolating retention logic into discrete domain services covered by integration tests ensures automated enforcement matches published policy statements.

---

## 2026-10-31 | Complete account deletion and privacy export coverage

Decision: account deletion and personal data export are audited and verified against every data category promised in `docs/legal/privacy-policy.md`. Migration `V56__cascade_user_deletions.sql` establishes foreign key delete cascades on `two_factor_backup_codes`, `chat_messages`, `saved_playlists`, `members`, `players`, and `song_confirmations`, and sets `reporter_id` on `song_reports` to null upon user deletion. In `UserService.deleteUser()`, user chat messages, saved playlist bookmarks, two-factor backup codes, and active group memberships are cleared before user record deletion. If a deleted user is the sole member of an active group, the group and its staged songs are removed. The service publishes `AccountHistoryDeleted` to synchronize deletion with the history database. `PersonalDataExportService` and `PersonalDataExportDTO` are expanded to export every category specified in the privacy policy: account credentials and profile metadata, registration timestamp, avatar image bytes, two-factor authentication status, owned and joined playlists with per-member permissions, submitted songs, active group membership, sent chat messages, completed game history, and song research observations. Two integration test suites, `UserAccountDeletionIntegrationTest` and `PersonalDataExportIntegrationTest`, verify that `DELETE /api/users/me` leaves no personal data in any database table and that `GET /api/users/me/export` produces the complete promised payload.

Why: GDPR compliance and data protection standards require that user account deletion leaves no residual personal data across relational tables or auxiliary databases, and that data portability requests export all collected personal data categories. Enforcing explicit database-level cascades and service-level group departures prevents foreign key constraint failures and orphaned records.

---

## 2026-10-31 | Cookie and browser storage audit and strictly necessary classification

Decision: an audit of all cookies and browser storage mechanisms across the application is conducted and documented in `docs/legal/privacy-policy.md`. Every cookie (`access_token`, `refresh_token`, `session_hint`, `XSRF-TOKEN`, `sidebar_state`, `oauth2_auth_request`), local storage preference (`theme`, `hittiguess-microphone-device-id`, `hittiguess-speaker-device-id`, `hittiguess-microphone-volume`, `hittiguess-speaker-volume`, `hittiguess-song-volume`, `hittiguess-noise-gate-sensitivity`, `hittiguess-rnnoise-enabled`, `hittiguess-active-playlist-import`), and session storage key (`hittiguess-round-intro-seen-[sessionId]`, `hittiguess.audioShareWarningDismissed`, `bulk-import-progress-events`, `bulk-import-connection-state`) is confirmed to be strictly necessary under the ePrivacy Directive (Directive 2002/58/EC Article 5(3)) and the GDPR for user authentication, CSRF mitigation, audio hardware operation, or persisting explicit user display preferences. The client-side Sentry error monitoring SDK sets no cookies or storage keys. Zero advertising, tracking, or third-party profiling cookies exist on the site. Because all storage is strictly necessary, no cookie consent banner is required. An automated unit test in `frontend/lib/cookie-and-storage-audit.test.ts` scans frontend source code and asserts that every discovered cookie and storage key matches the documented inventory in `docs/legal/privacy-policy.md`.

Why: ePrivacy Directive Article 5(3) exempts cookies and storage strictly necessary for the delivery of an information society service requested by the subscriber. Documenting each individual cookie and storage key with its purpose and verifying that no third-party tracking cookies or advertising pixels exist establishes compliance without burdening users with an intrusive consent banner.

---

## 2026-10-31 | YouTube API Services compliance verification and policy checklist

Decision: a compliance review against the YouTube API Services Developer Policies and Terms of Service is completed. `docs/legal/privacy-policy.md` is updated to explicitly name YouTube API Services and link to the Google Privacy Policy (https://www.google.com/policies/privacy). `docs/legal/terms-of-service.md` is updated to bind users to the YouTube Terms of Service (https://www.youtube.com/t/terms). The zero-embed playback policy is confirmed across the application, directing DJs to play audio on the official YouTube website or in the official YouTube mobile app via explicit link-out. The 29-day duration refresh cycle in `SongDurationRefreshService` is verified, automatically wiping expired durations that are not refreshed. `PipelineRetentionService` and `PipelineJobRepository` are extended to purge completed and failed playlist import jobs older than 30 days, guaranteeing that raw video titles and channel names are deleted within the 30-day retention ceiling. Video thumbnails are confirmed to never be cached or stored in database tables, resolving directly from YouTube's public image CDN. Quota expenditure is confirmed to use only single-unit operations (`videos.list` and `playlistItems.list`), providing daily headroom for 10,000 video imports and up to 500,000 batched duration lookups. A complete compliance checklist is added to `docs/ARCHITECTURE.md`.

Why: YouTube API Services Developer Policies (Section III) require clear privacy policy attribution, user binding to YouTube Terms of Service, a 30-day maximum retention lifetime on unrefreshed API data, and strict player integrity. Documenting code contracts in the technical architecture and enforcing automated retention ensures continuous compliance.

---

## 2026-10-31 | Public credits and licences page and upstream terms verification

Decision: a public `/credits` page (`frontend/app/(marketing)/credits/page.tsx`) is created and linked from the shared public footer. It attributes all external music and knowledge data providers, open-source typography, and browser client libraries in compliance with their respective licences and notices. Data sources include MusicBrainz (core fields under CC0 1.0, supplementary content under CC BY-NC-SA 3.0), Discogs (attribution statement "Data provided by Discogs" under Discogs API Terms of Use), Wikidata (structured entities under CC0 1.0 Universal), Wikipedia (article prose under CC BY-SA 4.0 and GFDL, with links to specific articles consulted), and YouTube (audio playback and duration metadata under YouTube API Services, YouTube Terms of Service, and Google Privacy Policy). Display and body fonts (Bungee, Baloo 2, Space Grotesk, Kanit) are attributed under the SIL Open Font License 1.1. Client-side browser dependencies (React, Next.js, Tailwind CSS, Radix UI, Lucide Icons, Sentry SDK, StompJS, RNNoise worklet) are listed with their respective MIT, ISC, Apache 2.0, and BSD-3-Clause licences. Upstream provider terms were verified against current releases; no terms or licensing permissions have changed. Unit tests in `credits/page.test.tsx` assert the presence of all required notices, links, and footer navigation.

Why: compliance with open-source licences, Creative Commons data attributes, and external API terms of service requires accessible public attribution. Centralizing data source notices, font licences, and third-party software disclosures on a dedicated public page satisfies attribution mandates cleanly.

---

## 2026-11-01 | Comprehensive SEO metadata and robot indexing controls

Decision: root and route-level search engine metadata is established across the Next.js frontend. Root layout `frontend/app/layout.tsx` exports `metadataBase` configured with `NEXT_PUBLIC_APP_URL` (defaulting to `https://hittiguess.com`), a unified title template (`%s | hittiguess` with default `hittiguess | Multiplayer Music Guessing Game`), an overarching product description, root canonical URL configuration (`./`), and light and dark `themeColor` definitions via Next.js `viewport`. Marketing and public pages (`/`, `/about`, `/credits`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`) export descriptive titles, summaries, and page canonical URLs. Authenticated application layouts (`(app)/layout.tsx`), invite join wrappers (`(join)/layout.tsx`), and authentication callback routes (`(auth)/oauth2/redirect/layout.tsx`) enforce `{ robots: { index: false, follow: false } }` to ensure private user sessions and temporary join links are excluded from search crawler indexing. Automated tests in `seo-metadata.test.ts` assert root layout metadata, viewport theme colors, public route descriptors, and strict noindex directives for private application segments.

Why: public marketing and informational pages need structured search metadata and canonical URLs for discoverability and social link previews, while private authenticated surfaces, invitation tokens, and OAuth callbacks must be blocked from search engine crawlers.

---

## 2026-11-01 | Dynamic robots.txt and sitemap.xml route generation

Decision: search engine crawler discovery and boundary rules are automated via `frontend/app/robots.ts` and `frontend/app/sitemap.ts`. The generated `robots.txt` explicitly allows public marketing and informational endpoints (`/`, `/about`, `/credits`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`), while strictly disallowing administrative interfaces (`/admin`, `/admin/*`), internal authenticated application routes (`/playlists`, `/groups`, `/history`, `/explore`, `/sessions`, `/settings`), invite link patterns (`/playlists/join/*`, `/groups/join/*`), and OAuth redirection paths (`/oauth2/*`). It advertises the canonical sitemap location at `/sitemap.xml`. The generated `sitemap.xml` provides indexable entries for key public pages with priorities and change frequencies. Unit tests in `robots-and-sitemap.test.ts` assert the output structure of both configurations, and Next.js static compilation generates both endpoints.

Why: search engines require clear indexing boundaries to locate public informational content efficiently while preventing crawler traversal into authenticated user sessions, ephemeral invite tokens, and administration tools.

---

## 2026-11-01 | Email notification content compliance and contact address integration

Decision: transactional email templates in `EmailService` and configuration in `EmailConfig` are updated to provide full multipart delivery with explicit origin attribution and support channels. Both verification and password reset messages include the product name ('hittiguess'), the official project contact address (`contact@hittiguess.com`, configurable via `email.contact-address`), and an explanatory note identifying that the message was triggered by a user sign-up or password reset request. In addition to formatted HTML, every dispatch builds and delivers a plain-text counterpart (`.text(plainTextBody)`) to ensure compatibility with plain-text email clients and spam filter heuristics. Unit tests in `EmailServiceTest` assert that both HTML and plain-text payloads contain the product name, contact address, activation or reset link, and user request trigger note.

Why: email deliverability and anti-abuse standards require transactional messages to clearly state why the recipient received the email, offer a direct contact mechanism for inquiries, and provide a plain-text fallback alongside HTML markup.

---

## 2026-11-01 | Endpoint authorization matrix and cross-user ownership verification

Decision: endpoint authorization is reinforced across the Spring Boot core service and audited by an automated test suite walking every handler mapping in the Spring registry. The public allow-list in `SecurityConfig` (`PUBLIC_ALLOW_LIST`) is extracted into an explicit constant covering authentication endpoints (`/auth/**`), OAuth flows (`/oauth2/**`, `/login/oauth2/**`), API documentation (`/swagger-ui/**`, `/v3/api-docs/**`), enum lookups (`/api/enums/**`), invite previews (`/api/playlists/invites/*/preview`, `/api/groups/invites/*/preview`), avatar image retrieval (`/api/users/*/avatar`), ground truth queries (`/api/ground-truth/**`), health checks (`/actuator/health/**`, `/health`), and error dispatches (`/error`). Three 2FA authentication endpoints (`/auth/2fa/setup`, `/auth/2fa/confirm`, `/auth/2fa/disable`) are gated on active user authentication. All `/api/admin/**` endpoints are gated on the `ADMIN` role at the Spring Security filter chain level (`.requestMatchers("/api/admin/**").hasRole("ADMIN")`), providing defense in depth alongside `AdminAccessGuard`. A comprehensive test suite in `EndpointAuthorizationMatrixTest` inspects `RequestMappingHandlerMapping`, asserting that the public allow-list matches the exact intended specification, that every mapping outside the allow-list answers HTTP 401 without a session, that every `/api/admin/**` mapping answers HTTP 403 for a normal user, and that cross-user resource tampering on playlists, groups, sessions, songs, personal exports, and avatar uploads is rejected with HTTP 403.

Why: security posture requires positive authorization boundaries across all registered controller endpoints. Explicitly declaring public routes in a single constant and validating them against the live handler mapping ensures routes added in the future cannot accidentally bypass authentication. Enforcing admin role restrictions at the filter chain level stops unauthorized requests before controller parameter resolution or service invocation.

---

## 2026-11-01 | CSRF exemption audit, cookie security posture, and state-changing rejection tests

Decision: CSRF exemption and cookie security attributes are verified across the Spring Boot core service. The CSRF exemption list in `SecurityConfig` (`CSRF_EXEMPT_ENDPOINTS`) is consolidated into an explicit constant covering pre-login actions (`/auth/register`, `/auth/login`), unauthenticated multi-factor verification (`/auth/2fa/verify`), email confirmation (`/auth/verify-email`), password resets (`/auth/password-reset/**`), token rotation (`/auth/refresh`), error handling (`/error`), and OAuth authorization handshakes (`/oauth2/**`, `/login/oauth2/**`). Each exempt route is confirmed safe without a CSRF token: pre-login routes have no authenticated session to exploit, email and password-reset confirmations require possession of single-use high-entropy tokens, OAuth handshakes are bound by authorization request state cookies, and `/auth/refresh` is strictly path-scoped to cookie rotation without altering profile state. All mutations affecting active user sessions (`/auth/logout`, `/auth/2fa/setup`, `/auth/2fa/confirm`, `/auth/2fa/disable`) and all `/api/**` mutations enforce CSRF protection. In production (`appEnv=prod`), `SecurityConfig.csrfTokenRepository()` configures `Secure=true` and `SameSite=None` on the `XSRF-TOKEN` cookie while leaving `HttpOnly=false` so the frontend client can read and submit the token. In development, the cookie omits `Secure` and `SameSite=None` to support localhost testing. `CsrfCookieDomainTest` verifies production and development cookie attributes. `CsrfSecurityTest` verifies that state-changing requests across HTTP methods (POST, PUT, PATCH, DELETE) and domains (`/api/playlists`, `/api/groups`, `/api/admin/users/1/role`, `/auth/logout`, `/auth/2fa/setup`) without a CSRF token are rejected with HTTP 403 Forbidden, and that requests with valid cookie and header pairs pass validation.

Why: the Next.js frontend and Spring Boot backend run on separate subdomains in production, requiring cross-site cookies with `SameSite=None` and `Secure=true`. When cookies are sent cross-site, CSRF tokens prevent forged third-party requests against authenticated sessions. Endpoints exempt from CSRF validation must be limited to operations that cannot abuse an existing session or that rely on cryptographic proof of possession.

---

## 2026-11-01 | CORS origins, explicit methods and headers, and foreign origin rejection

Decision: Cross-Origin Resource Sharing (CORS) configuration is audited and tightened across the Spring Boot core service. In production (`application-prod.properties`), default allowed origins are set to `https://hittiguess.com,https://www.hittiguess.com`, removing obsolete domain references. In development (`application.properties`), the default origin is `http://localhost:3000`. Wildcards with credentials are strictly prohibited: `SecurityConfig` throws an `IllegalStateException` during initialization if the configured allowed origins contain `*`. The preflight configuration in `corsConfigurationSource()` replaces header wildcards with an explicit allow-list: methods are restricted to `GET, POST, PUT, PATCH, DELETE, OPTIONS`, allowed headers are restricted to `Content-Type, Accept, X-XSRF-TOKEN, X-Request-Id, Authorization`, exposed headers expose `X-Request-Id`, credentials remain enabled (`allowCredentials=true`), and preflight cache duration is set to 3600 seconds. Automated tests in `CorsIntegrationTest` assert that preflight requests from allowed origins return the expected origin and headers without wildcards, that preflight and simple requests from foreign origins are rejected with HTTP 403 Forbidden without CORS headers, and that requests attempting unapproved headers are rejected. Unit tests in `SecurityConfigTest` assert configuration properties and wildcard rejection.

Why: browsers reject credentialed CORS responses that return wildcard origin headers, and accepting wildcards on origins or headers would permit unauthorized origins to execute cross-domain requests using stored user authentication cookies. Limiting allowed methods and headers to the exact set required by the frontend client prevents unintentional exposure of administrative or internal HTTP capabilities to third-party web origins.

---

## 2026-11-01 | Rate limiting review, proxy header handling, and sensitive endpoint protection

Decision: rate limiting is audited and tightened across HTTP endpoints and real-time STOMP messaging in the Spring Boot core service. In `RateLimitingFilter`, separate dedicated token buckets enforce distinct thresholds: authentication and email confirmation routes (`/auth/login`, `/auth/register`, `/auth/resend-verification`, `/auth/password-reset/request`, `/auth/password-reset/confirm`, `/auth/verify-email`, `/auth/2fa/verify`) are restricted to 5 requests per minute keyed by client IP; song additions and playlist imports (`POST /api/playlists/*/songs`, `POST /api/playlists/*/imports`, `POST /api/playlists/*/import-jobs`, `POST /api/bulk-import`, `POST /api/bulk-import/expand`, `POST /api/metadata/song`) are restricted to 10 requests per minute keyed by authenticated user or IP; abuse report submissions (`POST /api/reports`, `POST /api/confirmations`) are restricted to 5 requests per minute; avatar image uploads (`PUT /api/users/me/avatar`) are restricted to 5 requests per minute; and general HTTP requests allow up to 60 requests per minute. When running behind Azure Container Apps or reverse proxies, `server.forward-headers-strategy=native` ensures Tomcat's `RemoteIpValve` extracts the genuine client IP from `X-Forwarded-For` only when requests originate from trusted internal proxies, discarding spoofed upstream values, while direct connections retain the socket address. For real-time STOMP messaging, chat text sending is limited to 5 messages per 10 seconds in `ChatService`, card placement drag previews are capped at 30 updates per second in `GameSessionService`, and WebRTC signaling relays (`SongSignalingController` and `VoiceSignalingController`) enforce a limit of 30 signals per 10 seconds per user, throwing `RateLimitExceededException` when breached. Comprehensive integration tests in `RateLimitingReviewIntegrationTest`, `SongSignalingControllerTest`, `VoiceSignalingControllerTest`, and `ChatServiceTest` verify that each limit returns HTTP 429 or throws rate-limiting exceptions after reaching its threshold and recovers after reset.

Note, 2026-11-13: partly superseded by 2026-11-06: the shared 5 per minute authentication bucket and the report and metadata routes listed above are outdated. The song-and-import and avatar buckets, the proxy header handling and the STOMP limits still stand.

Why: rate limits must match the operational cost and vulnerability profile of each specific action. Unauthenticated authentication and recovery endpoints attract credential stuffing and enumeration, whereas media processing, song deduplication, and LLM metadata extraction consume substantial computing and third-party API quotas. Keying on socket addresses or valve-verified client addresses behind trusted proxies prevents attackers from evading limits through fake forwarded headers, while bounding real-time WebSocket traffic prevents broker overload and network flooding.

---

## 2026-11-06 | Game session state changes serialize on the session row

Decision: every state-changing `GameSessionService` entry point (player actions over STOMP or HTTP, socket connect and disconnect, and every scheduled round effect) takes a `SELECT ... FOR UPDATE` lock on its `game_sessions` row before it reads any session, player, or round state, and holds it until commit. Effects scheduled by round id or player id look the session id up first with a scalar query, so nothing is loaded before the lock. Round timers carry the timestamp they were scheduled for (`lockedInAt`, `bettingWindowEndsAt`, `scoredAt`, or the player's `disconnectedAt`) and return unless the stored value still matches, the pattern `djDisconnectTimeoutEffect` already used. Timestamps the service writes are truncated to microseconds, the precision Postgres stores, so a value read back in a later transaction compares equal. The winning bet on a correct gap is the earliest accepted one, ordered by `placedAt` and then id.

Why: round transitions were check-then-act on `round.status` in separate READ COMMITTED transactions, run from STOMP inbound threads and a four-thread scheduler, so the last skip and the betting-window timer could both reveal and score a round, inserting the card twice and scheduling two next turns. One lock per session covers every path, including disconnect and reconnect, with a single lock order, and contention stays limited to the eight players of one game. Matching the scheduled timestamp instead of comparing against the clock keeps a superseded timer from firing early after a pause without depending on the scheduler never running a few microseconds before its deadline.

---

## 2026-11 | Playlist access, email change, case-insensitive identity, and fail-closed environment

Decision: the playlist detail response hides the invite code and lists only the owner for a caller who is neither owner nor member, so a public playlist can be read without learning its invite code. Joining by invite grants read and write and no longer grants delete; the owner can still grant delete per member. An email change needs the current password, is stored as a pending address on the verification token, and replaces the account email only when the link mailed to the new address is opened, which also ends all sessions because access tokens carry the email. Google accounts cannot change email. Emails are stored in lower case and compared case-insensitively, with unique indexes on `lower(email)` and `lower(username)`; the migration stops with a message if two accounts share an email that differs only by case, and renames later case-duplicate usernames by appending the account id. A locked account answers with the same invalid-credentials response as a wrong password. Google sign-in requires `email_verified` and reports a duplicate-email clash as `account_exists`. The test-account seeder needs `dev.seed-test-accounts=true`, the container image sets `APP_ENV_REQUIRED=true` so startup fails without `APP_ENV`, and the production startup guard also rejects an `ADMIN` account with a `.local` address.

Why: a public playlist exposed its invite code, and the code gave full write and delete rights. An unverified email change let one account claim another person's address. Case-sensitive identity allowed lookalike accounts. A default of `dev` meant a deployment missing `APP_ENV` seeded an admin with a published password.

---

## 2026-11-06 | Per-endpoint auth limits, normalized paths, bounded limiter state, probe independence

Decision: `RateLimitingFilter` gives each authentication endpoint its own per-address bucket instead of one shared bucket: login 10 per minute, registration 5, resend-verification and password-reset request 3 each (the two that send mail), and password-reset confirm, verify-email and 2FA verify 10 each. The filter and `JwtAuthenticationFilter` match the decoded, normalized request path (`RequestPaths.normalizedPath`), so a percent-encoded spelling such as `/auth/%6Cogin` reaches the same rule as the plain one. The report limit now covers `POST /api/songs/*/reports` and `POST /api/songs/*/confirmations`, and the metadata limit covers `GET /api/metadata/song`, the real routes. IPv6 clients are keyed on their /64 prefix, and `RateLimiterRegistry` drops buckets idle for a full window with a periodic sweep, so memory is bounded by the keys active in one window. The `resetForTesting` hooks on production classes are gone; `RateLimitTestSupport` in the test sources clears the limiters of a bean by reflection. `ManagementPortStartupGuard` fails startup when `management.server.port` equals `server.port`, and the management-port permit rule only applies to a positive port. `PublicHealthController` serves liveness as a constant 200 and readiness from a database connection check cached for five seconds, with no outbound call to the AI service.

Why: the game is played in person, so many players share one address, and a single five-per-minute bucket across seven endpoints locked whole rooms out of logging in. Separate buckets keep brute-force protection per endpoint while mail-sending endpoints stay the tightest. Matching the raw request URI let an encoded path skip exact-match rules, and two limits pointed at routes that do not exist. A client holding a /64 can rotate through its addresses for free, and the unbounded map grew with every address seen. The management-port rule opens every endpoint on whatever port it matches, so a configuration that makes it the application port has to stop the process. Liveness that depended on the AI service and the database let an AI outage restart core in a loop, and an unauthenticated readiness endpoint that ran every health indicator made each probe an outbound request.

---

## 2026-11-13 | Request body cap, search bounds, and request validation

Decision: the core service refuses any request body over 1 MB with 413 in `RequestBodySizeLimitFilter`, ahead of security and rate limiting, and caps multipart uploads at 512 KB per file and 1 MB per request. Every request record with constraints is validated with `@Valid`, with maximum lengths on text and maximum sizes on lists. Catalog search escapes `%`, `_` and the escape character, needs at least 2 characters for a keyword and at most 200 in total, and returns at most 50 songs. Guesses are capped at 255 characters in `GameSessionService` because STOMP payloads skip `@Valid`, and `GuessMatcher` returns early when the lengths differ by more than its edit budget. YouTube links are accepted only over `http` or `https` on YouTube hosts, and internal or private addresses are refused in core and in the AI service. The password minimum stays at 6 characters.

Why: Tomcat applies no size limit to JSON bodies, so one request could hold megabytes of memory per thread. An unescaped `%` turned a keyword search into a full catalog listing. A guess longer than the 255-character column failed with 500, and the edit-distance matrix grew with the square of the guess length. Link fields went to the AI service and to YouTube unchecked, so a crafted link could point the services at internal addresses. The largest legitimate body, an admin seeding request of 1000 ordinary YouTube links, is under 100 KB.

---

## 2026-12-15 | Core jobs let the database idle (A-B1)

Decision: `IdleAwareJob` is the base of `SongEmbeddingScheduler`, `ResearchProcessingScheduler` (delivery), `GroupExpirySweeper`, and the new `VoicePresenceSweeper`. A job runs when a signal arrives, repeats after its active interval while a pass reports remaining work, and otherwise sleeps until the next idle boundary. The boundary is a multiple of `scheduling.idle-interval-seconds` (default 1800) on the clock, so all idle jobs and the readiness check wake a suspended database together. Signals fire after commit: JPA entity listeners on `Song`, `SongArtist`, `Group`, and `Member`, an enqueue in `SongResearchService`, an admin song edit, and the embedding stage resume. `StageWakeUps` now holds several listeners. An empty embedding pass plans a wake at the earliest `available_at` of a queued row. `PublicHealthController` caches a reachable readiness result until the next idle boundary (`health.readiness.cache-seconds`, default 1800) and an unreachable result for 5 seconds. Liveness never queries the database. `scripts/azure/apply-health-probes.ps1` is unchanged, because the probe period no longer sets the database query rate.

Why: fixed timers of 10, 20, 30, and 60 seconds plus a 10-second readiness query kept the compute from reaching Neon's 5-minute suspend threshold. Signals cover work that this process creates. A write from another process waits for the idle boundary. `PipelineStageDispatcher` keeps its own 10-minute idle poll, and the difficulty refresh, the song duration refresh, and the daily sweepers keep their long timers.

---

## Dropped from Story 58 (2026-12-17)

Story 58 covers the game screens only. These tasks were planned for the full UI rebuild and are not built. The original text follows.

- Define design tokens. Set six type sizes (`12px` minimum for UI text, `16px` mobile input floor, `16px` body copy in `rem`), unitless `line-height` scale (`1.15-1.2` display headings, `1.4+` wrapping text), descending heading sizes (`h1` > `h2` > `h3`), `em` letter spacing, `60ch-75ch` prose measure, `tabular-nums` on timers, counters, and tables, and true `--font-mono`. Resolve `kanit` font usage (drop unused or wire intentionally) and avoid synthetic bold or italic on Bungee and Space Grotesk. Set 4 px spacing steps, three radii, two shadows, three breakpoints, AA contrast in both themes (including placeholders, footer text, and light-theme buttons), and `--ease-out` / `--ease-drawer` motion tokens
  - Where: `frontend/app/globals.css`, `frontend/app/layout.tsx`, `docs/FRONTEND_IMPLEMENTATION_GUIDE.md`.
  - Depends on: the Owner approval above.
  - Tests: a contrast test for every text and background token pair, plus CSS token checks.
- Build one shared set of components: Button (wrapping when width-constrained, no `whitespace-nowrap` overflow), Input with visible `:focus-visible` ring and forced-colors `outline-transparent` fallback, Card (`minmax(0, 1fr)` header), Tabs, Dialog/Sheet/Popover/Menu (`inert`, focus trap/return, Escape, trigger `transform-origin`), PageHeader, PageContainer, EmptyState, ListRow, and shared `api-error.ts` and `download.ts`. Keep targets at least 24 px (`44 px` for touch), give icon-only controls `aria-label`, provide full-text fallbacks on truncated values, keep animations GPU-only and under `300 ms` (no `transition-all`, no `width`/`height`/`left`/`top` transitions, honor `prefers-reduced-motion` including `tw-animate-css`), and use logical CSS properties for spacing
  - Where: `frontend/components/ui` (replacing legacy `components/shadcn/*` wrappers), `frontend/lib/`.
  - Depends on: the design tokens task.
  - Tests: Vitest per component for variants, focus, accessible names, Escape, and reduced motion.
- Rebuild the app shell (F2). Add `<main id="main">` and a Skip to content link. Wrap primary nav in `<nav aria-label="Primary">` with `aria-current="page"`, export per-route `<title>` metadata (`title.absolute` on `/`), set `viewportFit: "cover"` and `scroll-padding-block-start`, and keep visible scroll cues on inner scroll boxes instead of global `scrollbar-width: none`. Replace `100vw` widgets, remove infinite `LogoBars` animation from persistent chrome, add a "How to play" help entry, and give phones a bottom bar instead of both side rails and voice in a sheet (`h-dvh`, one labeled icon set, slim away bar)
  - Where: `frontend/app/(app)/layout.tsx`, `app/layout.tsx`, `app/globals.css`, `components/app-sidebar.tsx`, `app-voice-sidebar.tsx`, `active-session-widget.tsx`, `components/logo.tsx`, `components/nav-user.tsx`.
  - Depends on: the shared components task.
  - Tests: component tests and the screenshot check at 390, 768 and 1440 in both themes.
- Rebuild playlists, Explore, playlist detail, edit, add song, and song detail on one library layout with one scroll per page. Fix `min-h-full` centering so tall song forms never top-clip. Make Explore and Edit grids responsive, put `Save` before `Cancel` in DOM and visual order on Edit, move secondary header actions past 3 into a menu, bind labels and `aria-label`s on search/color/switch/member-grant controls, and add `role="progressbar"` on import
  - Where: `frontend/app/(app)/playlists`, `explore`.
  - Depends on: the shared components and app shell tasks.
  - Tests: component tests and the screenshot check at 390, 768 and 1440 in both themes.
- Rebuild history and settings. Split `settings/page.tsx` into four section cards, add `<caption>`, `text-end`, and `tabular-nums` on history columns, cap settings prose at `60ch`, and set `autocomplete`, `inputmode`, `noValidate`, and `aria-invalid` on profile and 2FA forms
  - Where: `frontend/app/(app)/history`, `settings`.
  - Done when: the email change and settings forms have tests.
  - Depends on: the shared components and app shell tasks.
  - Tests: component tests and the screenshot check at 390, 768 and 1440 in both themes.
- Unify the public, auth, invite, 404, and error pages under one header and heading style. Use `margin-inline-start` on landing `.hero-timeline` for RTL, `min-h-dvh`, `70ch` prose cap, and `text-pretty` on `/about` and `/credits`. Use typographic punctuation and natural-case CSS headings, `<html dir="ltr">` and `<bdi>` around user names and URLs, `<Link>` navigation and bound labels on `(join)` pages, and fix `not-found.tsx` header spacing
  - Where: `frontend/app/(marketing)`, `app/(join)`, `app/layout.tsx`, `not-found.tsx`, `error.tsx`, `global-error.tsx`.
  - Depends on: the shared components and app shell tasks.
  - Tests: component tests and the screenshot check at 390, 768 and 1440 in both themes.
- Rebuild the admin pages with card rows on phones, `overflow-x-auto` on wide tables, `@max-3xl:contain-none` and `min-w-0` on reports, responsive stage grids on backfill queue, and `tabular-nums` on counts
  - Where: `frontend/app/(app)/admin`.
  - Depends on: the shared components and app shell tasks.
  - Tests: component tests and the screenshot check at 390, 768 and 1440 in both themes.

---

## 2026-12-17 | Story 58 covers the game screens only

Decision: the owner approved the game screen mockups on 2026-12-17. Story 58 builds the lobby, gameplay, betting, reveal and results screens from them, plus square four-tile playlist covers. Playlists, Explore, History, Settings, admin and the public pages keep their current design. The full redesign tasks for the app shell, the shared component set, the design tokens and those screens are dropped (`ARCHIVE.md`).

Why: the owner wants the game screens to feel like a game and keeps the other screens.

---

## Superseded decisions, 2026-12-18

Both entries below moved unchanged from `DECISIONS.md`. The 2026-12-18 entry "In-room play model" replaces their device and pairing rules.

## 2026-12-14 | Semi-remote play mode for one room, and native apps as a mobile option

Decision: a new semi-remote play mode serves people in one room. A presenter device on a TV shows the timeline. Phones are controllers that move the card with arrow buttons instead of dragging. A separate DJ device plays the music on YouTube. There is no screen or audio sharing. The existing remote mode stays desktop only for playing. Phones must support everything else, such as finding and joining playlists and adding songs. Native mobile apps are an option instead of Flutter.

Why: the players share one room, so one screen shows the timeline for everyone and one device plays the music for everyone. Arrow buttons avoid triggering the phone back gesture, which dragging can do.

## 2026-12-16 | Semi-remote mode rules (superseded 2026-12-18)

Moved from DECISIONS.md unchanged. Superseded by the host-as-TV model: no separate TV or DJ device and no pairing; the host device is a display only and joins to play from its own phone; the DJ is a rotating or fixed player.

## 2026-12-16 | Semi-remote mode rules

Decision: room mode is a per-group play mode in the lobby. It has no audio check, audio pause, or screen sharing. The active player moves the card with arrow buttons on their own phone and taps Lock in; the presenter device never moves cards. The presenter on the TV shows timelines, the active player, the timer, and the reveal, and never hidden title, artist, year, or placement result before reveal. The DJ device is a separate paired screen, not a member; room mode has no DJ player role, so every member takes turns, guesses, and bets. The active player types the title and artist guesses on their phone. Other players bet from their phones during the 15-second window. Tokens, scoring, and win condition stay the same. The host screen shows a short pairing code; presenter and DJ devices enter it and receive a session-scoped token without an account. Room mode supports 2 to 8 players. The unused game start and presence routes (`session/generate`, `session/start-with-songs`, `session/start-custom`, `disconnect`, `reconnect`) are removed. Disconnects follow the A-M5 rule; if the DJ device is offline, the active player's phone also shows the YouTube link. Story 59 is Ready.

Why: one shared screen shows the timeline while phones act as private controllers and the music plays from a separate paired device. Arrow buttons avoid the phone back gesture.

## Release 1: Legal and compliance

The privacy policy and terms rewrites, their approval, the legal pages and the sign-up consent run last, in the section "Last: admin screens and legal pages" before Release 6.

Story 56 covers the six Release sections for public launch readiness. The app is already open to anyone (closed-beta gate removed; see `DECISIONS.md`), so these items gate public marketing rather than access. Drafts in `docs/legal` describe the app as of 2026-10-31 and remain drafts until the rewrite tasks replace them using the owner decisions recorded 2026-12-16. None of this is legal advice; Owner items require a person to decide or sign off.

- [x] Owner: decide the legal basics the other tasks in this section depend on and record them in `DECISIONS.md`: the person or entity named as data controller, a contact mailbox on the project's own domain (the drafts use a personal address), the minimum age (13 or 16, 16 being the EU default), the governing law, and whether a lawyer reviews the final texts
- [x] Data retention: define a period for each data category in the privacy policy and implement what is missing. Known gaps: no purge of accounts that never verified their email, and unclear lifetimes for expired refresh tokens, password-reset tokens, finished pipeline jobs, and chat history of deleted groups. Existing: analytics events 365 days (`AnalyticsRetentionSweeper`), group expiry (`GroupExpirySweeper`), Log Analytics 30 days.
  - Done when: a scheduled sweeper removes each category past its period, each sweeper has an integration test, and the policy states the same numbers.
- [x] Account deletion and export completeness: an integration test that creates a user with playlists, group membership, chat messages, history rows, a two-factor secret and an avatar, runs `DELETE /api/users/me`, and asserts that no personal data remains anywhere (including the history database via `AccountHistoryDeleted`); another that asserts the export (`PersonalDataExportService`) contains every category the privacy policy promises. Fix every gap found.
- [x] Account deletion, export and retention follow-ups: deleting a previously banned user or the last member of a saved, group-linked playlist no longer fails on a foreign key (`PlaylistRemovalService`, `V59`); deletion is rejected while the user is in an active game session; import job retention uses the `DONE` status and stage-job retention only touches terminal runs; retention days below 1 fail startup; the export includes own song reports, confirmations, saved playlists, import quota usage and import jobs; failed-login analytics events no longer store the attempted username and analytics events naming a deleted account are erased. Tests: the matching unit and integration tests in `UserServiceTest`, `UserAccountDeletionIntegrationTest`, `PipelineRetentionIntegrationTest`, `RetentionConfigurationValidationTest`, `PersonalDataExportIntegrationTest`, `AnalyticsEventErasureIntegrationTest`.
- [x] Cookie and storage audit: list every cookie and browser storage key the site sets (`access_token`, `refresh_token`, `session_hint`, `XSRF-TOKEN`, the theme and audio-device preferences, the Sentry SDK) and state in the privacy policy that they are strictly necessary. Add a consent banner only if the audit finds a non-essential cookie or tracker; if the launch analytics task adds one, use a cookieless tool so no banner is needed.
- [x] Copyright and takedown route: add a section to the terms and a `/copyright` page (or a section of `/terms`) with the contact address, what a notice must contain, and what happens next; give admins a fast way to remove a reported playlist, avatar, or song and keep a record of the takedown. Depends on: the Owner decision task (contact address).
- [x] YouTube API Services compliance review against the current Developer Policies and Terms of Service: the privacy policy links to the Google Privacy Policy and names YouTube API Services; the terms bind users to the YouTube Terms of Service; no embedded player (already true); stored YouTube API data respects the refresh and retention limits (durations use a 29-day cycle; check titles, channel names and thumbnails stored by the pipeline); display and branding rules are followed; the daily quota is enough for launch traffic.
  - Done when: a checklist of each policy item with the code that satisfies it is added to `docs/ARCHITECTURE.md`, and gaps are fixed.
- [x] Owner: decide whether capturing YouTube playback audio through screen share and relaying it to the other players is acceptable under the YouTube Terms of Service and music licensing for a public product, and record the decision in `DECISIONS.md`. If it is not, the remote DJ flow needs a different design before launch.
- [x] Credits and licences: add a `/credits` page, linked from the footer, that attributes every data source and states its licence and required notice: MusicBrainz (core data CC0, supplementary data CC BY-NC-SA), Discogs (API terms and attribution), Wikidata (CC0), Wikipedia (CC BY-SA, with a link to the article used), YouTube, and the open-source fonts and libraries shipped to the browser. Verify each against its current terms and fix `DECISIONS.md` if a licence changed. Depends on: the footer task in Release 2.

## Deferred from the Nov 2026 audit

Findings from the November 2026 audit that are not fixed yet. Each needs a task breakdown before work starts.

- [x] Origin check on `/auth/refresh`
- [x] Group join code strength and a per-IP limit on joining
- [x] Fast-tier AI errors read as "no answer" instead of an error
- [x] The password check on `PATCH /api/users/me` has no dedicated rate limit
- [x] Replace the smoke test AI-reachability check (public health no longer calls AI)
- [x] Regenerate the API client after PR #404
- [x] Owner: update the privacy-policy retention text to match the retention sweepers
- [x] Owner: set a billing and budget alert on the pay-as-you-go Azure subscription (the $20 budget alert is in place per Story 7)
- [x] Input validation and injection task: tracked in Release 3

## Last: admin screens and legal pages

The user-facing screens come first. Admin screens and the legal pages are deprioritized and run after Release 5, together (`DECISIONS.md`, 2026-12-18). The admin screens need no fancy redesign.

### Admin screens

- [x] Draw the mockups for redesign batch 6: the admin pages
  - Where: `docs/design/source`, registered in the canvas, with `docs/FRONTEND_IMPLEMENTATION_GUIDE.md`.
  - Tests: each mockup renders at its width with no overflow.
  - Depends on: the batch 1 approval.
- [x] Owner: approve the redesign batch 6 mockups. Approved 2026-12-18 in dark theme
  - Depends on: the batch 6 mockup task.
- [x] Rebuild the admin pages with card rows on phones, `overflow-x-auto` on wide tables, `@max-3xl:contain-none` and `min-w-0` on reports, responsive stage grids on backfill queue, and `tabular-nums` on counts
  - Where: `frontend/app/(app)/admin`.
  - Depends on: the batch 6 approval, the batch 1 build and the shared components. The desktop admin rail has one Admin link and the five sections are tabs at the top of each admin page.
  - Tests: component tests and the screenshot check at 390, 768 and 1440 in both themes.

### Legal pages

- [x] Rewrite `docs/legal/privacy-policy.md` to match what the app does today, as plain statements of fact.
  - Where: `docs/legal/privacy-policy.md`; facts come from the entities in `backend/src/main/java/org/dariusturcu/backend/model`, `analytics`, `history`, `research`, and the auth and email config.
  - Must cover: account data (username, email, password hash, Google identifier, two-factor secret and backup codes), per-group display names and avatars, playlists and songs, group chat messages, voice (peer to peer, not recorded or stored by the server, relayed by Cloudflare TURN only when a direct link fails), remote-mode song audio (captured from the DJ's device and relayed peer to peer to session players, never recorded or stored by the server), game history and statistics, internal analytics events, IP addresses used for rate limiting and server logs, and error reports.
  - Must list the processors and what each receives: Vercel (frontend hosting), Microsoft Azure Container Apps (backend hosting), Neon (databases), Cloudflare (TURN relay), Resend (transactional email), Sentry and Grafana Cloud (error reports, traces, metrics, logs), Google (sign-in and the YouTube API), DeepInfra and OpenAI (song metadata only, never account data), and YouTube (playback on its own site; link to the Google Privacy Policy as the YouTube API Services terms require).
  - Done when: it states retention for every data category (see the retention task below), international transfers, the rights to access, correct, export and delete with the real routes, the age rule, and the cookie facts; the Supabase statement is gone.
  - Depends on: the Owner decision task above.
  - Also state the local storage key `hittiguess-muted-chat-players` (the player ids whose chat messages this browser hides) and that an admin can mute an account's chat.
- [x] Rewrite `docs/legal/terms-of-service.md`: acceptable use including chat conduct, the licence users grant for names, playlists and avatars they publish, the copyright and takedown route (see the copyright task), suspension and termination, age, governing law, the YouTube Terms of Service reference, and a clear statement that song data comes from third parties and years can be wrong. The public terms cover the public features only and leave the private allowlisted remote mode out. Depends on: the Owner decision task above.
  - The rewrite covers every item except the licence grant, which waits for the legal choices below.
  - Depends on: the owner legal choices task.
- [x] Owner: decide the legal choices that the policy, terms and copyright page leave open. Decided 2026-12-23 and recorded in `docs/DECISIONS.md`
  - The licence users grant for names, playlists, pictures and songs they publish.
  - The GDPR legal basis for each use of data, the right to object or restrict, and the right to complain to the Romanian data protection authority.
  - The safeguard for transfers outside the European Economic Area.
  - A counter-notice process, whether the uploader is told about a takedown, a repeat infringer rule, and how long notices stay in the mailbox.
  - A retention period for administrator action records, song reports and catalog songs.
  - Whether the "No warranty" and "Limitation of liability" texts stand under consumer law, which courts hear disputes, and how users learn of changed terms.
  - Whether a guest's name may stay in other players' game history.
- [x] Owner: approve the final privacy policy and terms (no lawyer review is planned for now). Approved 2026-12-23
- [x] Publish the policies as pages: `/privacy`, `/terms`, and a `/legal` index, rendered from the markdown in `docs/legal` (read at build time, so the repo files stay the single source), reachable without login.
  - Where: `frontend/app/(marketing)`, `PUBLIC_ROUTES` in `frontend/proxy.ts`, the landing footer in `frontend/app/(marketing)/(landing)/page.tsx` (its Legal links are plain text today), the user menu.
  - Done when: both pages render in both themes, show the last-updated date, are linked from the landing footer, the register page, and the user menu, and have tests for rendering and for being public.
  - Depends on: the two rewrite tasks above (publish placeholders only if the Owner approves).
- [x] Ask for consent at sign-up: a required checkbox "I am at least N years old and accept the Terms and Privacy Policy" on `/register`, and the same acceptance for a first Google sign-in; store the accepted terms version and time on the user (new Flyway migration, `User` entity, `AuthController` registration request and the OAuth success handler), and re-prompt when the version changes.
  - Done when: registration without the box is rejected by the API, not only by the form; existing users are asked on next login; backend and frontend tests cover both.
  - Depends on: the Owner decision task (age) and the page publishing task (links).

## Retention cleanup

The privacy policy removes song reports and administrator action records after 2 years. No job did this.

- [x] Add daily cleanups in core for song reports and administrator action records older than 2 years. Keep song confirmations and blocked videos. Tests: unit tests for both services and Postgres integration tests just under and just over the period.

## Betting window of 30 seconds

- [x] Core and frontend: the betting window lasts 30 seconds, in the timers, the how to play text and the docs.
- [x] Unit test for the window length on both sides.

## Lobby bugs from the playtest

- [x] Frontend: the lobby does not scroll on a phone or a desktop screen, with a full group and with a short browser window.
- [x] Frontend: the join code is smaller on a phone.
- [x] Core and frontend: a guest's picture shows wherever that guest's avatar shows, with tests.
- [x] Frontend: focusing a text field on a phone does not zoom the page. User zoom stays on. A test covers the rule.

## Fixed DJ outside the results

- [x] Leave a fixed DJ out of results, rankings, winner, history and the in-game player lists
  - Where: `CompetitorRules`, `SessionLifecycleService`, `GameHistoryService`, the session and TV pages, migration V83.
  - Tests: unit test for the rule, core integration test with a role handover, Vitest for the players panel.

## Rejoin after leaving by accident

- [x] Ask a player who left by accident to rejoin, in the lobby and in a game, and never give a returning browser a second seat
  - Where: `frontend/app/(join)`, the app shell, `GuestService.join`, the guest restore.
  - Tests: Vitest for the prompt and the kept restore token; core unit tests for a guest who joins again with a held seat.

## Remove a player during a game

- [x] Let the host remove a player during a running game, so that a stuck or missing player never blocks the others
  - Where: `GroupService.removeMember`, `MemberRemovalListener`, the session access checks and the players panel on the session page.
  - Tests: core unit and integration tests for removal during a game and refused access after it; Vitest for the remove control.

## Phone game screen: own timeline strip

The owner approved the mockup for the phone in-game screen. The large timeline does not change, and screens from 768px do not change.

- [x] Show a "Your timeline" strip under the large timeline when it belongs to another player, with a count against the cards to win. It does not scroll and keeps one height for up to 20 cards
  - Where: `frontend/components/gameplay/own-timeline-strip.tsx`, the session page.
  - Tests: unit tests for one and two rows and the count; page tests for the active player, the DJ and a viewer outside the game.
- [x] Label the large timeline with its owner, show the turn as plain text with the clock under it, and keep the guess fields clear of the footer
  - Where: the session page.
  - Tests: page tests for the label; screenshots at 375x667, 390x844 and 430x932.
- [x] Draw the dragged card smaller and above the timeline row, with the drop position still set by the finger
  - Where: `frontend/lib/gameplay-drag.ts`, the session page.
  - Tests: unit tests for the card position; the existing drag tests; vitest, lint and build.

## Translation crash

- [x] Turn off browser translation on every page, with a test for the layout metadata.

## Room mode for 16 players

Room mode holds 16 members, the DJ included. The TV is not a member. Remote mode keeps 8 because of its peer voice mesh. No visual redesign.

- [x] Core: a room group holds 16 members and a remote group holds 8. A group with more than 8 members cannot switch to remote. A game starts with a card target within the limit for its player count. The WebSocket send buffer holds three of the largest snapshots.
  - Where: `Group`, `GroupService`, `SessionStartService`, `application.properties`.
  - Tests: unit tests for the capacity per mode, the mode switch and the card target; integration tests for the 16th and 17th member over HTTP and for the snapshot size.
- [x] Core: a guest can pick a name that an account or another guest already has
  - Where: `GuestService`.
  - Tests: integration test with two guests of the same name.
- [x] Core: a guest join updates every open lobby at once
  - Where: `GuestService`.
  - Tests: unit test for the broadcast event.
- [x] Frontend: the lobby, invite page, settings, game, TV and results work with 16 members.
  - Where: `lobby-model`, lobby, invite, session, TV and results pages.
  - Tests: Vitest for the capacity per mode, the disabled remote option and the invite slots; screenshots with a full room at phone and desktop sizes.

## Link preview image

- [x] Frontend: the share image shows the logo, song cards and a timeline in the app's colours. Invite links use the same image.
- [x] Test that the image renders at 1200x630 with the bundled fonts.

## Superseded decision, 2026-12-29

## 2026-12-17 | Profile pictures are normal photos or ready-made pictures

Decision: a profile picture is one of 12 original ready-made pictures or an uploaded photo that the player crops, zooms and rotates. Photos are shown as normal photos, not pixel art, and stay in the database. This replaces the user avatar part of the 2026-09 pixel art image rule. Playlist covers keep that rule.

Why: the owner does not want pixelized profile pictures.

## Superseded decision, 2026-12-29 (always-on replica)

## 2026-10-17 | Core and AI run one always-on replica on Azure

Decision: both Container Apps run with minimum and maximum replicas of 1 instead of scaling to zero. This supersedes the scale-to-zero choice in the 2026-10 hosting entry for the rest of the Azure trial; the move to a fixed-price server afterward is unchanged.

Why: the measured cold start of about 35 seconds is too slow for the first player of a session, and the trial credit covers the always-on cost. Core could not scale beyond one replica anyway because game and STOMP state are process-local.

## Playtest list, December 2026 (first priority) (finished items)

### Must work at the party

- [x] Keep guests in the lobby after a game, so Play again works for them
  - Cause: `GroupSessionStateService.recordGameSessionEnded` deleted every guest when a game ended, and the guest's results page offered `Join another game`.
  - Done: the guest, its member slot and its token stay until the guest leaves, the host removes the guest or the lobby closes. Guests see Play again and return to the same lobby. See `DECISIONS.md`, 2026-12-29.
  - Tests: `GuestStaysAfterGameIntegrationTest` (three games in a row, early end, reload, leaving, removal, host leaving, lobby expiry and history), `GuestServiceTest`, `GroupSessionStateServiceTest`, and Vitest for the results button and the kept token.
- [x] Owner: approve new guest wording in `docs/legal` for guests who stay in the lobby after a game. Approved 2026-12-29: `privacy-policy.md` and `terms-of-service.md` say that a guest can play the games of one lobby, and that the record is deleted when the guest leaves, is removed or the lobby closes, which happens 30 minutes after the last game when no new game starts
- [x] Let a guest say no to the Rejoin dialog
  - Cause: `frontend/app/(join)/join/page.tsx` passes `onDismiss` for accounts only, so a guest sees Rejoin and no `Not now`. The dialog already waits for the server to confirm the seat (`useHeldSeat`).
  - Do: pass `dismissSeat` for guests too, so they can enter another code.
  - Tests: Vitest for both dialog answers as a guest; a real local game to the end with one guest, then Play again.
- [x] Rebuild the enter code screen from its approved mockup
  - Where: `frontend/app/(join)/join/page.tsx`, mockups `RebuildGuestJoin*`. The app has one plain input and no background; the mockup has four letter cards, the coloured shapes and the waveform.
  - Tests: Vitest for typing, pasting, deleting and a wrong code; screenshots beside the mockup.
- [x] Put Google sign-in first on login and register, and fit both without scrolling on a computer. `Mockup first`
  - Measured: at 1280x720 the register page is 947px high and Google sits at 847px, below the screen. Login is 724px high. On a 390x844 phone register is 927px high.
  - Done when: no scroll at 1280x720 and 1440x900, and at most a little on a phone. Two people hit `account_exists` with Google in the four days before 2026-12-29, so keep that message clear.
  - Tests: Vitest for the order; page height check at 375x667, 390x844, 1280x720 and 1440x900.
- [x] Make both ends of the timeline easy to hit
  - Cause: the row has about 16px of room outside its end cards, while the edge fade covers 48px on a phone and the 44px arrow buttons sit on top of the same place. The end slot is therefore hidden.
  - Do: add real room before the first and after the last card while a card is held, and keep the fade and arrows off that room at the ends. The size and look of the timeline stay the same.
  - Tests: Vitest for the layout; a touch drag to the first and last slot with 10 and 20 cards at 375 and 390 wide.
- [x] Bring the desktop game screen to the phone's information and style. `Mockup first`
  - Do: the player's own timeline strip, the owner label and the same turn text. The first attempt was rolled back in pull request 579 because it looked worse. The phone screen stays as it is.
  - Tests: Vitest; overlap measurement for three players at 1280x720 and 1440x900 from turn start to reveal.
- [x] Stack guess results and align toasts to the right edge
  - Cause: `--app-rail-width` reserves 76px on every signed-in page, also where no right rail exists and on phones. Guess results are separate boxes outside Sonner, and a second one replaces the first.
  - Do: reserve the space only when the right rail is on screen. Send guess results through the toast stack, with no overlap with the game.
  - Tests: Vitest for the offset with and without the rail; screenshots with three guesses at once on phone and desktop.
- [x] Ask what to do with unconfirmed songs when a chosen playlist has them
  - Cause: `SessionStartService.defaultSongPool` puts every song that has a year in the game, also songs whose year nobody confirmed. Songs with no year are already left out.
  - Do: ask whether to play only verified songs or all of them, with both counts. A song with no year never enters a game. Say so when too few songs remain.
  - Tests: unit and integration tests for both answers and year 0; Vitest for the question.

- [x] Keep the round screen inside the window, and check every animation and countdown
  - Cause: a player saw the `Round 1` text run off the screen on a computer. Some animations look broken or have the wrong timing.
  - Do: measure the round screen at every layout and size, compare every countdown on screen with the server deadline, and check that each animation starts once, ends and has a reduced motion form.
  - Tests: Vitest for each corrected timer and animation; screenshots of the round screen from 1024x600 to 1920x1080 and on phones.

- [x] Tell a player when another player already took the betting spot
  - Cause: `GameSessionRoundEngine.placeBet` learns about the first bet only from the failed insert, so the player gets no clear reason.
  - Do: check the spot under the session lock before the insert and refuse the bet with a reason.
  - Tests: unit test for the refusal; integration test for two players on one spot, with the other token kept.
- [x] Send a bet again when the connection dropped while it was on its way
  - Cause: the page marks the bet as sent and never clears the mark after a reconnect, so the player cannot bet again in that round.
  - Do: after a reconnect, wait for fresh game data. When the bet is not in it, send it once more.
  - Tests: Vitest for a lost bet and for a bet that did arrive.
- [x] Close betting when the last undecided player leaves
  - Cause: `SessionPresenceService.leavePlayer` does not check whether everyone else has decided.
  - Tests: unit tests for betting, other round states and a paused game; integration test for a player who leaves.
- [x] Let host actions wait for each other
  - Cause: `GroupService.promoteMember` and `removeMember` read the group without the lock that settings, leaving and starting use. Two actions at the same moment could make the TV the host.
  - Do: lock the group in both.
  - Tests: unit tests; an integration test with a promotion and a TV choice at the same moment.

### Design fixes

- [x] One bottom menu on phones, on every page. `Mockup first`
  - Cause: `app-sidebar.tsx` shows the bottom bar on normal pages, but on the lobby, game and results pages a phone gets the computer side rail behind a menu button. There Admin is cut off, How to play touches it, Lobby shows twice and Account sits in the middle of the rail.
  - Do: the same bottom bar everywhere. In the lobby it stays visible. In a game the menu button opens it at the bottom, so the game keeps the full screen.
  - Tests: Vitest for each route; screenshots at 375x667 and 390x844 in the lobby, game and results.
- [x] Redesign the profile pop-up and the settings page. Mockup approved on 2026-12-29
  - Do: a prettier pop-up on computer and phone, and a settings page with calmer proportions. The mockup shows both, on both sizes. Every current action stays: change picture, name, email, two-step sign-in, download data, theme, how to play, admin, legal, log out and delete account.
  - Tests: Vitest for each action and for a picture that fails to load; screenshots at 375x667, 390x844, 1280x720 and 1440x900, and at 200% zoom.
- [x] Show shared places correctly on the results, on phone, computer and TV. Mockup approved on 2026-12-29
  - Cause: the server ranks correctly, so two players in first place are followed by third place. The podium draws only the first three players, so with four or more winners some are missing. A shared second or third place can also lose a player.
  - Do: one podium step for each place, with every player of that place on it. The title names one or two winners, then counts them, and reads `Everybody wins` when all share first place. Most artists and most songs each show all their leaders in a large panel. A board where nobody guessed says so. On a phone a large second or third group shows three pictures and a count.
  - Tests: Vitest for one, two, five and sixteen winners, shared second place, shared guess leaders and no guesses; a unit test that the place after a tie is skipped for cards, artists and songs; screenshots at 375x667, 390x844, 1280x720, 1440x900 and 1920x1080, and at 200% zoom.
- [x] Choose songs in the lobby: difficulty and playlists in two separate pop-ups. Mockup approved on 2026-12-29
  - Cause: the difficulty choice is a small box with no explanation, and the playlist choice is a second window that covers the whole lobby.
  - Do: the first pop-up has the three difficulties, each with a short explanation, and one Playlists button. That button opens a second pop-up with a search field, the chosen playlists first, all other playlists below, the number chosen and a Clear button. The list scrolls and the main button stays in view. A difficulty and playlists exclude each other. More than one playlist can be chosen. The main button names the choice. With too few songs it says how many are missing, with the number from the server.
  - Tests: Vitest for each choice, going back, search with and without results, 50 or more playlists, too few songs, no playlists, loading and errors; screenshots at 375x667, 390x844, 1280x720 and 1440x900, and at 200% zoom.
- [x] Simpler lobby settings. Mockup approved on 2026-12-29
  - Do: the DJ setting has two choices, Rotating and Fixed. An information icon to its left explains both on hover, keyboard focus and tap. Fixed shows a Choose player button to its right. After a choice, the button shows that player's picture and name. Save stays disabled until a player is chosen. Cards to win is a number field with a minus button on its left and a plus button on its right. The range shown follows the group size: 5 to 20 for up to 3 players, 5 to 15 for more. The TV switch from the TV mode task is in the same box.
  - Tests: Vitest for both DJ choices, no chosen player, a chosen player who leaves, typed numbers outside the range, both limits and the information text by keyboard and tap; screenshots at 375x667, 390x844, 1280x720 and 1440x900, and at 200% zoom.
- [x] Show the profile picture in the side menu and in the phone bar
  - Cause: the side menu button always shows the first letter and the phone bar always shows a generic icon. The pop-up and settings try only the uploaded picture and never the Google picture.
  - Do: one shared picture component everywhere: the uploaded picture, then the Google picture, then the first letter.
  - Tests: Vitest for each source, for a picture that fails to load and for a new upload that shows at once in every place.
- [x] Reconnect at once when a player comes back to the app
  - Cause: the socket waits a fixed 3 seconds before each new try, and a return to the page only reloads data. On a phone the socket dies while YouTube is open, so the wait starts after the return.
  - Do: on return to the page, or when the network is back, connect at once if the socket is down and check it if it still looks open. Try again quickly at first and more slowly later. Show `Reconnecting` only after a short delay.
  - Tests: Vitest with fake timers for a closed socket, a socket that looks open but is dead, a healthy socket and two events at once; a measured return in a local game with a fixed DJ.
- [x] One waveform for every place
  - Cause: the bars are fixed near 60px while the card goes from 100px to 280px, so they fill half of the small card and a quarter of the large one, and they look different while dragged. In room mode there is no audio stream, so the bars never move. The sidebar logo is drawn with `animated={false}` and five equal bars.
  - Do: scale the bars with the card, use one drawing for idle, held and placed cards and for the logo, and give room mode a gentle idle motion. Respect reduced motion.
  - Tests: Vitest for the size ratio and reduced motion; screenshots of the three card states at 100%, 150% and 200% zoom.
- [x] Centre every empty state in the screen
  - Measured: the empty playlists page has its middle at 240px of a 900px screen. `.lib-page` uses `flex: 1` in a parent that is not a flex container, so the page never fills the height. The empty playlist and history panels need their own change.
  - Tests: position check at 390x844 and 1440x900 for each empty state.
- [x] Show uploaded profile pictures at normal resolution, with no pixel effect
  - Cause: `frontend/lib/pixelate.ts` shrinks each upload to 32x32, `PixelArtImageService` allows 64x64 at most, and `.set-picture-image` draws it with `image-rendering: pixelated`.
  - Do: crop to a square and keep a normal size that is sharp on a phone screen, and remove the pixel effect in every place. Pictures that are already saved were shrunk, so their owners upload them again. This does not wait for the artworks.
  - Tests: unit and integration tests for the new size and type limits; Vitest for the upload; a real photo checked in settings and in the sidebar.
- [x] Rebuild profile pictures. Replaces the older profile picture task in Story 58
  - Cause: uploads shrink to 32x32 pixels on purpose. The lobby shows only the Google picture, the sidebar and settings show only the upload, and the game screen shows neither, only a letter or an emoji.
  - Do: one picture per account used everywhere. Choices are the Google picture, an uploaded photo at normal quality, or one of 20 ready-made artworks. An account can switch between them at any time. Every new account gets one of the 20, and deleting a picture returns to it. An account that exists already keeps the picture it shows. A letter appears only when Google itself supplies one. Guests choose from the same 20.
  - Steps: the server stores the ready-made picture and the chosen source of an account; the website shows the artworks in every place, on the join page and in a picture dialog of the profile; the older sample drawings leave the repository.
  - The owner chose the close-up style on 2026-12-29 and asked for 20 characters with one drawing style and different moods. The characters have no names of their own.
  - Tests: unit tests for upload limits; integration tests for switching, deleting and the default; Vitest for each place that shows a picture and for a picture that fails to load.

- [x] Show who added a song to the playlist
  - Cause: `songs.added_by` holds one account per song for the whole catalog. A seeded song has none, and the page called an empty value a deleted account. A song that another account brought in first showed that account.
  - Do: `song_playlists.added_by` stores the account for each playlist. Existing rows get the account from the import job, then the member who brought the song into the catalog, then the owner when nobody else could add songs. The page hides the line when nobody is known.
  - Tests: integration tests for a seeded song, two playlists with one song, later additions and a deleted account; a migration test for each rule; Vitest for a known and an unknown account.

- [x] Fix the open findings of the first review before the party (B6 to B10, B12 to B14 and N1)
  - Do: the DJ link returns only the fields that the DJ screen uses. A guest who left during a game cannot restore the session. Choosing a difficulty clears the playlists. A refused voice join shows a message and stops the microphone. Leaving the TV screen opens Play. The speaker test closes its audio when the browser blocks sound. Both copy buttons say when a copy failed. A result with year 0 never replaces a known year. Results are read from the database and song previews expire, so neither grows in memory.
  - Not changed: N2 cannot happen, because the server sets the placement deadline of every round. N3 needs the same new name in two lobbies at the same instant, and a second try works. N4 needs a subscription that arrives after its own disconnect.
  - Tests: unit and integration tests for each server change, Vitest for each website change, and a local game with a TV screen, a guest who leaves and a DJ.

- [x] Let a full room of guests join from one network at the same time
  - Cause: requests without a login share 60 a minute for each network. A guest who opened the site and typed the code used about 5, and most were login checks. In a local test 4 of 15 guests were refused.
  - Do: the home page and the join page skip the login check when the visitor has no session cookie. Guest code checks, joins and restores have their own limit of 160 a minute for each network. The limit on wrong codes stays the same.
  - Tests: an integration test for a full room behind one address, Vitest for the join page with and without a session, and 15 guests who type the code at once in a local run.

- [x] Fix the party problems from the second review
  - A guest keeps the seat when a reconnect fails because of the network or a busy server. Only the answer that the seat is gone removes the saved token.
  - The game screen keeps the phone awake.
  - The lobby waits for the current game before it opens one, so a second game never leads to the first.
  - A browser that blocks storage can join and play. The values last until the page closes.
  - Text fields on touch screens already use 16px, so an iPhone does not zoom in. A local run with a touch phone confirms it.
  - Tests: Vitest for the reconnect, the storage helper, the lobby and the game screen, and a local run with bad Wi-Fi, blocked storage and two games in a row.

- [x] Fix the smaller findings of the second review
  - Pictures: no other choice is possible while a photo uploads. An admin takedown of pictures reaches running lobbies and games at once. The invite pages no longer fill the picture field with the Google address.
  - Player count: a guest on the device of a test account is left out.
  - Joining: two guests can take the same name in two lobbies at the same moment.
  - Presence: a subscription that is handled after its socket closed no longer keeps the player shown as connected.
  - Game: the round screen ends after its own countdown when no deadline arrives, and the turn sound also plays in older Safari versions.
  - Tests: integration tests for the takedown, the player count and the two joins, unit tests for presence, and Vitest for the picture pop-up, the invite page, the round screen and the turn sound.

- [x] Fix the three bugs of the playtest on 2026-12-29
  - Typing on an iPhone: the keyboard makes the window shorter, and the game screen changed its layout and replaced the text field. The layout now stays the same while a player types on a touch screen.
  - Own picture: a change on the account page also loads the lobby again, so the player never returns to the old picture.
  - Old game: the return banner shows only while the lobby is in a game, also on a phone that missed the end of the game.
  - Autocorrect: an iPhone changed the names of songs while a player typed. The artist and title fields now turn it off.
  - Second lobby: a guest who still held a seat in an old lobby joined a new one and saw "Lobby unavailable" until a reload, because the page kept the previous guest in its cache. A join now clears that cache.
  - Guest picture: the account menu offered a guest a picture change that the server refuses. The button now shows only for accounts.
  - Guest name: a guest whose name was taken saw a long code after the name in the account menu. The menu now shows only the name.
  - Lost cookies: a guest whose phone closed the browser and lost its cookies was sent to the login page. Lobby and game pages now open without a login cookie, and the page restores the seat from browser storage. A visitor without a seat still goes to the login page.
  - Tests: Vitest for the window size, the banner, the picture refresh, the two fields, the guest menu, the second lobby and the proxy routes. Checked in Safari in the iPhone simulator and in Chrome in the Android emulator.
- [x] Keep players logged in when the server restarts
  - Cause: a login renewal replaced the refresh token at once. When the answer got lost, for example during a deploy, the browser kept a token that stopped working 10 seconds later.
  - Do: the old token ends only after the browser uses the new one. Logout ends every token of the device.
  - Tests: `RefreshTokenPerDeviceIntegrationTest` (lost answer, used new token, logout, repeated lost answers), `AuthServiceTest`, and a local browser run with a lost answer.
- [x] Show a new username in the lobby at once
  - Cause: the lobby, the game and the playlists keep a copy of the name, and a username change saved only the account. A Google login also put the Google name back over a chosen username.
  - Tests: `ProfilePictureIntegrationTest` (lobby and game, a name typed for one lobby, an unchanged name), `CustomOAuth2UserServiceTest`, Vitest for the account page, and a local run with two players.
- [x] Overlaps and jumps in the game, found in one game on seven browsers
  - Turn bar and guess messages covered the held card, the clock, the song button and the timeline on phones. The turn title already names the player, so the bar is gone. Messages use the row between the two top buttons, one at a time. Two guesses of one player join into one message.
  - Cards, chat button, rows of a small phone and lobby seats jumped to a new place. They glide now. A card that also tilts ends its glide at its own place.
  - The held card covered the clock on a short phone. The row above the timeline gives it room.
  - The picture of a bettor was cut by the next card. It lies on top now.
  - On a 360 px screen the result message hid the timeline label and the first bet token was cut at the edge. A long name now shortens and the token stands nearer to its card.
  - Tests: Vitest for the glide and the messages, and a full game in Chrome, Firefox and the engine of Safari.
- [x] Pop-ups on phones close with a slide
  - Do: sliding the small bar or the top of a pop-up down closes it. A small slide goes back. Fields and scrolled content keep their own touch.
  - Tests: Vitest for a long, short, fast and sideways slide, a field and scrolled content; Safari in the iPhone simulator and Chrome in the Android emulator.
- [x] A name typed before the page is ready counts
  - Cause: letters typed before the page finished loading showed in the field, but Join game stayed off.
  - Tests: Vitest with a page from the server.
- [x] One card design in the whole app
  - Facts: the landing page, About, login, forgot password, the error and 404 pages, the four song pages and the link preview pictures each draw their own copy of the song card. The border, the shadow and the text sizes differ from the card in the game.
  - Do: the card of the game is the only design. Every place renders `SongCard`, `QuestionCard` or `MysteryCard`. The link preview pictures cannot run a component, so they read the same measures. Remove every copy from the stylesheets.
  - Enforce: a lint rule and a test fail when a file draws its own card. The rule is in `AGENTS.md` and covers mockups too.
  - Tests: Vitest for the shared measures and for the check itself; pictures of every changed page before and after, on a computer and a phone, in both themes.
- [x] Show the player, not the token, on a bet
  - Facts: a bet on the timeline is a large token with a small player picture.
  - Do: swap them. The player picture is large and a small token sits at its bottom center, on phones and computers. A phone also shows the number of tokens, because the pile stopped at four coins.
  - Tests: Vitest for the picture, the token and the name; a full game on all browsers.
- [x] One logo that always moves and always leads home
  - Do: `LogoLink` is the only logo. It leads to the landing page, or to the Play page after sign in. The sidebar logo stood still, the footer logo was no link and the error page had no bars.
  - Tests: Vitest for the link, the motion and that no page draws its own logo; a click on each logo as a guest and signed in.
- [x] Make the waveform follow the beat when the app hears the song
  - Cause: each band showed its average loudness on a fixed 80 dB scale with slow smoothing. On a test beat four of five bars moved 3 to 14 percent. The browser could also hold the audio reader until a tap, and nothing woke it.
  - Tests: Vitest for the swing, the speed, the screen rate and the wake on tap; a measured test beat.
- [x] Deploy the server only when no game is running
  - Do: the deploy workflow asks core once a minute and restarts it when no game is in progress. See `docs/DECISIONS.md`, 2026-12-29.
  - Tests: JUnit for the answer and the route rule; `scripts/test_wait_for_running_games.py` for the wait; `scripts/test_workflows.py` for the order.
- [x] Waiting screen while the server starts. Mockup version 5 approved on 2026-12-29
  - Cause: the server sleeps after a few minutes without visits. The next visitor sees only a spinner for about 35 seconds.
  - Do: after 2 seconds without an answer, show what happens, the usual time, the progress and a small Before or after game that needs no server. Say when a start is slower than usual. Open the page as soon as the server answers.
  - Tests: Vitest for a fast answer, a slow start, a very slow start and reduced motion; a browser run against a stopped local server.

### Features

- [x] Estimated number of unique players in admin
  - Do: a random device ID, stored hashed with finished games only; an admin can mark test accounts, which are left out. The owner approved the privacy text.
  - Tests: unit and integration tests for repeat devices, guests and test accounts; Vitest for the admin number.

### Song years, small fixes only

- [x] Show songs with no year as `No year`, never as 0
  - Cause: a failed quick lookup goes through `_run_verification_pipeline`, which does not pass the upload year to `run_reconciliation_stage`. The missing year is then stored as 0.
  - Do: use the YouTube upload year there too, always marked for review.
  - Tests: `pytest` for the fallback; backend test for a missing year; Vitest for the label.
- [x] Mark every unconfirmed year in the playlist
  - Cause: quick lookups are saved as `UNVERIFIED` and reviewed songs with medium or high confidence get no mark, so a wrong year looks certain.
  - Tests: mapper unit test for each status; Vitest for the mark.
- [x] Do not trust an upload year for an old song on a new upload
  - Cause: a re-release uploaded this year gets this year. This is one possible source of the 2026 years; the exact songs are not confirmed.
  - Do: use the original release year in the video's own description when it has one, and otherwise keep the upload year as a proposal only.
  - Tests: `pytest` with an old recording on a new upload and with a song that first appeared on YouTube.

### Found by the design, layout and accessibility reviews

- [x] Make Play on a playlist select that playlist
  - Cause: the lobby opens a picker with the playlist ticked but not saved, and Confirm is below the whole list. Close leaves `No playlist selected`. On a phone the menu button also covers Back.
  - Tests: Vitest for arriving with a playlist and for closing the picker.
- [x] Show missing or too few songs in the lobby before Start game
  - Tests: Vitest for no playlist, too few songs and enough songs.
- [x] Report a wrong game code at the code step, before the name and picture
  - Depends on: the enter code screen task.
  - Tests: integration test for the check and its rate limit; Vitest for the message.
- [x] Clear messages on login and register
  - Cause: register shows raw text such as `Too small: expected string to have >=3 characters`. Failed logins and the `Check your email` step are toasts that close after about four seconds (code for the email step). Opening the Terms and going back clears the form.
  - Cause: a badly formed email did nothing at all, because the browser stopped the submit before the form could show its message.
  - Do: plain messages inside the form, and a fixed notice for the email step with a resend link.
  - Tests: Vitest for each message and for the kept form values.
- [x] Warn before the last member leaves a playlist (code)
  - Cause: the server deletes a playlist when its only member leaves, while the dialog says that the player can come back.
  - Tests: Vitest for one member and for several members.
- [x] Hide playlist actions a visitor may not use (code)
  - Cause: a public playlist shows Edit, Leave, Add a song, Import and Remove to visitors. The server refuses them, and Leave and Remove then say nothing.
  - Tests: Vitest for a visitor, and for a failed Leave and Remove.

## Import fixes (finished items)

- [x] Replace the reconciliation model that OpenAI shut down. Songs whose sources disagree fail with a 404 at the reconcile stage
  - Where: `ai/app/config.py`.
  - Tests: `pytest`; one live structured call per sample case with the new model.
- [x] Keep the MusicBrainz pace when its server is busy, and keep the searches that succeeded when a song is retried, and pace at the full documented limit
  - Where: `ai/app/metadata/sources/musicbrainz.py`.
  - Tests: unit tests for a busy server, a refused caller, the attempt limit and the reused response; `pytest`.
- [x] Defer a song without counting an attempt when MusicBrainz stays busy
  - Where: `ai/app/metadata/sources/musicbrainz.py`.
  - Tests: unit test for the attempt limit and a stage endpoint test for the 429; `pytest`.
- [x] Keep the pace when MusicBrainz sheds search load
  - Where: `ai/app/metadata/sources/musicbrainz.py`.
  - Tests: the busy server test covers both refusals; `pytest`.
- [x] Log which limit refused a MusicBrainz request, so that the production pace can be explained
  - Where: `ai/app/metadata/sources/musicbrainz.py`.
  - Tests: `pytest`.

## Playable in-room game (priority 1) (finished items)

- [x] Show the DJ role in room mode. `frontend/lib/session-board-model.ts` sets `isDj` to false in room mode, so nobody sees the Open on YouTube link-out, although core still picks a DJ each round and the link-out route answers 200. Show the DJ screen with the link-out to the round's DJ on their phone, as in remote mode, with no screen share. The DJ screen has no place, guess, bet or Lock in controls
  - Where: `frontend/lib/session-board-model.ts`, `frontend/lib/round-link-out.ts`, `frontend/app/(app)/sessions/[sessionId]`, core `GameSessionController` link-out route. Mockups: `RebuildPartyDjPlay*` and `DjWait*` in `docs/design/source`.
  - Depends on: the play mode task (PR 498).
  - Tests: Vitest that the room mode DJ gets the DJ screen and the link, a non-DJ player does not get the link, and no player is embedded; Playwright at 390x844 with touch that the round's DJ phone shows Open on YouTube and the other three phones show the controller; run the room mode scripts `room.mjs` and `room2.mjs`.
- [x] Remove the DJ bet failure. `GameSessionRoundEngine.eligibleBettors` excludes the round's DJ, but the UI shows the DJ a token and Skip bet, and both calls fail. The DJ never bets and keeps the starting tokens unused
  - Where: `frontend/lib/session-board-model.ts`, the betting components in `frontend/app/(app)/sessions/[sessionId]`, core `GameSessionRoundEngine`.
  - Depends on: the DJ role task above.
  - Tests: Vitest that the DJ screen shows no token and no Skip bet in the betting phase; a core unit test that the DJ is not an eligible bettor and a bet from the DJ is refused; Playwright at 390x844 that the DJ phone never shows a bet control; `room.mjs` shows no refused bet.
- [x] Make Room the default play mode for new groups and clean the lobby for Room groups. Stop showing the needs-a-desktop warning on the invite page and the lobby when the group is in Room mode. Show the DJ mode setting (rotating or fixed) in Room mode
  - Where: core group creation default and `service/GroupService`, frontend invite page and lobby settings. If the remote allowlist task is built, a missing play mode resolves to Room first, and only an explicit remote choice goes through the allowlist.
  - Depends on: the play mode task (PR 498).
  - Tests: a core test that a new group has play mode Room; Vitest that a Room lobby and invite page show no desktop warning and show the DJ mode setting; Playwright at 390x844 that a phone host creates a group and starts it with no warning; `room.mjs`.
- [x] Fix the phone game layout in room mode. Hide the 76 px voice rail in room mode (room mode has no voice). Fix the ROUND n title that wraps over the turn tag, the get-ready phase that hides the tag, the artist and title fields that touch the left edge, the outer bet gap that sits behind the fade and the arrow (with 18 cards, about 12 swipes reach gap 0), the truncated reveal tag, and the hand card that overlaps the turn tag at small heights. On a phone, Lock in sits directly under the timeline and the artist and title fields sit at the bottom of the page, as in the approved `RebuildPartyPlayer*` mockups
  - Where: `frontend/app/(app)/sessions/[sessionId]`, the game header, timeline and hand card components.
  - Depends on: the DJ role task, so the controller and the DJ screen are laid out together.
  - Tests: Vitest for each phase; Playwright at 390x844 with touch and at a 504 px high viewport: no horizontal overflow, no overlap between title, turn tag and hand card, every gap including gap 0 and the last gap reachable by a drag or an arrow without an off-screen swipe, tap targets of at least 44 px; run `room.mjs`, `room2.mjs` (19 cards) and `mini3.mjs` and compare the screenshots with the mockups.
- [x] On a phone, open the song in the YouTube app or YouTube Music. Keep the https `youtube.com/watch?v=ID` link, which the OS normally opens in the installed YouTube app, and add a second button, Open in YouTube Music, for `https://music.youtube.com/watch?v=ID`. The OS decides which app opens; do not use Android intent URLs or the `youtube://` scheme. Official links only, no embedded player, no downloaded audio
  - Where: `frontend/lib/round-link-out.ts`, the DJ screen, `frontend/lib/youtube-link-out.test.ts`.
  - Depends on: the DJ role task.
  - Tests: Vitest that both links carry the same video id, use https and the two official hosts, and that no iframe or audio element exists; Playwright at 390x844 that both buttons show only for the round's DJ.
- [x] Fix the minor room mode defects: the reveal tag shows the next turn's DJ name in room mode, the invite page Join group button looks disabled but works, and test player names truncate to the same prefix
  - Where: the reveal components, the invite page, `frontend/app/(app)/sessions/[sessionId]`.
  - Depends on: the layout task above.
  - Tests: Vitest for the reveal tag text and the Join group button states; a Playwright check at 390x844 that four players with similar names are told apart.
- [x] Verify the whole room game after the tasks above. Antigravity runs `room.mjs`, `room2.mjs`, `mini3.mjs`, `mini4.mjs` and the full-game script against the last branch, reads the screenshots, compares them with the mockups and lists every difference. It records the result in the pull request
  - Where: `.handoff/verify/room-mode-scripts` (local), `frontend/e2e`.
  - Depends on: all tasks above.
  - Tests: the scripts themselves; every finding of the 2026-12-18 report is fixed or listed as open.
- [x] Owner: merge the open pull requests in this order: 487, 489, 490, 491, 492, 494, 495, 496, 498, then 493
- [x] Owner: confirm the password reset email arrives in production from the real sender domain (tracked under Story 7 and Release 2)
- [x] Owner: decide the QR mode. Decided 2026-12-18: rejected, do not build it

### DJ skips the song

The owner approved the `RebuildDjSkip*` mockups on 2026-12-19 and the build on 2026-12-22. The decisions are in `DECISIONS.md` (2026-12-18 and 2026-12-22).

Code facts that shape the tasks: game actions use the STOMP channel `GameActionController` with `/app/sessions/{sessionId}/{action}` destinations and one per-player action rate limit bucket. `GameSessionRoundEngine.createRound` consumes the next song from `GameSession.songQueue` through `popNextSongId`, so a skipped song is already consumed and does not return in that game. `Round` holds the song, status, deadlines, placement fields, `bettingSkippedPlayerIds`, `bets` and `guesses`. `SessionMapper` keeps artist, title, year and color null until `REVEALED`. `GameSessionQueryService.getCurrentRoundLinkOut` serves song data only to the round DJ and refuses after reveal. `Player.tokenCount` starts at 2, `PlayerRepository.deductToken` spends a token, and no token refund query exists yet. `GameDeadlineReader` reads the stored deadlines, so saving a fresh `placementEndsAt` restarts the placement timer and stale countdown or betting callbacks no-op when their stored stamp changes. The TV view is `frontend/app/(app)/sessions/[sessionId]/tv/page.tsx`. `SongReport` requires a message, has a unique `(reporter_id, song_id)` constraint and a nullable reporter after `V56`, and the admin review queue groups open reports by song.

- [x] Add the skip game rule and STOMP action in core. Add `MAX_SKIPS_PER_GAME = 3` on the game session with a Flyway migration that adds `skips_used` to `game_sessions`, and expose `skipsRemaining` in `GameSessionDTO`. Add the `SongSkipReason` enum (`BROKEN_LINK`, `NOT_SUITABLE`, `SONG_WAS_LEAKED`) and the `skip-song` destination in `SessionDestinations` and `GameActionController`, handled by `GameSessionService.skipSong` and `GameSessionRoundEngine.skipSong`
  - Rule: only the round DJ can skip, only while the session is `IN_PROGRESS` and not paused, only before the round is `REVEALED` or `SCORED` (allowed in `AWAITING_PLACEMENT`, `COUNTDOWN` and `BETTING`), and only while skips remain. A refused skip sends a clear message on the existing action-error queue and changes no state.
  - Rule: a valid skip increments `skips_used`, returns one token to every player who bet, reverses the token and the artist and title tallies earned from guesses on the skipped song, deletes the round row (bets, guesses and betting skips go with it), and creates a new round row with the next unused song, the same turn number, game round number, active player and DJ, and a fresh placement timer. The new round id makes link-outs, placement previews, guess state and stale timer callbacks of the old round obsolete, so no version field is needed. When no unused song remains, the game ends through `SessionLifecycleService.completeSession`.
  - Broadcast: add `SessionEventType.SONG_SKIPPED` on the session round topic with the new `RoundDTO` and the full `GameSessionDTO`. It carries no song data.
  - Where: core `controller/GameActionController`, `websocket/SessionDestinations`, `websocket/SessionEventType`, `service/GameSessionService`, `service/GameSessionRoundEngine`, `service/SessionGuessService`, `model/session/GameSession`, `model/session/GameSessionDTO`, `model/mapper/SessionMapper`, a new migration, and the generated frontend API client.
  - Tests: unit tests for the cap, the non-DJ refusal, the after-reveal refusal, the paused refusal, the allowed statuses, the used-song exclusion, bet deletion with token return, guess cleanup with token and tally reversal, the replacement round, the end-of-pool path and the broadcast; integration tests in `GameSessionSkipIntegrationTest` against Postgres; STOMP refusal test in `GameActionErrorWebSocketIntegrationTest`.
- [x] Report each skipped song to the admin queue with the DJ's reason. Add a Flyway migration that adds nullable `reason VARCHAR(32)` to `song_reports` and replaces the `uq_song_report_reporter_song` constraint with a unique index limited to rows with no reason, so one DJ can report the same song in a later game and a user still files one metadata report per song. Add `SongReportService.reportSkippedSong`, called inside the skip transaction so a skip and its report commit or roll back together. The report carries the reason, the DJ user as reporter, an open status and a fixed message that states the reason. A guest DJ's report stays after the guest user is deleted (`reporter_id` becomes null through `V56`), so make `SongReport.reporter` optional and expose `reason` and a nullable `reporterId` on `ReportSummaryDTO`
  - Where: core `model/song/SongReport`, `model/song/ReportSummaryDTO`, `repository/SongReportRepository`, `service/SongReportService`, admin song reports screen `frontend/app/(app)/admin/reports`, generated API client.
  - Tests: `SongReportServiceTest` and the skip integration test cover a report with its reason, the report appearing in the admin queue, a report without a reporter, and rollback; Vitest for the admin queue reason display.
- [x] Write the skip rule into `docs/GAME_DESIGN.md` (Roles and Each turn), the endpoint, STOMP action, event, DTO fields and `song_reports.reason` into `docs/SYSTEM_REFERENCE.md`, and the approved mockup list into `docs/FRONTEND_IMPLEMENTATION_GUIDE.md`.
- [x] Add the DJ Skip song button, the confirm sheet and dialog, and the Song skipped notice from `RebuildDjSkipPlay*`, `RebuildDjSkipConfirm*`, `RebuildDjSkipNotice*` and `RebuildDjSkipNone*`. Place the Skip song button in its own row under the Now placing panel, away from Open on YouTube, with `N skips left` beside it. At the cap the button is disabled and the helper reads `No skips left`. The DJ keeps the button during the countdown and betting, and in remote mode. The confirm sheet is a bottom sheet on a phone and a centered dialog on desktop with heading `Skip this song?`, the explanation that the same player gets a new song and the old song will not return, a `Why skip?` radio group with Broken link, Not suitable and Song was leaked, the note that the song is reported to the admins, Keep playing and Skip song. Other players and the TV see the toast `Song skipped. New song coming up.` with no title and no year, and their timeline stays unchanged
  - Where: `frontend/components/gameplay`, `frontend/app/(app)/sessions/[sessionId]/page.tsx` and `tv/page.tsx`, `frontend/lib/session-board-model.ts`, `frontend/hooks/use-game-session-realtime.ts`.
  - Depends on: the skip rule task above.
  - Tests: Vitest for the button and helper states, the confirm dialog, the reason radio group, the pending and error states, the notice on other players and TV, and the link-out refetch; a real local room game at 390x844 and 1440x900 where only the DJ sees the button, the sheet opens and closes, a confirmed skip shows the notice on other phones with no song data, the new song loads and the tap targets are at least 44 px; run `room.mjs`.
- [x] Owner: approve the `RebuildDjSkip*` mockups and this breakdown. Approved 2026-12-19 (mockups) and 2026-12-22 (build): a skip stays allowed after the active player locks in during countdown or betting, guesses on a skipped song are cleared with their tokens and tallies reverted, and the cap stays at 3 skips per game
  - Depends on: nothing.

### QR mode (owner decision: rejected 2026-12-18)

Rejected because players still play on their phones, so scanning a code only moves them to the YouTube app, which the DJ link-out already does. The DJ still does not place cards or bet. The notes below stay for the record.

Idea: the TV shows a QR code each turn. Any player scans it with their phone camera, which opens the song on the real YouTube app. They put the phone face down and the song plays out loud, so the scanner does not need to look at the screen. Goal: with 3 players the DJ can still play.

- It fits the rules: real YouTube app, no embedded player, official links only. It is cheap, because the TV renders a QR code of the song link.
- A face-down phone stops playing when the screen auto-locks (iOS default 30 seconds, Android similar), unless the player has YouTube Premium background play or sets auto-lock to never.
- The scanner sees the title, channel and date for a moment, so the game relies on trust, as the rotating DJ already does.
- Ads play unmodified and may need a tap.
- Anyone's camera can scan the code and spoil it.
- Possible design: a DJ mode option "Honor system (QR)". The starter is a normal player who may bet and plays on trust, so 3 players all play. The current DJ mode, where the DJ never bets, stays for groups that want it strict.

- [x] Owner: decide whether to build the QR mode. Decided 2026-12-18: not at all
  - Depends on: the TV role task in Story 59.

## Audit fixes: bugs, security, uptime and cost (finished items)

- [x] Owner: review and merge PR 410 (S-H4)
- [x] Fix audit security finding S-H1, details in the local report
  - Where: `backend/`; `.handoff/audit/security.md` (local).
  - Tests: a regression test that fails before the fix and passes after it.
- [x] Let the database idle when no game or job is active (A-B1). Scheduled jobs wait for in-process signals with a long idle poll, as `PipelineStageDispatcher` does, and the readiness check does not query the database on each probe
  - Where: core `scheduling/SongEmbeddingScheduler`, `GroupExpirySweeper`, `ResearchProcessingScheduler`, `controller/PublicHealthController`, `scripts/azure/apply-health-probes.ps1`.
  - Tests: no job queries while idle; a signal wakes the job; the readiness check still reports an unreachable database.
- [x] Align the pipeline stage poll with the idle boundary (A-B1 follow-up). `PipelineStageDispatcher` polls every 10 minutes on its own phase, so the database can still wake about six times an hour while idle. Use the shared idle boundary or a longer idle interval, and check Hikari `maxLifetime` and connection churn
  - Where: core `pipeline/PipelineStageDispatcher`, `application.properties`.
  - Tests: no query between idle boundaries; a stage signal still wakes the dispatcher.
- [x] Fix audit security finding S-H2, details in the local report
  - Where: `ai/`; `.handoff/audit/security.md` (local).
  - Tests: a regression test that fails before the fix and passes after it.
- [x] Upgrade dependencies (S-H3, A-H8, A-L5, A-L6). Use the newest patch releases, replace the frozen `bucket4j_core` artifact, and run CI on the Python version of the AI image
  - Where: `frontend/package.json`, `backend/pom.xml`, `ai/uv.lock`, `.github/workflows/pr-checks.yml`.
  - Tests: all three test suites and builds pass, and `npm audit` reports no critical or high finding in production dependencies. Scans in CI stay in Release 3.
- [x] Rework the effects that call `setState` directly so `react-hooks/set-state-in-effect` can return to an error. Ten sites report it after the lint plugin update: `use-mobile.ts`, `app-sidebar.tsx`, `playlist-cover-mosaic.tsx`, and the settings, admin reports, playlist edit, and join pages
  - Where: `frontend/eslint.config.mjs` and the listed files.
  - Tests: `npm run lint` reports no warning for the rule, and the existing component tests pass.
- [x] Broadcast group presence only when it changes (F1, A-M3). Count sockets per member and group as `SessionPresenceRegistry` does, mark a member away only when the last one closes, and write under the group lock
  - Where: core `websocket/GroupSessionEventListener`, `GroupPresenceRegistry`, `service/GroupService`.
  - Tests: closing one of two sockets keeps the member connected and sends nothing; an unchanged value sends nothing.
- [x] Stop the request burst at game start (F1, A-H5, F17). Group and session events carry full snapshots that go into the query cache, REST is used for load and reconnect only, the app holds one group socket, the lobby loading state opens none, and chat messages do not refetch the group
  - Where: `frontend/hooks/use-group-realtime.ts`, `use-game-session-realtime.ts`, `components/group-chat-overlay.tsx`, the lobby and session pages, core `websocket/SessionBroadcastListener`.
  - Done when: an eight player game start stays clearly under the per-user request limit.
  - Depends on: the S-H1 task.
  - Tests: Vitest that an event causes no refetch and that chat follows the newest message after 50 messages; a Playwright case that counts API calls from lobby to the first turn and reproduces the burst before the fix.
- [x] Retry failed round timers (A-H3). One `DeadlineDispatcher` reads the stored phase deadline until the transition commits and replaces the three timer copies (`restartRoundTimer`, `rescheduleRoundTimer`, inline scheduling) and `GameSessionScheduler`. The abandon timer compares `zeroConnectedSince` (A-M12), and sweepers no longer share the game timer pool
  - Where: core `scheduling/GameSessionScheduler`, `SchedulingConfig`, `service/GameSessionService`.
  - Tests: a transition that fails once succeeds on retry; a stale abandon timer does nothing; a blocked sweeper does not delay a timer.
- [x] Reconnect dropped sockets and unify realtime and mesh clients (A-H4, F11, F10, F19). Replace the five `websocketUrl()` clients with one shared `RealtimeTransport` that refreshes login once in `beforeConnect` before reconnecting, refetches when the page becomes visible or a deadline passes with no event, shows a reconnect banner, and resends the drag preview on connect. Unify `use-voice-mesh.ts` and `use-song-mesh.ts` behind one `PeerAudioMesh` module that closes every socket on cleanup and offers song audio only after relay credentials load
  - Where: `frontend/hooks/use-*-realtime.ts`, `use-song-mesh.ts`, `use-voice-mesh.ts`, `frontend/lib/`.
  - Tests: Vitest for the single-flight refresh before reconnect, each cleanup, and both mesh adapters; Playwright that drops the socket, expires the access token and plays on.
- [x] Stop microphone and screen audio capture when the player leaves the group or the game, when the game ends and at logout (F3, F9). An empty `/api/groups/active` answer counts as no group
  - Where: `frontend/components/app-voice-sidebar.tsx`, the session page, `hooks/use-voice-mesh.ts`, `use-song-mesh.ts`.
  - Tests: Vitest with an empty answer, and one test per exit path that the tracks stop.
- [x] Do not pause the game when a DJ opens a second tab or device (F5), and retry failed audio `OK` reports after a share test passes. Only the tab or socket that held the capture can report it as lost, and a failed `OK` report (such as HTTP 429) retries until the server moves out of `TESTING`
  - Where: `frontend/components/active-session-widget.tsx`, `hooks/use-session-audio-share.ts`, `hooks/use-audio-share-test.ts`, the core audio status endpoint.
  - Tests: a second tab without capture reports nothing; losing the real capture still pauses; a `429` on `OK` retries and unpauses the game.
- [x] Show only current round data (F6, F7). Ignore link-out data for another round, stop firing duplicate 409 link-out requests on each reveal, and do not remove a timeline card before the new timeline arrives
  - Where: the session page, `frontend/hooks/use-game-session-realtime.ts`, `components/gameplay/gameplay-timeline.tsx`.
  - Tests: Vitest that reproduces the previous song on a DJ change, the vanishing card on a correct placement, and zero duplicate link requests.
- [x] Fix game exit, rejoin, difficulty header, invite audio capability, and song-add transaction bugs found in five-player play:
  - Do not send an abandoned or missing (`404`) session to an earlier game's results, make `leaveGame` leave the session and group atomically, and clear cached group lock and session state when rejoining by code so players join the next audio check.
  - Show the active difficulty tier instead of an earlier custom playlist in the session header.
  - Reuse the resolved song preview instead of running a second AI lookup inside an open database transaction in `PlaylistService.createSong`.
  - Wait for group membership before sending the audio capability report after joining by invite link (`403`).
  - Where: `frontend/app/(app)/sessions/[sessionId]/page.tsx`, `groups/[groupId]/page.tsx`, `app/(join)/groups/join/[inviteCode]/page.tsx`, core `service/GameSessionService`, `PlaylistService`, `model/mapper/SessionMapper`.
  - Tests: integration tests for atomic leave and cached preview reuse without a transaction hold; Vitest and Playwright for abandoned exit, rejoin into audio check, difficulty header, and invite capability reporting.
- [x] Keep loaded screens when a background refetch fails (F4). Show the error only with no data or on 403 and 404, do not retry 4xx answers, and do not say the game ended on a first load error that is not a 404
  - Where: the lobby and session pages, `frontend/components/providers.tsx`.
  - Tests: Vitest for a failed refetch with cached data, a first load 500 and a 429.
- [x] Tell the player when a game action is rejected (F12, A-M2). Send errors to a user queue, show them, keep a pending state until the server answers, and retry or clear a staged bet
  - Where: core `controller/GameActionController`, `frontend/hooks/use-game-session-realtime.ts`, the session page.
  - Tests: a STOMP test for each refusal (paused, too late, already guessed) and a Vitest for the shown message.
- [x] Keep audio levels out of page state (F8). Draw the sound bars on the canvas without re-rendering the game page, and memoize the realtime functions
  - Where: `frontend/hooks/use-audio-levels.ts`, `use-game-session-realtime.ts`, `components/gameplay/game-pieces.tsx`, the session page.
  - Tests: a render count test that the page does not re-render while levels change.
- [x] Fix controls that cannot be used now (audit UI, viewport, and theme blockers):
  - On desktop laptops (`1280x600` to `1366x768`), keep the title and artist guess fields reachable without hidden scrolling, and keep `FitText` on the DJ card at `12px` or larger (`V23`, `V24`).
  - Fix landing cards overlapping at `768` to `1027px` (`V1`), `verify-email` showing `"Verifying..."` with no token, and `not-found.tsx` crowding and overflowing inside `(app)` (`V34`).
  - Fix off-screen or overflowing dialogs, popovers, and forms at `320` to `1024px`: Join playlist popup, NavUser account menu (`V35`), LobbyLauncher (`V36`), Export cards dialog (`V37`), Delete account footer (`V38`), Playlist invite/members popovers (`V39`), Edit playlist side panel below `1150px` (`V12`), Explore `grid-cols-4` (`V29`), Import from playlist (`V14`), Add song search on landscape phones (`V15`), Fetch details button (`V40`), Edit song `items-center` top-clipping (`V17`), Playlist detail landscape height (`V5`, `V7`), admin rail hidden links (`V6`), and admin reports/recheck/queue clipping (`V28`, `V31`, `V32`, `V33`).
  - Fix saved title colors vanishing in light theme, `Cards to win` accepting values the server rejects, and singular counts (`"1 minutes"`, `"1 members"`).
  - Where: `frontend/app/(marketing)/(landing)/landing.css`, `verify-email/page.tsx`, `not-found.tsx`, `components/gameplay/fit-text.tsx`, `components/nav-user.tsx`, `components/lobby-launcher.tsx`, `components/app-sidebar.tsx`, `app/(app)/playlists/**`, `explore`, `history`, `sessions/[sessionId]`, `admin/**`, the lobby settings, `app/(join)`.
  - Tests: Playwright at `320`, `390`, `768`, `844x390`, `1280x650`, and `1440` with no horizontal overflow or clipped controls, and Vitest for minimum values, server errors, `FitText` floor, and plurals.
- [x] Fix drag and keyboard placement (F15). A cancelled pointer is not a drop, the timeline edge scrolls while the finger rests, and a card moved by arrow keys keeps focus
  - Where: the session page, `frontend/components/gameplay/gameplay-timeline.tsx`.
  - Tests: Vitest for pointer cancel and repeated arrow presses.
- [x] Debounce song search (F16)
  - Where: `SongSearchStep.tsx` and `SongCatalogQuickAdd.tsx` under `frontend/app/(app)/playlists/[playlistId]`.
  - Tests: Vitest that fast typing sends one request.
- [x] Repair the load test and measure again (A-H2). It must use the current routes, cookie and CSRF login, verified accounts and exposed metrics
  - Where: `scripts/loadtest`, `docs/DECISIONS.md`.
  - Done when: a run against a local core limited to 1 vCPU and 2 GiB replaces the old capacity numbers.
  - Tests: a smoke test of one game against the local stack.
- [x] Reduce queries on session and playlist reads (A-H6). Set a default batch fetch size and add indexes on `song_artists(song_id)` and `song_playlists(playlist_id)` in a migration
  - Where: core `model/song/Song`, `model/mapper/SessionMapper`, `service/GameSongList`, `backend/src/main/resources/db/migration`.
  - Tests: an integration test with a query count limit for a late game session read and a 500 song playlist.
- [x] Add indexes for session reads (A-H6 follow-up). `player_cards(player_id)`, `rounds(session_id)` and `players(session_id)` have no index, and session reads query all three
  - Where: core `backend/src/main/resources/db/migration`.
  - Tests: the index existence check in `SessionPlaylistReadQueryCountIntegrationTest` covers the new indexes.
- [x] Size the STOMP inbound executor explicitly, with a bounded queue (A-H7)
  - Where: core `websocket/WebSocketConfig`.
  - Depends on: the load test repair.
  - Tests: a configuration test, and load test numbers before and after.
- [x] Add connect and read timeouts to the core to AI client (A-M4)
  - Where: core `config/AiServiceConfig`.
  - Tests: a slow stub server produces a handled error.
- [x] Fix audit security finding S-M4 (same as A-M1), details in the local report
  - Where: `ai/`; `.handoff/audit/security.md` (local).
  - Tests: a regression test that fails before the fix and passes after it.
- [x] Fix audit security finding S-M1, details in the local report
  - Where: `backend/`, `frontend/`; `.handoff/audit/security.md` (local).
  - Tests: a regression test that fails before the fix and passes after it.
- [x] Fix audit security finding S-M2, details in the local report
  - Where: `backend/`; `.handoff/audit/security.md` (local).
  - Tests: a regression test that fails before the fix and passes after it.
- [x] Fix audit security finding S-M3, details in the local report
  - Where: `backend/`; `.handoff/audit/security.md` (local).
  - Tests: a regression test that fails before the fix and passes after it.
- [x] Fix audit security finding S-M5, details in the local report
  - Where: `backend/`; `.handoff/audit/security.md` (local).
  - Tests: a regression test that fails before the fix and passes after it.
- [x] Fix audit security finding S-M6, details in the local report
  - Where: `backend/`; `.handoff/audit/security.md` (local).
  - Tests: a regression test that fails before the fix and passes after it.
- [x] Fix audit security finding S-M7, details in the local report
  - Where: `.github/workflows`; `.handoff/audit/security.md` (local).
  - Tests: a regression test that fails before the fix and passes after it.
- [x] Fix audit security finding S-M8, details in the local report
  - Where: `backend/`; `.handoff/audit/security.md` (local).
  - Tests: a regression test that fails before the fix and passes after it.
- [x] Make a deploy safe for live games (A-M6). Deploy only after the tests pass, and add a switch that refuses new games while a deploy waits
  - Where: `.github/workflows/deploy-backend.yml`, core `service/GameSessionAdmissionGuard`.
  - Tests: a test for the refusal answer; a failing test blocks the deploy job.
- [x] Pin the Docker base images to digests (S-M7 follow-up). The Dockerfiles still use floating tags
  - Where: `backend/Dockerfile`, `ai/Dockerfile`.
  - Tests: both smoke-test scripts pass with the pinned digests.
- [x] Keep one refresh token per device (A-M7)
  - Where: core `service/AuthService`, the refresh token entity and a migration.
  - Tests: two devices both stay signed in; concurrent refresh succeeds; password reset still ends every session.
- [x] Owner: decide what happens to an active player who disconnects or leaves (A-M5), including `leavePlayer` overwriting a locked placement
- [x] Apply that rule so a locked phone does not remove a player for the rest of the game (A-M5)
  - Where: core `service/GameSessionService.turnTimeoutEffect` and `leavePlayer`, `docs/GAME_DESIGN.md`.
  - Depends on: the Owner rule above.
  - Tests: return after the timeout, and leaving after a locked placement.
- [x] Stop loading and rewriting whole lists (A-M8). Use count queries, paginate public playlists and long lists, keep the session song queue as fixed rows with an index, turn on JDBC batching, and make the export and TURN endpoints lighter
  - Where: core `model/session/GameSession`, `model/mapper/PlaylistMapper`, `service/PlaylistService`, the Explore page.
  - Tests: pagination tests, and a query count test for one turn with a 500 song pool.
- [x] Page the remaining long lists: the songs of a playlist detail, and the admin recheck candidates.
  - Where: core `controller/PlaylistController`, `repository/AdminSongCatalogRepository`, the playlist detail page, `admin/songs/recheck`.
  - Tests: pagination tests for both endpoints, and frontend tests for search, sort, and select all across pages.
- [x] Fix audit security finding S-L1, S-L2, S-L3 and S-L6, details in the local report
  - Where: `backend/`; `.handoff/audit/security.md` (local).
  - Tests: a regression test that fails before the fix and passes after it.
- [x] Fix audit security finding S-L4, details in the local report
  - Where: `frontend/`, core `service/AuthService` and `service/EmailChangeService`; `.handoff/audit/security.md` (local).
  - Tests: a regression test that fails before the fix and passes after it.
- [x] Fix audit security finding S-L5, details in the local report
  - Where: `ai/`; `.handoff/audit/security.md` (local).
  - Tests: a regression test that fails before the fix and passes after it.
- [x] Fix audit security finding S-L7 and S-L8, details in the local report
  - Where: `backend/`; `.handoff/audit/security.md` (local).
  - Tests: a regression test that fails before the fix and passes after it.
- [x] Owner: approve the refresh cookie path `/auth` in the `docs/legal/privacy-policy.md` draft (approved 2026-12-23)
- [x] Owner: decide whether password sign-in also needs a high failure limit across all addresses (S-L3). Decided 2026-12-23: skip it, because a global cap lets an attacker lock out all users
- [x] Pool AI database connections and order the duplicate search by distance before the joins (A-L1, A-L2). Share one pooled `CoreDbClient` (and outage backoff) across `dedup`, `usage`, and `pace_state.py`, share one pooled `httpx.Client` in `http_retry.py`, share `MediaWikiClient` between `wikidata.py` and `wikipedia.py`, and replace untyped candidate dicts in `ai/app/metadata/` with Pydantic models
  - Where: `ai/app/dedup`, `ai/app/usage/recorder.py`, `ai/app/metadata/sources`, `ai/app/metadata/verification.py`, `ai/app/metadata/service.py`.
  - Tests: pytest for the pool, backoff, typed candidates, and unchanged search results, with an `EXPLAIN` that shows the vector index.
- [x] Consolidate backend song import intake, user/playlist ownership, and lightweight membership checks:
  - Unify `BulkImportService` and `PlaylistImportJobService` into one `SongImportIntake` module with idempotent `INSERT ... ON CONFLICT DO NOTHING` playlist linking (removing `playlistLinkLock` and `SongResolutionService`), and batch `PipelineJobRepository.cancelWaitingJobsOfRuns`.
  - Move playlist lifecycle methods from `UserService` to `PlaylistService`, delegate account-deletion group cleanup to `GroupService`, extract `InviteCodeGenerator`, drop nullable test constructors and hardcoded `50` admission limits.
  - Unify `GroupPresenceRegistry`/`GroupSessionEventListener` with `SessionPresenceRegistry`/`SessionSessionEventListener` (checking open sockets under the group lock, `A-M3`) and persist `patient_year` on `pipeline_runs` to end `pending_imports` dual-writes and SQL string `.replace()` in `AdminSongCatalogRepository`.
  - Where: core `service/BulkImportService`, `PlaylistImportJobService`, `PlaylistImportService`, `SongResolutionService`, `UserService`, `PlaylistService`, `GroupService`, `GroupController`, `websocket/`, `pipeline/PipelineJobRepository`, `AdminSongCatalogRepository`.
  - Tests: existing unit and integration suites pass, plus tests for concurrent playlist linking, user deletion group handoff, and multi-socket presence.
- [x] Fix Sonner toast bugs and design-system styling. Pass a stable `id` in `OAuthErrorToast` (`login/page.tsx`) to stop duplicate StrictMode error toasts. Move `<Toaster />` off `bottom-right` with `offset` and `mobileOffset` that clear side rails and bottom controls. Pass `resolvedTheme`, enable `closeButton` and inline error states inside `AlertDialog`s (`aria-hidden` blocks `Toaster` while modals are open), style toasts with design-system tokens (or `toast.custom`), and add `motion-reduce:animate-none` on `Loader2Icon`
  - Where: `frontend/components/shadcn/sonner.tsx`, `components/providers.tsx`, `app/(marketing)/(auth)/(credentials)/login/page.tsx`, dialogs in `settings`, `groups`, and `admin/songs`.
  - Tests: Playwright on `/login?error=oauth_failed` renders one toast and clears rails/controls; Vitest for `resolvedTheme` and close button.
- [x] Clean up runtime error-handling, type-safety, and dead-code slop across backend, AI, and frontend. Replace raw `Map<String, Object>` casts in `AdminSongPipelineService` (null `release_year` throws NPE). Replace silent catches and stack-trace-stripping wrappers in `AuthController`, `FreeTierUsageCheckService`, `ExportService`, `CardGenerator`, and `pipeline-ui.tsx`. Close `httpx.Client` on failed auth in `mediawiki_auth.py`. Validate STOMP and mesh `JSON.parse` payloads instead of casting `as Type`. Replace render-phase `setState` in `NewSongLinkStep.tsx`. Remove unused `components/ui/button.tsx`, duplicate `components/ui/label.tsx`, and hardcoded `REVIEW_PREVIEW_DETAILS` in `AddSongForm.tsx`
  - Where: core `pipeline/AdminSongPipelineService`, `controller/AuthController`, `service/FreeTierUsageCheckService`, `ExportService`, `util/CardGenerator`, `ai/app/metadata/sources/mediawiki_auth.py`, `frontend/hooks/use-*-realtime.ts`, `use-*-mesh.ts`, `playlists/[playlistId]/songs/add/`, `frontend/components/ui/`.
  - Tests: regression tests for null `release_year`, failed `ExportService`/`FreeTierUsageCheckService`/`mediawiki_auth` cleanup, and malformed STOMP payloads.
- [x] Start core when the analytics database is down (A-L3)
  - Where: core `analytics/AnalyticsDataSourceConfig`.
  - Tests: an integration test that starts with that database unreachable.

## Story 58: UI rebuild (finished items)

- [x] Add a screenshot check for every route at 390, 768 and 1440 px in both themes that fails on horizontal overflow
  - Where: `frontend/e2e`.
  - Tests: the check itself; screens not yet rebuilt are listed as expected failures.
- [x] Draw mockups for the lobby on phone, tablet and desktop, a turn on tablet and desktop, the card drag, players panel, betting and reveal on desktop, and results on phone and desktop
  - Where: `docs/design/source`, registered in the canvas, with `docs/FRONTEND_IMPLEMENTATION_GUIDE.md`.
  - Tests: each mockup renders at its width with no overflow.
- [x] Owner: approve the game screen mockups
  - Depends on: the mockup task.

### Batch 1: shared game card

- [x] Build one shared game card for the game screens. The card is a flat colored square with a 22px radius, a 5px border in the page color and a hard offset shadow. The year is Bungee at 25% of the side and stays at the exact center. The uppercase bold artist and the medium title are 7.8% of the side, each in a fixed box above or below the year (88% wide, 29% high). The text shrinks until all of it fits, for very long titles and six artists, with no clipping and no ellipsis. The locked card uses the same frame. The playlist song card (`components/game-card.tsx`) does not change
  - Where: `frontend/components/gameplay/song-card.tsx`, `fit-text.tsx`, the timeline, the reveal and the DJ view.
  - Tests: Vitest for the card sizes and frame, the full text of six artists and a title of more than 80 characters, shrinking below the default size, word breaking as the last resort, and empty text. A browser check of long text on the timeline.

### Batch 2: gameplay screen

- [x] Rebuild the timeline as the largest element: one row, oldest to newest, centered in both directions, with no heading. Cards are 260px on a 1440x900 desktop and up to 340px on larger screens, 168px on tablets, with 12px and 10px gaps. A fade to the page color always covers both sides (110px desktop, 72px tablet). A row that does not fit scrolls with round arrows on the fades, level with the middle of the row. It starts in its middle, and a swipe, the wheel or a card dragged near an edge scrolls it
  - Where: `frontend/components/gameplay/gameplay-timeline.tsx`, `frontend/lib/gameplay-layout.ts`, `gameplay-drag.ts`.
  - Depends on: the shared game card task.
  - Tests: Vitest for card sizes by width, the start position, the arrows and edge scrolling, and the screenshot check at 768 and 1440 with 4 and 11 cards.
- [x] Rebuild placement. The hidden card waits small above the timeline (112px desktop, 104px tablet) and grows while dragged. Neighbors part and sway, and a thin peach line marks the landing gap. A drop only places the card, which sits 14px higher with a peach border, a small tilt and a wobble. The player can drag it again, move it with the arrow keys, or return it with Escape or a release away from the timeline. Only Lock in locks. Enter on the card moves focus to Lock in. A locked card lies flat. A single click on a gap also places the card (WCAG 2.5.7). Extract `SessionBoardModel`, `useWindowPointerDrag` and role stages. Drive the drag on the GPU with no React state per frame
  - Where: `frontend/app/(app)/sessions/[sessionId]`, `frontend/components/gameplay`.
  - Depends on: the timeline task.
  - Tests: Vitest for drop, redrag, keyboard, Escape, click placement, Lock in, the spectator preview and reduced motion.
- [x] Rebuild the controls around the timeline. Artist and title fields are centered under it with peach send arrows, and Lock in is under the fields with its space reserved. "Round N" is in the top left, a turn tag with the timer is centered at the top, and sound volume and a red leave button are 48px in the top right. Players are stacked avatars in the bottom left that open a panel with cards, artists, songs and tokens per player and marks for the turn, the DJ and the admin. Chat with an unread count and tokens are in the bottom right. Feedback is a small toast. On tablets the navigation rail collapses to a menu button, the voice rail stays, and targets are at least 44px. Keep a persistent `role="status"` region, move the `RoundIntro` tick outside it, use `tabular-nums` clocks, stop countdowns during a pause (F13), end the round intro at its deadline (F14) and make the pause overlay opaque with an `inert` background. The DJ view, round intro, audio check and pause have no mockup and keep their content
  - Where: `frontend/app/(app)/sessions/[sessionId]`, `frontend/app/(app)/layout.tsx`, `components/gameplay`, `components/audio-check/audio-pause-overlay.tsx`, `components/group-chat-overlay.tsx`. Unread messages are counted in the client.
  - Depends on: the placement task.
  - Tests: Vitest for the panel values and marks, the unread count, toasts, leave confirmation, the sound control and the status region, and the screenshot check at 768 and 1440 in both themes.
- [x] Keep the players panel values current after a guess. `GUESS_CORRECT` does not carry the player's totals or token count, and the client does not refetch the session for it. Add `totalArtistsGuessed`, `totalTitlesGuessed` and `tokenCount` to `CorrectGuessDTO`, apply them to the cached session, and publish the event for every correct guess
  - Where: core `model/session/CorrectGuessDTO`, `service/SessionGuessService`, `frontend/hooks/use-game-session-realtime.ts`.
  - Tests: a service unit test for the event payload, and Vitest that the cached session updates without a request.

### Batch 3: betting and reveal

- [x] Rebuild betting. The countdown with its bar sits above the timeline, the turn tag names the player to bet against, and a thin peach line marks every open gap, including both outer ones, with a 44px target. A token is dragged or clicked onto a gap, and keyboard users can pick a gap (WCAG 2.1.1). Taken gaps show the bettor. Skip bet sits where Lock in sits. The lock countdown, staking before the window and the token pile keep their behavior
  - Where: `frontend/app/(app)/sessions/[sessionId]`, `frontend/components/gameplay`.
  - Depends on: batch 2.
  - Tests: Vitest for drag, click and keyboard bets, taken and closed gaps, skip, the countdown and reduced motion, and a two-player browser run with a bet.
- [x] Rebuild the reveal. The revealed card lifts with a green outline and sparkles, or a red outline when the placement is wrong, and scrolls into view. The result is a small toast with a few words under the sound and leave buttons. The top tag names the next player and the next DJ. The reveal flip runs under 300ms on the GPU
  - Where: `frontend/app/(app)/sessions/[sessionId]`, `frontend/components/gameplay`.
  - Depends on: batch 2.
  - Tests: Vitest for correct, wrong, stolen and discarded cards and reduced motion, and a browser screenshot of the reveal.

### Batch 4: lobby

- [x] Rebuild the desktop and tablet lobby. A large join code with room around it, small Copy link, Chat and Settings buttons, Start game, a red Leave lobby button, and a playlist button in the top right with "Choose your playlist" and an up arrow. Large avatars circle the center together once in 300 seconds, with no bobbing and no orbit line, and never overlap with 8 players. Drop the scaled `GameStage`, extract `LobbyModel`, replace the popup booleans with one `LobbyPanel` state, remove the duplicate `useGetGroup` fetch, keep visible button text inside `aria-label` (WCAG 2.5.3), open one player menu from an avatar, show guests a line that names the admin who picks, and add an unread chat mark with `role="log"`
  - Where: `frontend/app/(app)/groups`, `components/group-chat-overlay.tsx`. The audio check keeps its design.
  - Depends on: batch 2.
  - Tests: Vitest for host and guest controls, seat positions for 2 to 8 players, the player menu, reduced motion and the playlist button, and the screenshot check at 768 and 1440 in both themes.
- [x] Rebuild the phone lobby: the playlist button under the page title, then the code, then a still grid of three avatar columns, the host button and a red Leave lobby button. Remote play on a phone keeps the current notice. The party game button of the mockup arrives with story 59
  - Where: `frontend/app/(app)/groups`, `components/phone-remote-notice.tsx`.
  - Depends on: the desktop and tablet lobby task.
  - Tests: Vitest for host and guest, and the screenshot check at 390 in both themes.

### Batch 5: results and playlist covers

- [x] Rebuild results: "Game over" top left, a winner tag in the center and a round download button top right, a podium by cards, and leaderboards for most artists guessed, most cards and most songs guessed. A phone shows a compact podium and one leaderboard with tabs. Play again is filled and Back to lobby is a small outline button. Show one clear winner, handle shared ranks and a game where nobody guessed, keep the final ranking first for screen readers, and use `tabular-nums` scores. CSV, PDF and text export keep working
  - Where: `frontend/app/(app)/sessions/[sessionId]/results`.
  - Depends on: batch 1.
  - Tests: Vitest for the podium with 2, 3 and 8 players, ties, the empty guesses message, the tabs, export and reduced motion, and the screenshot check at 390, 768 and 1440 in both themes.
- [x] Give results rows the avatar and player color of the game. `PlayerResultDTO` and `LeaderboardEntryDTO` carry no avatar URL and no turn order, so a player cannot keep one color across the podium and the leaderboards. Add both, and keep stored results without them readable
  - Where: core `model/session`, `service/SessionLifecycleService`, `service/SessionResultsStore`, the results page, the generated API client.
  - Depends on: the results task.
  - Tests: unit tests for the new fields and for reading stored results without them, and Vitest for colors and avatars.
- [x] Keep the four-tile playlist covers square everywhere. The grid can grow with its images, and the detail page header can stretch the cover in its row layout
  - Where: `frontend/components/playlist-cover-mosaic.tsx`. No other change to the playlist screens.
  - Tests: Vitest for the sizing classes and a browser measurement of equal width and height at 390 and 1440.

### Redesign batch 1: app frame, playlists, playlist page, Explore and profile settings

- [x] Draw the mockups for redesign batch 1: app frame, playlists, create and join, playlist page, Explore, profile settings, the picture picker, photo cropping and 12 ready-made pictures, with new wording in `docs/design/UI_STRINGS.md`
  - Where: `docs/design/source`, registered in the canvas, with `docs/FRONTEND_IMPLEMENTATION_GUIDE.md`.
  - Tests: each mockup renders at its width with no overflow.
- [x] Owner: approve the redesign batch 1 mockups. Approved 2026-12-18 in dark theme
  - Depends on: the batch 1 mockup task.
- [x] Rebuild the app shell (F2). Add `<main id="main">` and a Skip to content link. Wrap primary nav in `<nav aria-label="Primary">` with `aria-current="page"`, export per-route `<title>` metadata (`title.absolute` on `/`), set `viewportFit: "cover"` and `scroll-padding-block-start`, and keep visible scroll cues on inner scroll boxes instead of global `scrollbar-width: none`. Replace `100vw` widgets, remove infinite `LogoBars` animation from persistent chrome, add a "How to play" help entry, and give phones a bottom bar instead of both side rails and voice in a sheet (`h-dvh`, one labeled icon set, slim away bar)
  - Where: `frontend/app/(app)/layout.tsx`, `app/layout.tsx`, `app/globals.css`, `components/app-sidebar.tsx`, `app-voice-sidebar.tsx`, `active-session-widget.tsx`, `components/logo.tsx`, `components/nav-user.tsx`.
  - Depends on: the shared components task.
  - Tests: component tests and the screenshot check at 390, 768 and 1440 in both themes.
- [x] Rebuild playlists, Explore and playlist detail on one library layout with one scroll per page, with the create and join dialogs. Every playlist action is visible on the page without a menu, members open from a picture stack that lists them with the owner controls, and the invite code next to the title copies the invite link. Ban asks for confirmation, and on a phone the page scrolls as a whole. Make the Explore grid responsive and bind labels and `aria-label`s on search and filter controls
  - Where: `frontend/app/(app)/playlists`, `explore`.
  - Depends on: the app shell task.
  - Tests: component tests and the screenshot check at 390, 768 and 1440 in both themes.

- [x] Rebuild profile settings (moved from batch 3), with a Profile settings button in the account area. Split `settings/page.tsx` into one component per section, lay them out as `RebuildSettingsDesktopDark` shows, keep every current function, cap settings prose at `60ch`, and set `autocomplete`, `inputmode`, `noValidate`, and `aria-invalid` on profile and 2FA forms
  - Where: `frontend/app/(app)/settings`, `components/nav-user.tsx`.
  - Done when: the email change and settings forms have tests.
  - Depends on: the app shell task.
  - Tests: component tests and the screenshot check at 390, 768 and 1440 in both themes.

### Redesign batch 2: edit playlist, add song, song page and import

- [x] Draw the mockups for redesign batch 2: edit playlist, add song, song page and the import flow
  - Where: `docs/design/source`, registered in the canvas, with `docs/FRONTEND_IMPLEMENTATION_GUIDE.md`.
  - Tests: each mockup renders at its width with no overflow.
  - Depends on: the batch 1 approval.
- [x] Owner: approve the redesign batch 2 mockups. Approved 2026-12-18 in dark theme
  - Depends on: the batch 2 mockup task.
- [x] Rebuild edit playlist, add song, song detail and import on the library layout with one scroll per page. Fix `min-h-full` centering so tall song forms never top-clip. Make the Edit grid responsive, put `Save` before `Cancel` in DOM and visual order on Edit, bind labels and `aria-label`s on color, switch and member-grant controls, and add `role="progressbar"` on import
  - Where: `frontend/app/(app)/playlists/[playlistId]`.
  - Depends on: the batch 2 approval and the batch 1 build.
  - Tests: component tests and the screenshot check at 390, 768 and 1440 in both themes.

### Redesign batch 3: history and game views without a mockup

- [x] Draw the mockups for redesign batch 3: history, history detail, DJ view, round intro, audio check and pause
  - Where: `docs/design/source`, registered in the canvas, with `docs/FRONTEND_IMPLEMENTATION_GUIDE.md`.
  - Tests: each mockup renders at its width with no overflow.
  - Depends on: the batch 1 approval.
- [x] Owner: approve the redesign batch 3 mockups. Approved 2026-12-18 in dark theme
  - Depends on: the batch 3 mockup task.
- [x] Rebuild history. Add `<caption>`, `text-end`, and `tabular-nums` on history columns
  - Where: `frontend/app/(app)/history`.
  - Depends on: the batch 3 approval and the batch 1 build.
  - Tests: component tests and the screenshot check at 390, 768 and 1440 in both themes.
- [x] Rebuild the DJ view, round intro, audio check and pause screens
  - Where: `frontend/app/(app)/sessions/[sessionId]`, `frontend/components/gameplay`, `components/audio-check`.
  - Depends on: the batch 3 approval and the batch 1 build.
  - Tests: component tests and the screenshot check at 390, 768 and 1440 in both themes.

### Redesign batch 4: login, register, invite, public and error pages

- [x] Draw the mockups for redesign batch 4: login, register, password and email pages, invite pages, about, credits, 404 and error
  - Where: `docs/design/source`, registered in the canvas, with `docs/FRONTEND_IMPLEMENTATION_GUIDE.md`.
  - Tests: each mockup renders at its width with no overflow.
  - Depends on: the batch 1 approval.
- [x] Owner: approve the redesign batch 4 mockups. Approved 2026-12-18 in dark theme
  - Depends on: the batch 4 mockup task.
- [x] Unify the public, auth, invite, 404, and error pages under one header and heading style. Use `min-h-dvh`, `70ch` prose cap, and `text-pretty` on `/about` and `/credits`. Use typographic punctuation and natural-case CSS headings, `<html dir="ltr">` and `<bdi>` around user names and URLs, `<Link>` navigation and bound labels on `(join)` pages, and fix `not-found.tsx` header spacing
  - Where: `frontend/app/(marketing)`, `app/(join)`, `app/layout.tsx`, `not-found.tsx`, `error.tsx`, `global-error.tsx`.
  - Depends on: the batch 4 approval and the batch 1 build.
  - Tests: component tests and the screenshot check at 390, 768 and 1440 in both themes.

### Redesign batch 5: landing page

- [x] Draw the mockups for redesign batch 5: the landing page, with its current look kept and improved
  - Where: `docs/design/source`, registered in the canvas, with `docs/FRONTEND_IMPLEMENTATION_GUIDE.md`.
  - Tests: each mockup renders at its width with no overflow.
  - Depends on: the batch 4 approval.
- [x] Owner: approve the redesign batch 5 mockups. Approved 2026-12-18 in dark theme
  - Depends on: the batch 5 mockup task.
- [x] Improve the landing page from the approved mockups, keeping its look. Use `margin-inline-start` on `.hero-timeline` for RTL
  - Where: `frontend/app/(marketing)`.
  - Depends on: the batch 5 approval.
  - Tests: component tests and the screenshot check at 390, 768 and 1440 in both themes.

Guest play by join code is implemented under story 59. The security reviewer checklist is in that section.

### Redesign: light theme

The light theme needs no mockups and no approval step. It maps color for color from the dark theme (`DECISIONS.md`, 2026-12-18). The waveform on public pages and the 12 ready-made pictures are deferred with no date and block nothing.

- [x] Map the light theme color for color from the dark theme on every redesigned screen and check contrast in both themes
  - Where: `frontend/app/globals.css`.
  - Depends on: redesign batches 1 to 5.

## Story 59: Semi-remote play mode (finished items)

- [x] Owner: agree the rules of the semi-remote mode with an agent, then record them in `DECISIONS.md` and `GAME_DESIGN.md` and set story 59 to Ready. Open points: who moves the card, whether the DJ device belongs to a player, guesses and bets on phones, pairing, player limits, disconnects, and whether the unused game start routes stay (A-M10)
- [x] Split `GameSessionService` into session start, round engine, presence and audio pause (behind a `PlayMode` policy), and guessing, remove `@Lazy self`, `GameSessionStartListener`, and pass-through `cancelAudioCheck`, and drop the test-only constructors (A-M9). No behavior change
  - Where: core `service/GameSessionService`, `service/SessionStartService`, `service/GameSessionRoundEngine`, `service/SessionLifecycleService`, `service/SessionPresenceService`, `service/SessionAudioPauseService`, `service/SessionGuessService`, `service/GameSessionStore`, `service/PlayModePolicy`, `service/GroupSessionStateService`, `GroupService`.
  - Depends on: the round timer task (A-H3).
  - Tests: the existing suite passes and each new module has unit tests.
- [x] Remove the game start and presence routes no client calls, unless the rules keep them (A-M10)
  - Where: core `controller/GroupController`, `service/GameSessionService`, `group_staged_songs`.
  - Depends on: the Owner rules task.
  - Tests: the start flow tests pass and the API client is regenerated.
- [x] Draw the TV view, the controller screens for phone, tablet and desktop, and the DJ screens (`RebuildParty*` frames)
  - Where: `docs/design/source`, registered in the canvas.
  - Depends on: the Owner rules task.
  - Tests: each mockup renders at its width with no overflow.
- [x] Owner: approve those mockups. Approved 2026-12-18 in dark theme, with the changed in-room model in `DECISIONS.md` (2026-12-18)
  - Depends on: the mockup task above.
- [x] Owner: decide the open in-room play questions before the build. Decided 2026-12-18 (`DECISIONS.md`): the host's device is the TV, a display that is not a player, and the host plays from their own phone or laptop with the code. The TV shows the DJ as a small tag. The DJ cannot bet, in remote and in room mode, and keeps the starting tokens unused. A locked token is final and moves freely before locking. A winning bettor's token is spent and the winner gets only the card. Skip bet sits under Lock in
  - Depends on: the approved mockups.
- [x] Add a play mode to group and session. Room mode has no audio check, audio pause or screen sharing
  - Where: core models, `service/AudioCheckRules`, `SessionAudioRules`, a migration, the lobby settings.
  - Depends on: the Owner rules task and the service split.
  - Tests: start and play a room game with no share; the remote mode tests stay unchanged.
- [x] Gate remote mode behind a server-side account allowlist for the public launch. Only allowlisted accounts can select or start remote mode; the lobby offers in-room mode to other accounts
  - Where: core play mode policy and session start, frontend lobby settings.
  - Depends on: the play mode task.
  - Tests: a non-allowlisted account sees no remote option and the server refuses its remote start; an allowlisted account can start remote mode.
- [x] ~~Pair presenter and DJ devices with a short code and a token limited to one session. They are not members, and the DJ player becomes optional~~ Superseded 2026-12-18: no separate TV or DJ device and no pairing. The host device is a display only and joins to play from its own phone with the 4-letter code; the DJ is a rotating or fixed player. See `DECISIONS.md`.
- [x] Build the presenter view for the TV: timelines, turn, timer and reveal, with no hidden song data. Done as the display-only TV route `/sessions/{sessionId}/tv`, no pairing
  - Where: `frontend/app/(app)/sessions/[sessionId]/tv`.
  - Tests: Vitest for the TV view; the room mode scripts at 390 and a TV viewport.
- [x] Build the phone controller with arrow buttons for the card, plus lock in, guess and bet
  - Where: `frontend/app/(app)/sessions`.
  - Depends on: the approved mockups.
  - Tests: Vitest for each action and Playwright at 390 px.
- [x] ~~Build the DJ device view that opens the song on the real YouTube page or app~~ Superseded 2026-12-18: there is no separate DJ device. The round's DJ is a player and sees the DJ screen with the YouTube and YouTube Music link-outs on their own phone. Done under the room DJ screen task above.
- [x] ~~Test a whole room game with a presenter, a DJ device and two phones, and update the docs~~ Superseded 2026-12-18: no DJ device. The room game test runs a TV display plus player phones; covered by the room mode scripts.

### Guest play by join code

Implemented 2026-12-18 to 2026-12-19 (`DECISIONS.md`, 2026-12-18 and 2026-12-19). Guests join in-room (party) games only. A guest joins by the 4-letter code with no account, chooses a name and one of 8 ready-made pictures (no upload), and gets a temporary token bound to that one lobby. A page refresh restores the guest. The guest record is deleted on voluntary leave from an open lobby, on host removal from an open lobby, and when the lobby closes. A guest who leaves or is removed during a game is deleted when that game ends (changed 2026-12-29). Code guessing is rate limited per caller address (10 attempts in 10 minutes), a code works only while its lobby is `OPEN` in room mode and not full, a lobby holds 16 members at most, the host can remove anyone, and names pass `GuestNameFilter`. Guests cannot use playlists, history, statistics, metadata, uploads, imports or export, and can use chat. The server stores only the chosen name, picture id, lobby, hashed restore token and removal time. The screens are the `RebuildGuestJoin` mockups. Guests join by the 4-letter code only, so the group invite page has no "Play as guest" button.

- [x] Add guest identity: a guest record with name and ready-made picture id, a token bound to one lobby, deletion shortly after the game ends, and name filtering
  - Where: core `model/group/Guest`, `model/group/GuestNameFilter`, `model/group/GuestPictures`, `security/UserPrincipal`, `service/GuestService`, migrations `V71__add_guests.sql`, `V72__guests_group_fk_cascade.sql` and `V73__guest_removed_at.sql`.
  - Depends on: the play mode task.
  - Contract: `POST /api/guest/join` takes `code`, `name` and `pictureId` and returns `{restoreToken, groupId}` with the guest access token set as the access cookie and the session hint cookie. `POST /api/guest/restore` takes `restoreToken` and returns the same response with a fresh access cookie while the guest record exists and `removedAt` is null. Both routes are public and CSRF exempt. A guest is a lightweight `User` (`AuthProvider.GUEST`, `Role.USER`) in a normal member and player slot, plus one `guests` row with a unique `user_id` and hashed restore token.
  - Tests: `GuestIdentityTest`, `GuestServiceTest`, `GuestControllerTest`, `GroupSessionStateServiceTest`.
- [x] Rate limit code guesses per address and accept a code only while its lobby is open
  - Where: core `service/GuestService` (`RateLimiterRegistry`, 10 attempts in a 10 minute window per caller address), `model/group/GroupStatus`.
  - Depends on: the guest identity task.
  - Tests: `GuestServiceTest` covers the limit, the closed lobby rule, the room mode rule and the full lobby rule; `GuestControllerTest` checks 429.
- [x] Join and refresh endpoints for guests, with removal by the host and chat access, and no access to playlists, history or uploads
  - Where: core `controller/GuestController`, `config/SecurityConfig`, `service/GuestService`, `service/GuestMemberRemovalListener`, `service/GroupService`.
  - Depends on: the guest identity task.
  - Tests: integration tests for join, refresh restore, host removal, chat, and a refused request to a playlist, history and upload route with a guest token (`GuestControllerTest`, `SecurityConfigTest`, `EndpointAuthorizationMatrixTest`).
- [x] Build the guest join screens and the `/join` route from the `RebuildGuestJoin` mockups, with the landing page "Join with a code" entry
  - Where: `frontend/app/(join)/join`, `frontend/hooks/use-guest-join.ts`, `frontend/lib/guest-pictures.ts`, `frontend/lib/guest-restore.ts`, `frontend/app/(marketing)`.
  - Depends on: the guest endpoints task and the batch 5 approval.
  - Tests: Vitest for each state (code, wrong code, full, started, identity, name error, waiting), `frontend/app/(join)/join/page.test.tsx`, Playwright at 390 and 1440, and the screenshot check.
- [x] Add test infrastructure for guest sessions: a helper that creates a lobby, joins guests and expires them, for core and Playwright tests
  - Where: `backend/src/test`, `frontend/e2e`, local `.handoff/verify/room-mode-scripts/guest.mjs`.
  - Depends on: the guest identity task.
  - Tests: the helper is used by the tests above.
- [x] Delete guest rows when a guest leaves an open lobby. A voluntary leave with no active session removes the guest row and guest user at once; a leave during an active game keeps the row for game-end cleanup
  - Where: core `service/GroupService` (`leaveMembership`), `service/GroupSessionStateService`, `service/GuestService.removeGuestOfRemovedMember`.
  - Tests: `GroupServiceTest` and `GuestServiceTest` cover voluntary leave cleanup in an open lobby and the active-session case.
- [x] Keep guest results visible after the game ends. The `SESSION_ENDED` realtime event saves the results into `sessionStorage` under `hittiguess-guest-results-<sessionId>` before the guest is deleted. The results page renders the saved snapshot with no API call after the guest is gone, and shows a `Join another game` link. The 401 handler does not redirect a guest on a saved results path
  - Where: `frontend/lib/guest-results.ts`, `frontend/lib/guest-results.test.ts`, `frontend/hooks/use-game-session-realtime.ts`, `frontend/hooks/use-group-realtime.ts`, `frontend/lib/axios-instance.ts`, `frontend/app/(app)/sessions/[sessionId]/results/page.tsx`.
  - Tests: Vitest in `frontend/lib/guest-results.test.ts`, `frontend/lib/axios-instance.test.ts`, `frontend/hooks/use-game-session-realtime.test.ts`, `frontend/hooks/use-group-realtime.test.ts` and `frontend/app/(app)/sessions/[sessionId]/results/page.test.tsx`.
- [x] Owner: approve the guest privacy section in the `docs/legal/privacy-policy.md` draft, including whether a guest's name stays in other players' game history. Approved 2026-12-23: keep the guest's display name in other players' game history
  - Where: `docs/legal/privacy-policy.md`.
  - Depends on: the guest identity task.

#### Security reviewer checklist for guest play

- [x] Security reviewer: confirm every route denied to `ROLE_GUEST`. `UserPrincipal` adds `ROLE_GUEST` to a guest next to `ROLE_USER`. `SecurityConfig.GUEST_DENIED_ENDPOINTS` denies `/api/users/me/playlists/**`, `/api/users/me/saved-playlists/**`, `/api/users/me/avatar`, `/api/users/me/export`, `/api/users/me/history/**`, `/api/users/me/statistics`, `/api/metadata/**`, `/api/playlists/**`, `/api/bulk-import/**` and `/api/songs/**`. The `AUTHENTICATED_AUTH_ENDPOINTS` list, `PATCH` and `DELETE /api/users/me`, `GET /api/users/*`, `POST /api/groups` and `POST /api/groups/join` require non-guest access (`isAuthenticated() and !hasRole('GUEST')`). A guest keeps `GET /api/users/me` and its own player, chat and session routes. Only `POST /api/guest/join` and `POST /api/guest/restore` are public and CSRF exempt; the guest access cookie is accepted by the auth filter and the WebSocket handshake
- [x] Security reviewer: confirm the token is bound to one lobby. Each `guests` row belongs to one `group_id` (`V71`, cascade on group delete in `V72`), one `user_id` (unique) and one `token_hash` (unique). `POST /api/guest/restore` hashes the presented restore token, finds the single guest row, refuses it when `removedAt` is set or the row is gone, and issues an access token only for that guest user. Join accepts a code only while the lobby is `OPEN`, in room mode, and not full, and rate limits code attempts per caller address. Guests cannot change their stored name or picture after join and cannot upload a picture
- [x] Security reviewer: confirm removal revokes access at once. Host removal during an active game sets `guests.removed_at` and increments the guest user's token version, so the issued access token is refused on the next request and restore is refused. The `GuestMemberRemovalListener` runs after the removal commits, marks the player `LEFT` in the active session, and keeps the rows so game-end cleanup still deletes them. Host removal in an open lobby deletes the guest row and guest user at once
- [x] Security reviewer: confirm deletion on leave and game end. A voluntary leave in an open lobby deletes the guest row and guest user at once; a leave during an active game keeps the row for game-end cleanup. Game end `removeGuestsOfGroup` removes the member slot, every guest row of the group and the guest user rows. Group expiry cleanup calls the same method, and deleting a group cascades to its guest rows. Guest users have `AuthProvider.GUEST`, no email or password, and cannot be used for account login

## Story 55: Catalog accuracy (finished items)

- [x] Bulk accept proposed release years. A verified song whose rerun finds a different year keeps its year and stores `proposedReleaseYear` and `proposedAt` (`SongCatalogService.java`, around lines 77 to 88), and before this task an admin accepted each one separately with `PUT /api/admin/songs/{id}` or dismissed it with `DELETE /api/admin/songs/{id}/proposal` (`AdminSongPipelineController`, `AdminSongPipelineService`). After a whole-catalog recheck that meant hundreds of single clicks.
  - Where: `AdminSongPipelineController`, `AdminSongPipelineService`, the admin songs page `frontend/app/(app)/admin/songs/page.tsx` and its detail drawer, the generated API client in `frontend/hooks/generated`.
  - Backend: `POST /api/admin/songs/proposals/accept` taking `songIds`, which in one transaction sets each song's release year to its proposed year and clears the proposal; songs without a proposal and songs in an active game are skipped and reported by id; a matching dismiss endpoint clears proposals without changing years. Admin only.
  - Frontend: a "Proposed year" filter on the song catalog showing current and proposed year side by side, a checkbox per row, select all on the page, "Accept selected" and "Dismiss selected" with a confirmation that states the count, and a toast with accepted and skipped counts.
  - Tests: service unit tests (accept, skip without proposal, skip in active game), MockMvc admin and non-admin access, a real-row integration test that years change and proposals clear, and frontend tests for selection, confirmation and the toast.
  - Depends on: nothing.

## Story 57: Gameplay fixes and acceptance (finished items)

- [x] Pause the game when a required DJ's tab closes and never comes back. Today the pause starts only when the player's browser reports that the share ended, so a closed tab leaves the game running without that DJ's audio. Use the session's presence or socket disconnect (with a short grace period for reloads) to mark the DJ's audio status as not shared and pause, and resume through the existing re-share and test flow.
  - Where: `GameSessionService` pause logic, the STOMP disconnect handling, `frontend/hooks/use-song-mesh.ts`.
  - Tests: backend test that a disconnected required DJ pauses the session after the grace period and a reconnect within it does not.
- [x] Notice a stopped share while the player is on another page. The share's track `ended` event is only reported from the session page, so a DJ who stops sharing elsewhere in the app is noticed only on return. Report the status from wherever the long-lived capture lives (the app shell), so the pause starts at once.
  - Tests: Vitest that the track ending outside the session page reports the not-shared status.
- [x] Keep a staged song list across a backend restart during the audio check. Start with songs and start custom stage their songs in memory, so a restart during the check loses them and the start falls back to the group's playlists. Persist the staged list with the group's audio check (migration) and clear it on start or cancel.
  - Tests: integration test that a staged list survives reloading the group from the database.
- [x] Regenerate the API client with orval against a running backend and replace the hand-written audio check and recheck candidate types; the generated output must match without behaviour changes.
- [x] Light mockup `AdminSongRecheckLight.dc.html` for the admin recheck page, registered in the canvas.
- [x] Recover missed events after a reconnect. On connect, `use-game-session-realtime.ts` invalidates only the session query and `use-group-realtime.ts` invalidates the group, so a player who was offline across a phase change can keep a stale guess state, DJ link-out, active membership, chat history, or results.
  - Where: `frontend/hooks/use-game-session-realtime.ts`, `frontend/hooks/use-group-realtime.ts`, `frontend/components/group-chat-overlay.tsx`, the session page.
  - Done when: every STOMP (re)connect refetches session, guess state, current round link-out, group, active membership, chat history, and results once the game is completed; a game that completed while offline sends the player to its results; a group removal that happened while offline shows the removed state.
  - Tests: Vitest for each refetch on reconnect (extend `use-game-session-realtime.test.ts`, add one for `use-group-realtime.ts`), and a Playwright case that drops and restores the socket across a phase change.
- [x] Stop `GET /api/playlists/{playlistId}/import-jobs/active` from logging a 404 in the browser console when no job is active. It currently answers 404 for "no active job" (`PlaylistImportJobController`). Return 204 No Content, update `SYSTEM_REFERENCE.md`, regenerate the client, adjust `frontend/lib/playlist-import-job.ts` callers and their tests, and append the contract change to `DECISIONS.md`.
- [x] Playwright coverage of the game screens. Extend the existing lobby and gameplay specs to the 8-member lobby, each lobby popup, round intro, betting, reveal, between rounds, and game over at 1366x768, 1440x900, and 1920x1080 and at 125% and 150% zoom, including a check that the round subtitle is never covered by the guessing card; compare screenshots side by side with the design artboards. The e2e suite does not run in CI, so run it locally and record the result in the PR.
  - Where: `frontend/e2e`.
  - Depends on: the audio check branch, since it changes the lobby and the first round.
- [x] Check in a real browser that attaching the song track at the start of the DJ's turn has no audible start-up delay, and pre-attach shortly before the song starts if there is one (`frontend/hooks/use-song-mesh.ts`)
- [x] Check the sound-bar canvas at several zoom levels in a real browser: `devicePixelRatio` handling, a static resting state without audio, and `prefers-reduced-motion` respected (`drawSoundBars` in `frontend/components/gameplay/game-pieces.tsx`)

## Story 7: Production hosting (finished items)

- [x] Restrict the new YouTube API key to the YouTube Data API; the exposed key is deleted
- [x] Load test core and AI: a repeatable script in `scripts/loadtest` that opens N concurrent games of 4 to 8 players (login, group, session, STOMP, placements and bets, voice and song signaling) and reports CPU, memory, WebSocket count and game-action latency; set the container resource limits from the result, and add an active-game admission limit in core with a tested busy response (HTTP 503 with a clear message when a session is started over the limit)
- [x] Compare the C1-only JIT setting against the default under the same load test and keep the one that meets the latency target; both Azure apps run one always-on replica. Depends on: the load test above
- [x] Verify Vercel root frontend, production branch main, domain, API origin, and shared auth cookies
- [x] Add HTTP liveness/readiness probes to both apps
- [x] Deployment smoke test script `scripts/smoke-test-production.sh` that checks the health endpoints, the HTTPS API, a WSS STOMP connect, and the protected-route `session_hint` redirect; run it against production and record the result. Its core-reaches-AI check no longer tests AI reachability, see the deferred audit task below
- [x] Plan the move to one Hetzner server: write the deployment (compose file, reverse proxy with TLS, secrets) into `docs/ARCHITECTURE.md` and `scripts`, rehearse it in isolation, and prepare DNS cutover and rollback. Owner: the Hetzner account and the cutover date
- [x] Owner: decide whether production deployments require GitHub environment reviewers

## Story 8: Production databases (finished items)

- [x] Inspect both production Flyway histories (core ends at V59 in the repo), core pgvector and indexes, and the analytics tables, and record any drift
- [x] Verify intended TLS URLs and service boundaries, including deployed AI access to core and no browser credentials or AI access to analytics
- [x] Measure the first request after Neon's idle suspend and change pool settings only if the wake time breaks a request
- [x] Owner: decide whether the songs in the development database enter production; if yes, an agent performs only an approved catalog-only import. Decided: no, production starts with a fresh catalog

## Release 2: Site basics (finished items)

- [x] Shared public footer for the landing, legal, credits, about and contact pages with links to Privacy, Terms, Copyright, Credits, About, Contact, and GitHub; replace the plain-text spans in `frontend/app/(marketing)/(landing)/page.tsx`. Tests: the links render and point to public routes.
- [x] Contact page `/contact` with the project mailbox, a link to GitHub issues, and how to report abuse or a wrong song year. Depends on: the Owner decision task in Release 1.
- [x] About page `/about`: what hittiguess is, how a round works in four sentences, that it is free, open source and has no ads or trackers, and who builds it. Tests: renders, linked from the footer.
- [x] 404 and error pages: `not-found.tsx`, `error.tsx` and `global-error.tsx` in `frontend/app`, styled with the design tokens in both themes, offering a way home or to login, with `global-error.tsx` reporting to Sentry. Tests: an unknown route shows the 404 page, a thrown render error shows the error page.
- [x] SEO metadata: `metadata` in the root layout (title template, description, `metadataBase` from the production URL, canonical URL, theme color) and per-page titles and descriptions for the landing and public pages; authenticated app routes and invite links are `noindex`. Currently no page exports metadata.
- [x] `sitemap.ts` and `robots.ts` in `frontend/app`: list the public pages, disallow the app routes, invite links and `/admin`, and point to the sitemap. Test the generated output.
- [x] Open Graph and Twitter share images: `opengraph-image` and `twitter-image` at 1200x630 with the logo and tagline, plus `openGraph` and `twitter` metadata; invite links get a generic preview. The brand assets are in `logo-export/` on the owner's machine (untracked); an agent without them asks the Owner to commit the needed files first. Depends on: the SEO metadata task.
- [x] Favicon and app icon set: `frontend/app` already has `icon.svg`, `favicon.ico` and `apple-icon.png`; add a web app manifest with 192 and 512 pixel icons (one maskable), `theme-color`, and check the icons in light and dark tab bars. Source files come from `logo-export/` as above.
- [x] Email content: verification and reset messages carry the product name, the contact address, a plain-text part, and a note that the message was triggered by a sign-up or reset request. Where: `backend/src/main/java/org/dariusturcu/backend/config/EmailConfig.java` and the email service. Test: the rendered message contains each part.

## Release 3: Security audit (finished items)

- [x] Endpoint authorization matrix: a generated test that walks every mapping in the Spring handler registry and asserts that each route outside the public allow-list in `SecurityConfig` answers 401 without a session, that every `/api/admin/**` route answers 403 for a normal user, and that the public allow-list is exactly the intended list; plus ownership tests (a user cannot read or change another user's playlists, groups, sessions, songs, exports or avatars by changing an id). Fix every gap. Where: `backend/src/test`, `SecurityConfig`, `AdminAccessGuard`, the services.
- [x] CSRF and cookie review: re-read the `ignoringRequestMatchers` list in `SecurityConfig` (refresh and password-reset are exempt), confirm each exempt route is safe without a token, confirm the production cookies are `Secure`, `HttpOnly` where possible, and `SameSite` as intended with the right domain, and add an integration test that a state-changing request without the token is rejected on a sample of routes.
- [x] CORS: production allowed origins are exactly the production frontend origins, no wildcard with credentials, and the preflight answer lists only the methods and headers used. Test the configured origin list against a foreign origin.
- [x] Rate limiting review: confirm the limiter keys on the real client address behind Azure's proxy (forwarded header handling and spoofing), and add or tighten limits for registration, login, password reset and verification mail sends, song submission and import, reports, chat messages, STOMP sends (chat, drag preview, signaling), and the avatar upload. Tests: each limit returns 429 after the threshold and recovers.
- [x] Auth and playlist access fixes: hide the invite code and member list from non-members of a public playlist, invite joins grant read and write only, verified email change through a pending address, case-insensitive email and username uniqueness, generic response for locked accounts, Google `email_verified` and duplicate-email handling, opt-in test-account seeding with a fail-closed `APP_ENV` in the container image. Tests: mapper, service, guard and seeder unit tests.
- [x] Input validation and injection: every request DTO has bean validation with length and format limits; the avatar upload checks type, size and dimensions; names and chat text are rendered as text only (search the frontend for raw HTML insertion); native SQL uses parameters; the URL and playlist import paths cannot be pointed at internal addresses. Add tests for the limits found missing.
  - Where: the request records under `backend/src/main/java/org/dariusturcu/backend/model`, the controllers that take them, `PixelArtImageController`, `YoutubeLinkParser`, `PlaylistExpansionService`, `SongMetadataService`, `SongService` and `SongRepository`, `GameSessionService` and `GuessMatcher`, `ai/app/metadata/sources/util.py`, the results print view in `frontend/app/(app)/sessions/[sessionId]/results/page.tsx`.
  - DTO limits: `@Valid` on every `@RequestBody` that has constraints; maximum lengths on emails, passwords, tokens, codes, links, names, song title and artist, report message and sources, guesses; size limits on every list of ids or links; `JoinPlaylistRequest` uses the same display name and avatar rules as `JoinGroupRequest`. The password minimum stays at 6.
  - STOMP payloads skip `@Valid`, so the guess length is enforced in `GameSessionService`, and `GuessMatcher` stops early when the lengths differ by more than the edit budget.
  - Catalog search: a keyword needs at least 2 characters and at most 200, `%`, `_` and the escape character match literally, and at most 50 songs come back.
  - Request size: a request body over 1 MB is refused with 413, multipart uploads are capped to match, and an oversized image upload answers 413 instead of 500.
  - Links: only `http` and `https` links on YouTube hosts are accepted, internal and private addresses are refused, in core and in the AI service.
  - Frontend: no `dangerouslySetInnerHTML` or `innerHTML`; the print view writes only escaped text.
  - Tests: DTO validation unit tests for every limit, image controller tests for type, size and emptiness, link parser tests for internal hosts, a filter test for the body limit, search tests for escaping and the result cap, a guess length test, AI util tests, and a frontend test for the escaping.
- [x] Secrets handling: scan the full git history with a secret scanner, rotate anything found, confirm `.env` files are untracked and `.env.example` holds placeholders, turn on GitHub secret scanning and push protection, and list every production secret with where it is stored and who can rotate it in `docs/DEV_SETUP.md`. Owner: perform the key rotations in the provider consoles.
- [x] Dependency vulnerability scans in CI and a clean first run: `npm audit` for the frontend, a Maven dependency check (OWASP dependency-check or the GitHub dependency graph) for core, and `uv` with `pip-audit` for the AI service; add `.github/dependabot.yml` for all three ecosystems and GitHub code scanning; fail the PR check on high or critical findings and fix or document every current one.
- [x] Triage the findings of the first CodeQL run and fix or document each high or critical one. Depends on: the first pull request to `main` that runs `.github/workflows/security-checks.yml`.
- [x] Security headers: the frontend sends a CSP, Referrer-Policy, `X-Content-Type-Options`, `Permissions-Policy` (microphone for the site only), `Cross-Origin-Opener-Policy` and, in production, `Strict-Transport-Security`. The static headers live in `frontend/lib/security-headers.ts` and `frontend/next.config.ts`. The proxy (`frontend/proxy.ts`) now sets a per-request `script-src` nonce with `'strict-dynamic'` and no `'unsafe-inline'`; `frontend/app/layout.tsx` reads the nonce and forces dynamic rendering. The API adds its own CSP, Referrer-Policy, Permissions-Policy, nosniff, frame denial and HSTS (`SecurityConfig`), skipping the strict CSP on Springdoc paths. Tests assert every header value (`SecurityHeadersTest`, `frontend/security-headers.test.ts`). The noise filter worklet and WebAssembly load under the new CSP. An online scanner run waits for a production deploy of this branch.
- [x] WebSocket security: subscription authorization, the SEND destination guard (a client SEND to `/topic`, `/queue` or `/user` is refused), allowed handshake origins and `UserSocketCloser` exist (`StompSubscriptionAuthorizationInterceptor`, `StompAuthenticationChannelInterceptor`, `WebSocketConfig`). STOMP message sizes, the send buffer and the send time are bounded by `websocket.transport.*` properties. Tests cover that the handshake rejects unauthenticated and foreign-origin connections and that a non-member cannot subscribe to or send on another group's or session's destinations.
- [x] Moderation of user content: chat messages, display names, group and playlist names, public playlists on Explore, and avatars can carry abuse. Add a report action for playlists, users and chat messages (songs already have reports: `SongReportController`, `AdminSongReportController`), an admin review queue for them, the ability for an admin to suspend an account or hide a public playlist, and per-player mute of chat. The policy (what is reported, the admin actions, the 7 day response time, and the contact route) is recorded in `DECISIONS.md` (2026-12-16, Moderation of user content).
  - [x] Content reports: report actions for public playlists, users (display names and avatars) and chat messages, an admin review queue, hiding a public playlist from Explore, deleting a reported chat message, and audit log entries for the admin actions. A group has no name of its own, so the names inside a group are the member display names that a user report covers.
  - [x] Account suspension: an admin suspends a reported account or guest from the content report queue and lifts the suspension there. A suspension blocks sign-in and token refresh, ends every session and socket, and goes to the audit log.
  - [x] Chat mute: a player mutes another player in lobby and game chat and can undo it, and an admin mutes an account's chat from the content report queue.
- [x] Admin hardening: require two-factor for admin accounts, add an audit log of admin actions (pipeline controls, merges, year changes, deletions, suspensions) with an admin view, and confirm the admin routes are not indexed or linked for normal users. The two-factor screens exist in `/settings`.
  - Grace-flow two-factor: an `ADMIN` account with `twoFactorEnabled=false` is refused every admin route with a dedicated 403 but can still reach `/auth/2fa/*` to enrol. Enforcement goes in `AdminAccessGuard.requireAdmin()`, the single chokepoint every admin controller calls.
  - Audit log: a new `admin_audit_log` table (Flyway after V66), an `AdminAuditLog` entity and repository, and an `AdminAuditService.record(...)` called from every admin write action, which stores the actor id and username, an action code, the target type and id, and the time. Logged actions: admission drain switch, catalog seeding enqueue, pipeline and queue pause/resume, run retry/discard/bump, retry-failed, batch cancel, pipeline enqueue and run-now, song recheck and rerun, song update (year change), proposal accept/dismiss and delete, song delete, song merge, report resolve/dismiss, and account suspend and unsuspend.
  - Admin view: a read-only `GET /api/admin/audit` paged endpoint and DTO, and a new `/admin/audit` frontend page with a nav item, showing the actor, action, target, and time newest first.
  - Admin routes not indexed or linked: `app/(app)/layout.tsx` already sets `robots: { index: false }`, `robots.ts` disallows `/admin*`, and the admin nav rail renders only for an admin. Confirm each and leave a test.
  - Where: core `security/AdminAccessGuard`, a new `security/AdminTwoFactorRequiredException`, `model/admin/AdminAuditLog`, `repository/AdminAuditLogRepository`, `service/AdminAuditService`, the admin controllers listed above, a new `controller/AdminAuditController` and `model/admin/AdminAuditLogDTO`, a Flyway migration; `frontend/app/(app)/admin/audit`, `lib/admin-navigation.ts`, the generated client.
  - Tests: unit tests that each admin write action writes one audit row; MockMvc that `GET /api/admin/audit` answers for an admin and 403 for a normal user; grace-flow tests that an admin without two-factor is refused an admin route, an admin with two-factor is allowed, and the `/auth/2fa/*` setup route stays reachable without two-factor; a frontend test for the audit page and one that the admin nav is hidden for a normal user.
- [x] Dynamic scan: run OWASP ZAP baseline against a staging or local full stack, triage the findings, and keep the report summary in the PR description. Depends on: the other tasks in this section.
  - Done: the passive baseline ran against a local production build of the frontend and against core, plus a safe-mode pass over the core OpenAPI description. The findings that needed a change are fixed: crawler and browser metadata files are served without a session, credential forms submit by POST, and the frontend no longer sends `X-Powered-By`.

## Release 4: Reliability and operations (finished items)

- [x] Log hygiene and retention: grep the logs of a full game for emails, tokens, cookies, IP addresses and chat text, remove or mask what appears, and set and document retention for application logs and traces. Test: a log-capture test on login, password reset and chat asserts none of those values is written.
  - Finding: core log statements today do not interpolate raw email, token, cookie or IP, and `ChatService` logs nothing; exception messages are generic. The AI service already masks credential query parameters (`ai/app/observability/redaction.py`). The gap is a central masking safety net on the core log encoder and an explicit log and trace retention period.
  - Add a reusable `LogRedactor` (core `observability/logging`) that masks email addresses, bearer and JWT-like tokens, `Cookie`/`Set-Cookie` header values, and IPv4 and IPv6 literals in a string. Apply it in `JsonLineEncoder` to the rendered message, every MDC value, and the exception text, before escaping, and in `RedactingLogRecordExporter` to the records sent over OTLP. Leave `requestId`, `traceId` and `spanId` untouched because they are opaque ids, not personal data.
  - Set and document retention: core and AI ship logs and traces to Grafana Cloud over OTLP, where the Loki log and Tempo trace retention periods apply, and Azure Log Analytics keeps 30 days at a 0.25 GB daily cap. State the periods in `docs/ARCHITECTURE.md` and note the core masking beside the existing AI note.
  - Where: core `observability/logging/LogRedactor`, `observability/logging/JsonLineEncoder`, `observability/logging/RedactingLogRecordExporter`, `observability/logging/LogExportRedactionConfig`, `docs/ARCHITECTURE.md`.
  - Tests: a `LogRedactor` unit test for each pattern and for safe text that must survive; a `JsonLineEncoder` log-capture test that a login, password reset and chat log event carrying an email, token, cookie and IP comes out masked, and that an ordinary message and the correlation ids are unchanged.
- [x] LLM and third-party spend limits: the pipeline tracks LLM cost but has no ceiling. Add configurable daily and monthly cost ceilings in core that pause the LLM stages and raise the dashboard banner when reached, with tests; document the YouTube, Resend, Cloudflare TURN and Neon plan limits and what happens at each. Owner: set hard monthly caps in the DeepInfra, OpenAI, Cloudflare and Resend consoles.
  - `ApiUsageService` already computes today's and the month's estimated LLM cost from `ApiUsageRecord` rows. Add a `LlmSpendGuard` with configurable daily and monthly USD ceilings (`usage.llm.daily-cost-limit-usd`, `usage.llm.monthly-cost-limit-usd`; `0` or unset means no limit; a negative value fails startup). It reports whether either ceiling is reached and which one.
  - Gate the paid LLM stage: `PipelineStageWorker.drain()` leases no new `LLM_RECONCILIATION` job while a ceiling is reached, mirroring the existing YouTube-reserve gate on `YOUTUBE_METADATA`. The free metadata stages keep running, so a run stalls at reconciliation and resumes when the next day or month opens or the ceiling is raised.
  - Surface it to admins: add `llmSpendPaused` and the reached ceiling to `AdminUsageDTO` (so the dashboard carries it), and show a banner on the admin dashboard page.
  - Document the external plan limits and the behaviour at each: YouTube Data API daily quota, Resend send limits, Cloudflare TURN, and the Neon plan, in `docs/ARCHITECTURE.md`; name the two config keys in `docs/DEV_SETUP.md`.
  - Where: core `service/LlmSpendGuard`, `service/ApiUsageService`, `pipeline/PipelineStageWorker`, `model/usage/AdminUsageDTO`, the dashboard assembly; `frontend/app/(app)/admin` dashboard page and its presentation; `docs/ARCHITECTURE.md`, `docs/DEV_SETUP.md`.
  - Tests: a `LlmSpendGuard` unit test (daily reached, monthly reached, below both, zero or unset means no limit); a `PipelineStageWorker` test that a reached ceiling leases no `LLM_RECONCILIATION` job and still runs another stage; a config validation test that a negative ceiling fails startup; a frontend test for the banner.
- [x] Signup spike safeguards: confirm what happens when many accounts register at once (email send limits, database connections on the Neon plan, single-replica core) and add a switch that turns registration into a waitlist message without a deploy. The Story 7 load test is done.
  - Registration (`POST /auth/register`) is already rate-limited per client address by `RateLimitingFilter`, and verification email sends are rate-limited too. The spike pressure points are the Resend send-rate limit, the HikariCP connection pool against the Neon plan, and single-replica core CPU. Document these and the behaviour at each in `docs/ARCHITECTURE.md`.
  - Add a `RegistrationGate` with an in-memory waitlist switch (default `registration.waitlist-enabled`, default false), mirroring `GameSessionAdmissionGuard`. `AuthController.register()` checks it first and answers 503 with a waitlist message, creating no account, while the switch is on.
  - Admin toggle without a deploy: `AdminRegistrationController` (`GET`/`PUT /api/admin/registration`) with a status DTO and a request DTO, admin-only through `AdminAccessGuard`, recorded through `AdminAuditService` (new action `REGISTRATION_WAITLIST_SET`). Mirrors `AdminAdmissionController`.
  - The register page surfaces the server's waitlist message to the user.
  - Where: core `service/RegistrationGate`, `controller/AuthController`, a new `controller/AdminRegistrationController` with `model/admin/RegistrationStatusDTO` and `RegistrationWaitlistRequest`, `model/admin/AdminAuditAction`; `docs/ARCHITECTURE.md`, `docs/DEV_SETUP.md`.
  - Tests: a `RegistrationGate` unit test; an `AuthController` test that registration is refused with the waitlist message and no account is created while the switch is on, and works while off; an admin toggle MockMvc test (admin vs non-admin, and one audit row); a config-default test; a frontend test that the register page shows the waitlist message.
- [x] Owner: decide whether a public status page is wanted; if yes, an agent wires it to the uptime checks. Decided: no public status page

## Release 5: Product polish (finished items)

- [x] Owner: decide the mobile scope for launch. Recorded in `DECISIONS.md` (2026-12-14): playing in the remote mode is desktop only, everything else works on phones.
- [x] Show a notice on phone-sized screens before a remote mode game starts (including on the group invite join page), with the supported browsers, and record the phone scope in `GAME_DESIGN.md`. The phone game screens are story 58 and story 59. Tests: the notice shows at 390 px and not at 1440 px.
  - Remote mode is the current online mode, and its DJ and audio-share flow needs a desktop Chromium or Edge browser, so a phone cannot play it. Add a `PhoneRemoteNotice` component that is hidden at and above the desktop breakpoint and shown below it, with text that remote play needs a desktop browser and names the supported browsers from `GAME_DESIGN.md`. It reuses the existing warning note style. The dismissible browser-support note is a separate Release 5 task.
  - Render the notice on the lobby (`frontend/app/(app)/groups/[groupId]/page.tsx`) and on the group invite join page (`frontend/app/(join)/groups/join/[inviteCode]/page.tsx`). Record the phone-scope sentence in `docs/GAME_DESIGN.md`.
  - Where: core none; `frontend/components/phone-remote-notice.tsx`, the lobby and group join pages, `docs/GAME_DESIGN.md`.
  - Tests: a Vitest that the component carries the phone-only responsive classes and the supported-browser text; a Playwright viewport check that the notice is visible at 390 px and not at 1440 px on the lobby.
- [x] Onboarding: a "How to play" screen reachable from the landing page and the lobby that explains a round, tokens and betting, the DJ role and the audio check, plus a first-run prompt for new accounts that opens it once. Needs a mockup and copy in `FRONTEND_CONTENT.md` first. Tests: the prompt appears once per account and can be dismissed.
- [x] Empty, loading, and error states: audit every list and page (playlists, explore, search, history, groups, import, admin) for all three states using `phantom-empty-state` and the shared alert style, and fix those missing. Tests: each page renders its empty and error state.
- [x] Performance budget: record Lighthouse results for the landing page and lobby on a throttled mobile profile and desktop, set targets (landing LCP under 2.5 s, no layout shift, a JavaScript budget per route), lazy-load the noise filter WebAssembly and Sentry replay code if not already lazy-loaded, and add a bundle-size check to the frontend CI build. Tests: the CI check fails when a budget is exceeded.
- [x] Browser support notice: detect unsupported browsers for voice and screen share (Safari, Firefox, phones) and show the same kind of dismissible note the audio warning uses on sign-up and the lobby, with the supported list from `GAME_DESIGN.md`. Depends on: the mobile decision.

## Release 6: Launch (finished items)

- [x] Owner: confirm the public domain redirect (`https://www.hittiguess.com` redirects to `https://hittiguess.com`)
- [x] Landing page copy and structure: hero, how it works in three steps, screenshots, a short FAQ (free, ads, accounts, supported browsers, where the music plays), and calls to action to register, matching the design board. Mobile layout is already in scope for this page. Needs copy in `FRONTEND_CONTENT.md` first. Depends on: the onboarding and mobile tasks.
  - Done: the landing page keeps its look and adds a three step section with screenshots and a five question FAQ. The copy is in `FRONTEND_CONTENT.md`.
- [x] Privacy-friendly analytics: no external analytics script or third-party account is added at launch (owner decision 2026-12-16). Internal first-party analytics stays in scope.
- [x] Marketing assets in a `docs/launch` folder or the owner's own storage: screenshots at 1440x900 in both themes (lobby, round, reveal, results), a 30 to 60 second demo video script and shot list, and the logo kit from `logo-export/`. Owner: record and edit the video. Depends on: the desktop and mobile landing visual pass, which is done.
  - Done: the screenshots, `demo-video.md` and `logo-kit` are in `docs/launch`. The owner records the video.

## Task list regrouped, 2026-12-30

The task list is sorted by who can act and when. The texts below left it unchanged.

### Tasks removed from the list

The production deploy of the room game happened, and the alerts line only pointed to the alert task of Release 4. The two component tasks were written before the redesign shipped. The redesign set its own sizes, colors and shared parts, so a rewrite of every page would change approved screens.

- Owner: give the go-ahead for a production deploy once the room game is verified
- Add production alerts and an uptime check through the matching Release 4 task
- Define design tokens. Set the type sizes (`12px` minimum for UI text, `16px` mobile input floor, `16px` body copy in `rem`), unitless `line-height` scale (`1.15-1.2` display headings, `1.4+` wrapping text), descending heading sizes (`h1` > `h2` > `h3`), `em` letter spacing, `60ch-75ch` prose measure, `tabular-nums` on timers, counters, and tables, and true `--font-mono`. Resolve `kanit` font usage (drop unused or wire intentionally) and avoid synthetic bold or italic on Bungee and Space Grotesk. Set 4 px spacing steps, three radii, two shadows, three breakpoints, AA contrast in both themes (including placeholders, footer text, and light-theme buttons), and `--ease-out` / `--ease-drawer` motion tokens (Story 58)
  - Where: `frontend/app/globals.css`, `frontend/app/layout.tsx`, `docs/FRONTEND_IMPLEMENTATION_GUIDE.md`.
  - Depends on: the batch 1 approval.
  - Tests: a contrast test for every text and background token pair, plus CSS token checks.
- Build one shared set of components: Button (wrapping when width-constrained, no `whitespace-nowrap` overflow), Input with visible `:focus-visible` ring and forced-colors `outline-transparent` fallback, Card (`minmax(0, 1fr)` header), Tabs, Dialog/Sheet/Popover/Menu (`inert`, focus trap/return, Escape, trigger `transform-origin`), PageHeader, PageContainer, EmptyState, ListRow, and shared `api-error.ts` and `download.ts`. Keep targets at least 24 px (`44 px` for touch), give icon-only controls `aria-label`, provide full-text fallbacks on truncated values, keep animations GPU-only and under `300 ms` (no `transition-all`, no `width`/`height`/`left`/`top` transitions, honor `prefers-reduced-motion` including `tw-animate-css`), and use logical CSS properties for spacing (Story 58)
  - Where: `frontend/components/ui` (replacing legacy `components/shadcn/*` wrappers), `frontend/lib/`.
  - Depends on: the design tokens task.
  - Tests: Vitest per component for variants, focus, accessible names, Escape, and reduced motion.

### Section texts

**Playtest list, December 2026 (first priority)**

The owner tested with family and friends and set this order. The goal is an app that new players understand without help at the New Year's Eve party on 2026-12-31. Each problem below was checked against the code or reproduced locally on 2026-12-29. Items marked `Mockup first` need an approved mockup before any build. The comparison of every screen with its mockup is dropped, except for the enter code screen.

**Playtest list, December 2026 (first priority): Song years, small fixes only**

The pipeline keeps its design. In the import of 2026-12-27, MusicBrainz refused 667 of 932 requests and 35 of 127 quick year lookups failed.

**Playtest list, December 2026 (first priority): Found by the design, layout and accessibility reviews**

Three report-only reviews ran on 2026-12-29. Items marked `(code)` were read in the code and not seen happening.

**Playable in-room game (priority 1)**

Goal: a playable in-room game by about 2026-12-21. Every player uses their own phone or laptop, and one device shows the TV. Work this section before any redesign batch, audit fix or release task. The decisions are in `DECISIONS.md` (2026-12-18): the DJ never bets, in remote and in room mode, and the host's device is the TV. The ordered plan for all agents is in the local `.handoff/PRIORITIES.md`. A phone test of room mode on 2026-12-18 (PR 498, four players, one full game) found the failures below. Evidence is in the local `.handoff/verify/evidence/20261218-room-mode-phone`. The room mode test scripts are in the local `.handoff/verify/room-mode-scripts`. New branches stack on `feature/room-play-mode` (PR 498).

**Audit fixes: bugs, security, uptime and cost**

Findings of the December 2026 release audit. The IDs point into the local, untracked `.handoff/audit/` folder: `S-` is `security.md`, `A-` is `architecture.md`, `F` is `frontend.md`, and "audit UI" is `ui.md`. Security tasks carry only the ID. `core/` paths are under `backend/src/main/java/org/dariusturcu/backend/`.

**Story 58: UI rebuild**

Redesign the whole app. The game screens (lobby, gameplay, betting, reveal and results) come first. Every other screen follows in the redesign batches below, each as mockups, owner approval, then the build with tests. The landing page keeps its look and gets improvements only (`DECISIONS.md`, 2026-12-17). The approved mockups are the `Rebuild*Dark` files in `docs/design/source`, listed in `FRONTEND_IMPLEMENTATION_GUIDE.md` under "Story 58 game screen mockups". Dark theme comes first and the light theme must keep working. Reduced motion stops or replaces every new animation. The logo, colors, fonts and flat offset shadow stay. Remote mode play stays desktop only. The controller screens are story 59. Screen details from the audit are in the local `.handoff/audit/ui.md`. Split the large page files as each screen is rebuilt (A-M11). Each batch is one pull request, cut from the previous batch.

**Story 59: Semi-remote play mode**

One room: the device that starts the lobby is the TV and shows the timeline. Every other member joins by the 4-letter code on any device and uses a controller screen. The DJ is a player who plays the music on YouTube (`DECISIONS.md`, 2026-12-18).

**Story 7: Production hosting**

Azure Container Apps hosts core and AI in one EU environment. Vercel hosts the frontend. Core stays single-replica because game and STOMP state are process-local. The whole-deployment ceiling is $20/month. The Azure subscription moved from the free trial to pay-as-you-go on 2026-11-06 after the trial subscription was disabled and both apps stopped; they recovered and the production smoke test passes.

**Story 8: Production databases**

Both Neon projects are provisioned. Core owns schema migrations; AI connects only to the transactional database.

**Release 3: Security audit**

Existing protections to build on: JWT cookie authentication (`JwtAuthenticationFilter`), CSRF tokens with a double-submit cookie, per-endpoint rate limit buckets (`RateLimitingFilter`), `AdminAccessGuard`, STOMP channel, subscription and SEND-destination interceptors, the frontend security headers in `frontend/next.config.ts`, and production start-up guards. The tasks below check each one, add what is missing, and leave a test behind.

**Release 4: Reliability and operations**

Story 7 holds the cost alerts and the cost-control test; the load test, admission limit, metrics and delivery checks are built. The tasks below add what a public launch needs on top of them.

**Story 60: Native mobile apps, after the public launch**

Native apps are an option instead of Flutter (`DECISIONS.md`, 2026-12-14).

**Story 34: Usage analytics, definition required**

Core participant history/statistics and analytics difficulty research already exist. Raw analytics retention is 365 days. This story covers internal usage and abuse visibility with no third-party trackers.

**Deferred work**

Genre enrichment and automatic Topic-upload upgrades are dropped. Pattern-based user moderation remains an unscoped future idea after usage/abuse data exists.

### Roadmap order before 2026-12-30

1. Audit fixes: serious bugs, security, uptime, and cost.
2. UI rebuild (story 58): shared game card, gameplay, betting and reveal, lobby, results, then every user-facing screen in redesign batches 1 to 5 in [TASKS.md](TASKS.md). The light theme maps color for color from the dark theme and needs no mockups.
3. Semi-remote play mode (story 59), also called in-room play or party mode.
4. Catalog accuracy (story 55): production recheck and acceptance of proposed years, merging the known duplicate songs, and uniqueness constraints.
5. Production operations (stories 7, 8): cost alerts and shutdown, Neon backups and restore, and the owner's two-window and TURN checks.
6. Release 1 to 5 (story 56): legal basics and compliance work, site basics, security audit (input validation, secrets, scanning, remaining security headers and WebSocket items, moderation, admin hardening, ZAP scan), reliability and operations, and product polish.
7. Last: the admin screen rebuild (redesign batch 6) and the legal pages (privacy policy and terms rewrites, their approval, the published pages and the sign-up consent). The five current admin rail links stay reachable until then.
8. Release 6: launch tasks. The legal rewrites use the owner decisions recorded 2026-12-16.

Items under "Deferred from the Nov 2026 audit" in [TASKS.md](TASKS.md) run alongside Release 3 and Release 4.

## Ready now (finished items)

- [x] TV mode. Mockup approved on 2026-12-29
  - Facts: a display-only view exists at `/sessions/{sessionId}/tv`, and the device chosen as the TV opens it. Room play works with no TV by default. A settings toggle turns TV mode on, the host picks which joined player is the TV, and that screen does not play. It shows what players see, with more information.
  - Sizes: the timeline uses one, two or three rows and the largest card that fits, up to 20 cards plus the hidden card, and the same with the betting spots. The player list uses two rows from 9 to 16 players. Many correct guesses show as pictures at the reveal. The end uses the shared places of the results task.
  - State: built, with integration tests, Vitest and pictures from mocked games at 960x540 to 3840x2160. Two local games with a real TV browser, a DJ, a player and a real phone browser passed on 2026-12-30, from the lobby to the shared first place.
- [x] Account menu for guests
  - Facts: a guest sees Settings, which sends the guest back to the lobby, and empty statistics.
  - Do: hide both for guests. Tests: Vitest for a guest and an account.
- [x] Android Back button and pop-ups
  - Facts: with a pop-up or the account menu open in the lobby, the Back button of Android leaves the lobby and the pop-up stays open. After a game it shows the old results behind the pop-up.
  - Do: Back closes the open pop-up or menu first. A second Back leaves the page.
  - Tests: Vitest for one and two Back steps, and a check in Chrome in the Android emulator.
- [x] Phone problems found in full games on an iPhone and an Android phone (2026-12-30)
  - The card that waits was missing for a player who opened the game late or reloaded. It now shows, except in the `compact` layout, which has no room for it.
  - The menu of the game screens, the lobby settings and the song choice now close with a slide down.
  - Tests: Vitest for each point, and the same screens in Chrome on the Android emulator.

## Tasks dropped on 2026-12-30

These tasks were open when they were dropped. The reason is in `DECISIONS.md`, 2026-12-30.

- Owner: after launch, decide the platforms and toolkit for native apps. The Flutter app in `mobile/` is approved for removal (A-L4) (Story 60)
- Give native clients token responses and refresh by body or header, and skip CSRF only for requests that authenticate by header alone (Story 60)
  - Where: core `controller/AuthController`, `config/SecurityConfig`.
  - Depends on: the per device refresh token task (A-M7).
  - Tests: both client types, and that a cookie request without a CSRF token is still refused.
- Add stable error codes, an API version and a minimum app version (Story 60)
  - Where: core error handling and controllers, `docs/SYSTEM_REFERENCE.md`.
  - Tests: contract tests for the codes and the version answer.
- Owner: create the store and push accounts, and decide on Google and Apple sign-in for the apps (Story 60)
- Add ID token sign-in and push notifications, then build the first app screens (join, controller, playlists, add song) (Story 60)
  - Where: core `security`, a new app folder.
  - Depends on: the Owner tasks in this section, the token task and the error code task.
  - Tests: sign-in and notification integration tests and the app's own tests.
- Story 30: after enough real research data exists, train personalized difficulty, schedule retraining, and monitor against the shipped aggregate baseline; test held-out predictions and retraining/staleness detection
- Story 41: tune source-match confidence using real submissions and route uncertain cases to manual review without rejecting niche tracks; define classifier/review tests with the approved thresholds

## Superseded decisions, 2026-12-30

## 2026-10-10 | Azure runs the backend during the free trial, then Hetzner

Decision: keep the backend on Azure Container Apps with scale-to-zero during the free trial (~3 weeks from 2026-10-10), then move to one fixed-price Hetzner server. Vercel and Neon stay unchanged.

Why: Azure scale-to-zero cold starts average ~35 seconds (C1-only JIT saved under 1 second on 1 vCPU), and an always-on Azure replica exceeds budget once trial credits end, unlike fixed monthly Hetzner pricing.

## 2026-10-31 | Hetzner single-server deployment specification, Caddy reverse proxy, and cutover plan

Decision: define the post-trial move from Azure Container Apps to one Hetzner CPX31 server (4 vCPU, 8 GiB RAM, Germany, €13.60/month). `scripts/hetzner/docker-compose.yml` packages Caddy 2.9, Core, AI, and Grafana Alloy. Caddy handles Let's Encrypt TLS on ports 80 and 443, proxies API and WebSockets to Core over `internal_network`, returns HTTP 403 on `/actuator/prometheus`, and exposes `/caddy-health`. Core and AI publish no host ports; Alloy scrapes both and remote-writes to Grafana Cloud. `scripts/hetzner/.env.hetzner.example`, `scripts/hetzner/rehearse_isolation.py`, and `scripts/test_hetzner_deployment.py` document secrets and validate config; `docs/ARCHITECTURE.md` covers 60-second TTL DNS cutover and rollback.

Why: consolidates hosting onto a fixed-price server well under the $20/month ceiling with rehearsed cutover and fast DNS rollback.

## 2026-12-16 | Production secrets inventory and Hetzner env ignore rule

Decision: `.gitignore` ignores `scripts/hetzner/.env.hetzner` beside the other `.env` files. The production secrets inventory in `DEV_SETUP.md` records each Azure Container Apps secret, its provider source, and the owner as the only rotator. The repository tracks only `.env.example` files with local defaults and placeholders. GitHub secret scanning and push protection stay enabled.

Why: the Hetzner deploy script reads a local `.env.hetzner` file that the root `.env` pattern did not match. The full-history scan found no leaked secrets, and the inventory gives each secret a single owner and rotation path.

## 2026-12-16 | Native apps: remove the Flutter app; choose platforms after launch

Decision: the Flutter app in `mobile/` is removed. The native platforms and toolkit are chosen after the public launch.

Why: the Flutter app embeds a YouTube player, and native apps run after launch.

## 2026-09 | Flutter kept, held to the same DJ-model rule as the web app

Decision: keep the Flutter app rather than dropping or repurposing it. It obeys the same DJ-model rule: no embedded or hidden YouTube player, with playback only in the real YouTube app.

Why: resolves the open status of the deprioritized Flutter app and applies playback compliance immediately.

## Ready now (finished items)

- [x] Small fixes from the final audit of 2026-12-30, with the look unchanged
  - Do: call the owner of a lobby `host` in every text a player reads, and call a session a `game`. `Admin` stays for site administrators and playlist owners. A press on `Saved` in Explore removes the playlist again. The name field of the sign-up form no longer asks the browser for the full name.
  - Do: the browser tests with fixtures take the address from `PLAYWRIGHT_BASE_URL`.
  - Tests: Vitest for the Saved button and the host label; the fixture specs on another port; a full game with `browsers-game.mjs`.

## Ready now (finished items)

- [x] Approved visual fixes from the final audit of 2026-12-30
  - Do: longer names in the betting and reveal pills on phones, `Connection lost. Reconnecting.` under the round title in a game, larger years in the small own timeline, darker betting spots on the light theme, and both buttons of the playlists page inside the screen below 384px.
  - Do: bet lines stand on the card edges, and the cards do not move apart for betting.
  - Do: the tick of `Remember me` on the login page stands out from its box when it is on.
  - Tests: Vitest for the message in and outside a game; `bet-lines.spec.ts` on a phone, a tablet and two computers; `login-checkbox.spec.ts` in both themes; `browsers-game.mjs`.

## Ready now (finished items)

- [x] Test the app by hand on the virtual phones and fix what is found.
  - Do: Chrome and Firefox on the Android emulator, Safari on the iPhone simulator. Cover accounts, joining, the lobby, full games as guesser, DJ and bettor, lost connections, the other pages, landscape, large text and both themes.
  - Do: the Back button of Android closes the player list, the volume control and the chat in a game.
  - Do: the two password boxes on the sign-up page stay in line when one shows an error.
  - Do: Artist, Title and the chat stay fully above the keyboard, and the page is drawn again after the keyboard closes in Firefox on Android.
  - Do: the waiting card shows its whole shadow in Safari.
  - Do: the invite page shows no log in button to a signed-in player. The bar that leads back to a game counts "1 token" and shows the time as a clock.
  - Tests: unit tests for Back in the three panels, the keyboard, the invite page and the return bar; `register-fields.spec.ts` for the password boxes; the checks of the skills `test-on-android` and `test-on-iphone`.

## Archived decisions, 2026-12-30

Later entries in [DECISIONS.md](DECISIONS.md) replace these.

### 2026-09 | DJ controls the round's flow, reveal is the DJ's alone

Decision: only the DJ controls round flow (pause, play, close YouTube tab/app, end turn, reveal). This supersedes the 2026-07 rule allowing any player to reveal; reveal stays manual after the betting window closes. For remote sessions, WebRTC tab or system audio sharing starts only when the DJ clicks "Open YouTube Link", paired with an explicit broadcast warning. The active player's audio stream stops as soon as they lock in a guess.

Why: giving one player playback and reveal control sets clear round pacing, and the warning informs the player before broadcasting browser audio.

### 2026-09 | Story 20 greenlit: the validated metadata pipeline is built into production

Decision: move the spike's two-tier pipeline and models (`gpt-5-nano` for reconciliation, `DeepSeek-V4-Flash` for Wikipedia extraction) from `ai/spikes/` into the production AI microservice. Story 20's remaining work is adding a DeepInfra OpenAI-compatible client adapted from `ai/spikes/openai_compatible_spike.py` (`openai_client.py` already calls `gpt-5-nano`).

Why: the spike scored 99% on the patient tier and 90% on the fast tier across 70 songs. Quantized local llama.cpp scored too low, so production uses the cheapest hosted models that passed the bar.

### 2026-09 | SongTag replaced by a genre field, reading the settled design mockups back into the backend

Decision: drop `SongTag` (`PLAYLIST`/`SPECIAL`/`ANIME`), the `song_tags` table, and `GET /api/enums/tags` without backfill. Add a nullable `genre` string on `Song`, populated by the metadata pipeline and absent from `CreateSongRequest` and `UpdateSongRequest` like `confidence` and `metadataRaw`.

Redraw `CardGenerator` to match `docs/design/source/CardOptions.dc.html`: flat single-color card, rounded corners, thick border, hard offset shadow, and artist/year/title only (no tag triangle, country flag, or playlist-color read). Card and QR export endpoints accept `PaperSize` (`A4` or `Letter`, default `A4`), sizing the grid from real dimensions at 300 DPI.

Why: `SongDetailLight.dc.html` shows one pipeline-derived genre chip instead of tags, and `CardOptions.dc.html` defines the card face. Frontend genre and print-settings UI wait for story 28.

### 2026-09 | Betting is positional, not a blind right-or-wrong flag

Decision: a bet stakes a chosen insertion index on the bettor's timeline, validated like active-player placement. `RoundRepository.tryAcceptBet` saves `bettor_player_id`, `bet_placed_at`, and `bet_position` in one atomic `UPDATE`. A bet wins only if the active player was wrong and `isPlacementCorrect` passes on the bettor's timeline; wrong bets discard the card. Winning bets award the card only, never a bonus token.

Why: `GAME_DESIGN.md` and initial story 10 omitted positional betting shown in mockups, and the "+1 token" mockup label was confirmed wrong.

### 2026-09 | Story 30 session starts: preview-then-confirm generation, staged pools, admin-only

Decision: Difficulty-Based starts split into preview (`POST /api/groups/{groupId}/session/generate`) and confirm (`POST .../start-with-songs`), alongside Custom mode (`POST .../start-custom` taking playlist ID or pasted link). All three are group-admin-only. Previews return identity and release facts without `youtubeId`. Confirmed or custom song IDs stage in memory by `groupId` (`PendingSessionSongPool`, like `SessionResultsStore`) and are consumed once on group lock and start broadcast, or discarded on failure. Pasted links skip uncatalogued videos and reject zero-match links as a conflict. International-scope cutoff is 5 sitelinks initially.

Why: previewing lets admins review generated sets, revalidating IDs prevents stale starts, and discarding failed pools prevents leaks across attempts.

### 2026-10-16 | Core stage workers use a disabled cutover flag and V41 executes embeddings

Decision: Core leases metadata stage jobs and calls AI internal stage endpoints (superseding AI workers leasing Core jobs). A locked stage control row allows one in-progress job per stage initially; idle workers poll cheaply and pace deferrals reschedule without spending attempts. User patient rechecks run in the user lane and promote matching backfill runs; backfill YouTube leases stop below a configurable 1,500-unit reserve while user jobs bypass it.

`PIPELINE_STAGES_ENABLED` defaults to off (preserving existing drains; enabling it disables scheduled/manual drains). Song persistence and run completion commit together, retrying save errors on the last stage. `V41` continues executing embeddings, so runs finish on song save without separate embedding jobs.

### 2026-12-26 | The earlier game screen layout is back

Decision: the game screen uses the layout it had before the 2026-12-26 game screen change, with floating guess toasts. The DJ screen still shows no song card. This replaces the layout part of "Game screen on phone and desktop (2026-12-26)".

Why: the owner judged the changed screens worse. A further layout change needs an approved mockup first.

## Task list, story states and work order before the cleanup of 2026-12-30

The texts below are the full wording of the files on that day. The work that is still open is in [TASKS.md](TASKS.md), in fewer words. Finished and dropped items are in the decision of 2026-12-30 in [DECISIONS.md](DECISIONS.md).

#### Ready now

An agent can do these today, in this order. Each needs no answer from the owner.

- [ ] Update the browser tests that expect older screens
  - State: they run on every port now. Tests in `gameplay-voice-and-away-feedback`, `playlist-library-and-lobby`, `session-exit-rejoin-fixes`, `viewport-sweep`, `game-timeline` and `reconnect-recovery` fail. Examples: a player who leaves a game now lands on `/play`, and the difficulty is no longer in the game header.
  - Do: compare each failed step with `FRONTEND_CONTENT.md`, then change the test, or fix the app when the test is right.
  - Tests: the six files pass.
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
- [ ] Remove the Flutter app, which embeds a YouTube player (A-L4)
  - Where: `mobile/`, `AGENTS.md` stack list, `docs`.
  - Tests: CI passes with no reference to the folder.

#### Needs a short answer from the owner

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

#### Owner: accounts and consoles

Only the owner can do these, because they need an account, a secret or a payment.

- [ ] Owner: set `TOTP_ENCRYPTION_KEY` in production and keep `JWT_SECRET` unchanged until the next start has moved the stored secrets (see `docs/DEV_SETUP.md`)
- [ ] Owner: do the manual steps of finding S-H2, details in the local report
  - Depends on: the S-H2 task.
- [ ] Owner: create the Sentry project for the website and set its values in Vercel. Until then errors on players' phones are not recorded. Then an agent runs the error tracking task in Release 4
- [ ] Owner: check the database plan and compute use in the database console, and read the hosting bill (A-B1, A-H1). The backend stays on Azure
- [ ] Owner: email deliverability for the sending domain used by Resend (verification and password reset mail): publish SPF, DKIM and a DMARC policy at the DNS provider, then send test mail to Gmail, Outlook and iCloud accounts and confirm it lands in the inbox (Release 2)
- [ ] Owner: after the first run of `security-checks.yml`, make its jobs and the code scanning results check required for `main` in the branch protection settings (Release 3)
- [ ] Owner: turn on Dependabot alerts and Dependabot security updates in the repository settings, so a fix for a new advisory arrives as a pull request (Release 3)
- [ ] Owner: configure Neon storage and compute notifications. Then document the backup export (point-in-time restore window, a scheduled logical dump) in `docs/DEV_SETUP.md` and rehearse restoring both databases into an isolated project; this is the restore test the Release 3 sign-off refers to (Story 8)
- [ ] Owner: add Azure cost anomaly alerts and a $12 shutdown Action Group that stops both Container Apps; the Log Analytics daily cap (0.25 GB, 30-day retention) and the $20 budget with email alerts are in place. An agent can write the script in `scripts/azure` once the Owner confirms what the action group does (Story 7)

#### Owner: production data

These change the live song catalog.

- [ ] Owner: after the deploy, queue the songs again that failed at the reconcile stage
- [ ] Owner: run the whole-catalog recheck in production (the recheck page is at `/admin/songs/recheck`), then bulk accept the proposals that are correct and fix the remaining wrong years from the year audit by hand in the song drawer (Story 55)
- [ ] Owner: merge the 12 known duplicate song pairs in production with `POST /api/admin/songs/{keepId}/merge/{dropId}` (the endpoint exists; the duplicate list is in the admin catalog) (Story 55)
- [ ] Owner: run the per-tier eligible-song count query from PR 318 against the production database and confirm each tier holds enough verified songs (`sitelinks >= 5`) for the game sizes players use; if a tier is short, import more songs (Story 55)

#### Owner: checks on real devices and in production

- [ ] Owner: play a real two-device test on real phones. Not covered by the scripts: the real iOS or Android keyboard, a real YouTube open in the app and in YouTube Music, several devices on one network, and the 90 second skip of a disconnected player. Confirm that moving the DJ role to another player when the DJ leaves the game is wanted
- [ ] Owner: two real Chrome windows with system audio, one DJ and one listener who never joined voice, over the course of a whole game, and report the result; an attempt from Firefox and Safari confirms they are shown the cannot-share warning (Story 57)
- [ ] Owner: Cloudflare TURN check. Both credentials are set on core; connect two devices on different networks with forced relay and confirm voice and the song stream still arrive. Add backend integration coverage if the HTTP-boundary tests leave gaps. (Story 57)
- [ ] Owner: confirm password-reset email arrives in production from the real sender domain (Google login, signup, verification, login, and the Resend domain and sender are working) (Story 7)
- [ ] Owner: production two-device acceptance of login, import, a full game, reconnect, voice, DJ audio, and results; do it after the audio check merges (Story 7)
- [ ] Owner: after the keep-awake deploy, confirm on production with core at 0 minimum replicas that a queue of about 100 songs finishes with no page open, and that core scales back to 0 afterwards (Story 7)

#### Blocked by a task above

Each starts after the task that it names. Alerts and error tracking wait for the Sentry project.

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
- [ ] Rollback plan in `docs/RUNBOOK.md`: how to return core and AI to the previous Azure Container Apps revision, how to promote the previous Vercel deployment, why Flyway migrations are forward-only and the rule that a migration shipped in the launch release must be backward compatible with the previous app version, a database backup taken immediately before launch, and who decides to roll back. Rehearse the backend and frontend rollback once in the isolated environment. (Release 6)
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

#### Deferred

No work starts here before the named moment.

- [ ] Remove the `GHSA-j78m-9g88-c867` exception: upgrade `jjwt` to a fixed release, delete the entry in `backend/osv-scanner.toml` and run the security checks. If no fixed release exists by 2027-02-01, confirm that core still has no decryption key and move the expiry date. (Release 3)
- [ ] Owner: after launch, review the feedback channel and the issue templates in `.github/ISSUE_TEMPLATE` and decide what goes into the next roadmap round (Release 6)
- [ ] Confirm event fields against current code. `AnalyticsEventRecorder` and the eight `AnalyticsEventType` values (session start and end, login, failed login, playlist created, song submitted, rate limit exceeded, report submitted) exist, but only abuse-visibility stubs call them; list for each type where it must be written and which fields it carries (Story 34)
- [ ] Implement approved event writes, replace abuse-event stubs, and build internal aggregates/repeated-abuse visibility (Story 34)
- [ ] Define and implement the reviewed notice or consent behavior (Story 34)
- [ ] Integration tests: event records and dashboard/query aggregates (Story 34)
- [ ] Story 24: add a gather-boundary per-source timeout and unit tests when the latency budget requires it; request-level timeouts already exist
- [ ] Define curated metadata evidence fields, provenance, retention/refresh, access, and a Ready story with persistence/access/retention tests before populating metadataRaw
- [ ] Optional: removed-item exit motion beyond voice departure, with reduced-motion tests

### Story states

| ID | Remaining scope | Status |
| --- | --- | --- |
| 7 | Cost alerts and shutdown with their test, production acceptance, password-reset email check, deployment reviewers | Ready |
| 8 | Neon validation, idle wake, backups, catalog import decision | Ready |
| 24 | Optional per-source gather timeout | Deferred until the latency budget needs it |
| 34 | Internal usage/abuse events, query surface, notice behavior | Needs Definition |
| 55 | Catalog accuracy: production recheck and year acceptance, duplicate merge, uniqueness constraints, per-tier song counts (the recheck page and bulk acceptance are built) | Ready |
| 56 | Public release readiness: legal pages and compliance, site basics, security audit, operations, product polish, launch | Ready; owner decisions listed in Release 1 |
| 57 | Gameplay acceptance: real-browser two-window test and TURN check (the gameplay fixes are built) | Ready |
| 58 | UI rebuild: game screens first, then every user-facing screen in batches 1 to 5 and the light theme map; the admin screens (batch 6) run last | Ready |
| 59 | Semi-remote play mode (in-room play): TV, controller screens, DJ screens, remote mode allowlist gate | Ready |

The live system includes the main game (rotating and fixed DJ modes), song audio sharing on Chromium for Windows, ChromeOS, and recent macOS, the pre-game audio check, the catalog and import pipeline with its admin console and whole-catalog recheck, participant history and statistics, prepared global difficulty, voice and text chat, account settings with two-factor authentication, data export and deletion, retention sweepers, public about and credits pages with SEO metadata, and production hosting on Azure, Neon, and Vercel. The closed-beta gate ended on 2026-10-16, so anyone can register and play.

Under the security audit (story 56, Release 3), the authorization matrix, CSRF, CORS, rate limiting, input validation and injection, secrets handling, dependency and code scanning, security headers, WebSocket security, content reports, account suspension, chat mute, admin hardening, and the local ZAP baseline scan are built. Only the owner branch-protection, Dependabot, and backup-restore sign-off items remain open.

The redesign (story 58) and in-room play (story 59) are built and live. Remaining work covers phone checks and small fixes on the game screen, owner checks on real devices, catalog clean-up in production, alerts and backups, and the launch tasks of story 56. [TASKS.md](TASKS.md) sorts it by who can act. [ROADMAP.md](ROADMAP.md) defines the release milestone.

Curated metadata evidence needs definition before storage. The Flutter app is approved for removal. Native apps, personalized difficulty, source-match confidence tuning, genre enrichment and automatic Topic-upload upgrades are dropped. Product and API behavior belong in [GAME_DESIGN.md](GAME_DESIGN.md), [ARCHITECTURE.md](ARCHITECTURE.md), and [SYSTEM_REFERENCE.md](SYSTEM_REFERENCE.md); [DECISIONS.md](DECISIONS.md) preserves decision history.

### Work order

#### Where the project stands

The core game, pre-game audio check, catalog pipeline with admin console, voice and text chat, game history, account settings with two-factor authentication, and production deployment (Vercel, Azure Container Apps, Neon) are live. Anyone can use the app. The release audit is complete, and its findings are tasks in [TASKS.md](TASKS.md).

#### Release milestone

The next milestone is the public launch, when the owner announces `hittiguess` publicly (such as a LinkedIn post and other marketing). Launch readiness is reached when every task in [TASKS.md](TASKS.md) that is not under `Deferred` is ticked or waived by the owner in [DECISIONS.md](DECISIONS.md). Owner decisions recorded 2026-12-16 set the legal basics, the semi-remote mode rules, the disconnect and leave rule, the moderation policy, and the remote mode allowlist gate. The public launch offers in-room mode; remote mode stays limited to a closed allowlist and is not promoted.

#### Order

1. The tasks under `Ready now` in [TASKS.md](TASKS.md), from top to bottom: checks in a real game and fixes for phones.
2. The tasks that need a short answer from the owner, as soon as the answer is there.
3. Catalog accuracy (story 55): production recheck and acceptance of proposed years, merging the known duplicate songs, then the uniqueness constraints.
4. Production operations (stories 7 and 8): cost alerts and shutdown, Neon backups and restore, error tracking and alerts, and the owner's two-window and TURN checks.
5. The admin screen rebuild (redesign batch 6). It has no tasks yet and does not block the launch.
6. Release 6: launch tasks.

The audit fixes, the redesign of every user-facing screen (story 58), in-room play (story 59) and the legal pages are built.

#### After the launch

Usage analytics after definition (story 34), a per-source gather timeout (story 24), and curated evidence storage. Native apps, personalized difficulty, source-match confidence tuning, genre enrichment and Topic-upload upgrades are dropped. Optional deployment reviewers and removed-item motion remain in [TASKS.md](TASKS.md).

### Release checklist

#### Release tasks

| Release | Task | State | Proof |
|---|---|---|---|
| 1 | Legal basics decided | Done | `DECISIONS.md` |
| 1 | Data retention and sweepers | Done | `AccountRetentionIntegrationTest`, `TokenRetentionIntegrationTest`, `RetentionConfigurationValidationTest` |
| 1 | Account deletion and export complete | Done | `UserAccountDeletionIntegrationTest`, `PersonalDataExportIntegrationTest` |
| 1 | Deletion, export and retention follow-ups | Done | `UserAccountDeletionIntegrationTest`, `PlaylistMembershipLifecycleIntegrationTest` |
| 1 | Cookie and storage audit | Done | `docs/legal/privacy-policy.md` |
| 1 | Copyright and takedown route | Done | `/copyright`, `ContentReportEndpointIntegrationTest` |
| 1 | YouTube API Services review | Done | `ARCHITECTURE.md`, compliance checklist |
| 1 | Audio relay decision | Done | `DECISIONS.md` |
| 1 | Credits and licences | Done | `/credits`, `credits/page.test.tsx` |
| 2 | Shared public footer | Done | `public-footer.test.tsx` |
| 2 | Contact page | Done | `/contact`, `contact/page.test.tsx` |
| 2 | About page | Done | `/about`, `about/page.test.tsx` |
| 2 | 404 and error pages | Done | `not-found.test.tsx`, `error-boundaries.test.tsx` |
| 2 | SEO metadata | Done | `seo-metadata.test.ts` |
| 2 | Sitemap and robots | Done | `robots-and-sitemap.test.ts` |
| 2 | Share images | Done | `share-images.test.ts` |
| 2 | Favicon and app icons | Done | `manifest-and-icons.test.ts` |
| 2 | Public domain and mailbox (owner) | Open | console screenshot |
| 2 | Email content | Done | `ARCHITECTURE.md` and the email tests under `backend/src/test` |
| 3 | CORS limited to the site | Done | `CorsIntegrationTest` |
| 3 | Rate limiting | Done | `RateLimitingReviewIntegrationTest`, `AuthRateLimitIntegrationTest` |
| 3 | Auth and playlist access | Done | `AuthHardeningFlowIntegrationTest` |
| 3 | Input validation | Done | the DTO validation and body limit tests under `backend/src/test` |
| 3 | Secrets handling | Done | `DEV_SETUP.md`, production secrets |
| 3 | Dependency and code scans | Done | `security-checks.yml` |
| 3 | CodeQL triage | Done | code scanning page |
| 3 | Required security checks and Dependabot (owner) | Open | branch protection screenshot |
| 3 | Security headers | Done | `SecurityHeadersTest`, `security-headers.test.ts`; online scanner result open |
| 3 | WebSocket security | Done | `WebSocketSecurityIntegrationTest` |
| 3 | Moderation, suspension, chat mute | Done | `ContentReportServiceTest`, `AccountSuspensionIntegrationTest` |
| 3 | Admin two-factor and audit log | Done | `AdminAuditControllerTest`, `AdminAuditServiceTest` |
| 3 | ZAP baseline scan | Done | PR #542, ARCHITECTURE.md |
| 3 | Backup restore sign-off (owner) | Open | restore rehearsal record |
| 4 | Alert rules and uptime monitor | Open | rule and check screenshots |
| 4 | Error tracking end to end | Open | one issue per service in Sentry with release and readable stack |
| 4 | Log hygiene and retention | Done | `LogRedactorTest`, `JsonLineEncoderTest` |
| 4 | Model spend ceiling | Done | `LlmSpendGuardTest`; provider caps are an owner step |
| 4 | Signup spike switch | Done | `RegistrationGateTest`, `AuthControllerRegistrationTest` |
| 4 | Incident runbook | Open | `RUNBOOK.md` after the rollback rehearsal and alerts |
| 4 | Public status page decision | Done | none wanted |
| 5 | Mobile scope decision | Done | `DECISIONS.md` |
| 5 | Phone notice for remote games | Done | `phone-remote-notice.test.tsx` |
| 5 | Onboarding | Done | `how-to-play.test.tsx`, `first-run-how-to-play.test.tsx` |
| 5 | Empty, loading and error states | Done | page tests under `frontend/app` |
| 5 | Accessibility pass | Open | full game keyboard walkthrough and screen reader pass |
| 5 | Performance budget | Done | `npm run check:bundle` |
| 5 | Browser support notice | Done | `browser-support-notice.test.tsx` |

## Ready now

- [x] Menu button at the bottom center in a game on phones
  - Facts: the bar opens at the bottom, and the button is at the top left.
  - Do: the button stands in the middle of the bottom row, on the results page too, and becomes the X. The row shows two player pictures and a number.
  - The owner approved the picture on 2026-12-30.
  - Tests: Vitest for open, close and Escape; `browsers-game.mjs` on all phone sizes.
- [x] Sound bars that move with the music in the room
  - Facts: the song plays in YouTube on the phone of the DJ, so the app has no sound to measure.
  - Do: a player can allow the microphone for the bars. The sound stays on the phone.
  - The owner approved the picture, the question text and the line in the privacy policy on 2026-12-30.
  - Tests: Vitest for allow, refuse and leave; no sound data leaves the browser.
- [x] Color of a card without a chosen color
  - Facts: the title on `#8B5CF6` has a contrast of 3.87 to 1. The accessibility rule asks for 4.5.
  - Do: `#A78BFA` takes its place, also on songs that were saved with the old default.
  - Tests: Vitest for the new and the saved default; the accessibility test has no exception left.
  - The owner approved the picture on 2026-12-30.

- [x] Findings from a game on 2026-12-30: a copied link is hard to see, a drag on a computer selects text, and a held card on a phone moves only along the timeline
  - Tests: Vitest for the copied state; `phone-game-controls.spec.ts` for the drag, the selection and the menu button.
- [x] How to play with a video and pictures
  - Do: a tutorial video of a real game with text on every scene and quiet music in the public domain. It loads after a tap. Each step has a picture made of live game parts. The menu, the first visit, the lobby and the landing page show the same pop-up.
  - The owner approved the mockup and the video on 2026-12-30.
  - Tests: Vitest for the order, the captions, the keyboard and a failed load; `landing-guest.spec.ts` for the files; `accessibility.spec.ts` and `dialog-zoom.spec.ts` for the pop-up.

## Waits for a yes or an answer from the owner (finished items)

- [x] New text for the landing page
  - Do: one short line per section, agreed section by section with the owner on 2026-12-30. New screenshots, invented album covers made of CC0 photos, the coin of the game on the bet, and 16 player pictures instead of the chat bubbles.
  - Tests: Vitest for the dare, the steps, the covers, the coin and the players; `landing-guest.spec.ts` and `viewport-sweep.spec.ts` for the page in a browser.

## Enough songs for a playlist game

- [x] A playlist game needs players × cards to win × 3 songs, and the lobby warning says that the songs could run out
  - Tests: unit tests of the song check and the start, the start integration test, the lobby page test, and the browser tests that start a real game

## Ready now (finished items, last batch)

### Last batch: everything that an agent can build

- [x] A removed row fades and the rows under it move up
  - Do: the songs of a playlist and the songs in the To add list. Reduced motion removes the row at once.
  - Tests: Vitest for both lists and the motion helper, one browser test with a real removal.
- [x] Usage statistics in the admin pages (story 34)
  - Do: write the internal events that the privacy policy names, and show counts for each day in the admin pages. No name or account is shown.
  - Tests: unit tests for each event, integration tests for the counts and the admin check, Vitest for the page.
- [x] The website is published after the server
  - Do: the deploy workflow starts the Vercel deploy when the server is updated. Without the secret the run fails with a message.
  - Tests: `scripts/test_publish_website.py` with and without the secret, and the workflow tests.
- [x] Dependency updates: pull requests 621 (Maven wrapper), 622 (npm) and 478 (Python 3.15)

## Owner: accounts (finished items)

- [x] Add a DMARC record for `hittiguess.com`, then send a test mail to Gmail, Outlook and iCloud. SPF and DKIM are in place
- [x] GitHub settings: turn on Dependabot alerts, and make the security checks required for `main`

## Owner: songs in production (finished items)

- [x] Check that Easy, Medium and Hard each hold about 300 songs, and that Explore has a few good public playlists

## Owner: checks with real people (finished items)

- [x] One evening with real phones: the YouTube app opens, many phones share one network, a player who disconnects is skipped after 90 seconds, and the DJ role moves on when the DJ leaves
- [x] A password reset email arrives from production

## Owner: accounts (finished items)

- [x] Before the pull request with the new deploy order is merged: create the Vercel deploy hook for `main` and save it in GitHub as `VERCEL_DEPLOY_HOOK_URL` (`docs/DEV_SETUP.md`). The website is not published without it
- [x] Connect Sentry to Vercel at vercel.com/integrations/sentry and link `hittiguess-frontend`. It sets the four `SENTRY` values. The Sentry project exists and a test error from the website arrived there. Errors on the phones of players are not recorded before that

## Owner: songs in production (finished items)

- [x] Queue the songs again that failed at the reconcile stage

## Owner: accounts

- [x] Set `TOTP_ENCRYPTION_KEY` in production. Keep `JWT_SECRET` unchanged until the next start has moved the stored secrets (`docs/DEV_SETUP.md`)
- [x] Do the manual steps of S-H2 from the local report
- [x] GitHub settings: turn on Dependabot security updates

## Owner: checks with real people

- [x] One online game on two computers in different networks: voice, the song sound for a whole game, and the results. Firefox and Safari show that they cannot share sound

## After the owner steps (finished items)

- [x] Alerts: check that the email of the test error arrives. The alerts and the website check exist (`docs/ARCHITECTURE.md`)
- [x] Run `scripts/rehearse-restore.sh` once against production. It passes on the local databases
