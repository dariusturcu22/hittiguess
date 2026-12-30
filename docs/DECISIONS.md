# DECISIONS.md: Decision Log

This log records architectural and product decisions still in force. New decisions append at the bottom, and reversals or replacements are written as new entries. In-force entries can be shortened for clarity when their exact original wording moves unchanged to [ARCHIVE.md](ARCHIVE.md). Superseded, reversed, dropped, or purely historical entries move unchanged to the "Archived decisions" section of [ARCHIVE.md](ARCHIVE.md); an entry that cites an earlier one by title may link there.

---

## 2026-06 | No unofficial APIs

Decision: use only official APIs for external services. No unofficial or reverse-engineered clients.

Why: unofficial libraries aren't authorized by the underlying service and carry meaningfully higher terms-of-service risk than the official API for the same functionality.

---

## 2026-06 | Multi-source metadata pipeline

Decision: verify song metadata using multiple external sources (YouTube, MusicBrainz, Wikipedia, Genius, Discogs), synthesized by an LLM, rather than relying on a single AI model's training data.

Why: LLM training data is unreliable for niche and underground music. Fetching structured data from specialist databases first, then using the LLM only for synthesis and reconciliation, is more accurate. MusicBrainz and Discogs cover underground and electronic music that mainstream sources miss.

---

## 2026-06 | Persist metadata pipeline output

Decision: store the full pipeline output as a JSON column, and persist the confidence value.

Why: without this, provenance is lost once the frontend consumes the response. Auditing and re-verification become impossible.

---

## 2026-06 | pgvector for deduplication before the pipeline

Decision: check pgvector similarity against existing verified songs before running the full pipeline. Reuse on a high-confidence match, skipping the LLM call.

Why: reduces cost and latency for songs that are already in the database.

---

## 2026-07 | DJ model refined: link out to the real YouTube instead of embedding

Decision: never embed the YouTube player. Remote sessions send the DJ to the real YouTube page in a new browser tab. In-person sessions open the real YouTube app. Physical cards encode the YouTube URL directly in the QR code.

Why: an earlier prototype hid the iframe and blocked ads, violating YouTube developer policies regardless of user count. An outbound link to YouTube's page or app is not an embedded player, so embedded-player rules do not apply.

Trade-off: round reveal is manual because the app has no programmatic playback state on an external page. Ads play unmodified.

Supersedes: the 2026-06 DJ model entry (mechanism only; the DJ-per-round principle stays).

---

## 2026-07 | Split the backend: Spring Boot core, Python/FastAPI AI microservice

Decision: split the backend into two services. Spring Boot handles auth, CRUD, game sessions, and WebSocket. A Python/FastAPI service handles the metadata pipeline, LLM synthesis, and embeddings. Spring AI is removed from Java.

Why: Python has a stronger ecosystem for LLM and embedding work. Rewriting the working Spring Boot auth and CRUD layer in Python adds no functional gain.

Notes: the core service calls the AI microservice over a non-public internal endpoint. The core service owns all migrations, and the AI service never alters schema. Both run in the same Azure Container Apps environment.

---

## 2026-08 | Community verification through reports, not thumbs up or down

Decision: replace thumbs-up/thumbs-down voting with a report flow. Each report includes a button, free-text message, suggested year, and separate source fields.

Why: simple up or down votes trust the crowd without explaining disagreements. Structured year and source fields give an admin or automated process concrete evidence to act on.

Open item: promotion rules for reported or newly submitted songs are not yet decided.

---

## 2026-08 | Voice chat: mesh peer-to-peer, no media server, Cloudflare TURN as fallback

Decision: session voice chat uses a mesh WebRTC topology over existing WebSocket signaling, capped at 8 participants per session. Cloudflare pay-as-you-go TURN acts only as a fallback when direct connections fail. Video stays out of scope.

Why: a media server removes the player cap and adds group video, but requires self-hosting or per-minute fees. Audio mesh works reliably for small groups, whereas video bitrate scales poorly per peer. TURN handles NAT traversal and costs less than self-hosting at this scale.

---

## 2026-08 | Round mechanic: active player has priority on valid placements

Decision: the active player places and locks their guess first. Other players with a token may then bet on their own guess, first come, first served. If the active player is right, including a same-year tie with an existing card, they keep the card and the bet is lost.

Why: this matches the official Hitster rule. A same-year tie does not override a valid placement, and a bettor wins the card only when the active player is wrong.

---

## 2026-08 | Project state as a story backlog, with a task gate

Decision: `PROJECT_STATE.md` holds a story table with stable IDs and four statuses (`Implemented`, `Ready`, `In Progress`, `Needs Definition`). `TASKS.md` holds checkable tasks. Draft tasks under `Needs Definition` do not unlock feature work. A story becomes `Ready` only after its tasks are verified against real code. Fix, chore, and docs work, including bugs in `TASKS.md`, needs no story. Implemented stories move from both files to `ARCHIVE.md`.

Why: the gate stops agents from building half-formed ideas or trusting unverified planning tasks. Archiving implemented stories keeps active files small.

---

## 2026-08 | Core-to-AI-microservice auth: shared secret header

Decision: the core service authenticates to the AI microservice's internal endpoint with a shared secret header, `X-Internal-Api-Key`, checked against `INTERNAL_SERVICE_API_KEY` on both sides.

Why: the original split decision left the mechanism open, shared secret header or network-level restriction. A header works identically in local dev and in Azure Container Apps, with no dependency on Container Apps-specific network configuration, and needs no extra infrastructure to set up.

---

## 2026-08 | Metadata source set: MusicBrainz, Discogs, Wikidata; Genius, Last.fm, and live Wikipedia search dropped

Decision: structured metadata sources are MusicBrainz, Discogs, and Wikidata. Genius, Last.fm, and Wikipedia's live search API are dropped, not paused.

Why: MusicBrainz core fields (title, artist credit, release date), Discogs monthly dumps, and Wikidata's structured dataset are CC0/public domain. Wikidata replaces Wikipedia live search with structured data. Genius restricts commercial use and automated gathering. Last.fm is non-commercial by default and terminable at will.

Note: use MusicBrainz release-group `first-release-date`, not plain recording or release searches that tie original and reissue dates at equal confidence. Sources cut down LLM guessing, but the LLM still reconciles conflicts.

---

## 2026-09 | iTunes Search API reviewed and rejected as a metadata source

Decision: do not add the iTunes Search API to the metadata pipeline.

Why: Apple's terms restrict content to Affiliate Program promotion next to a store badge or purchase link, with required `"provided courtesy of iTunes"` attribution on previews. The product has no store badges or purchase links. Its rate limit (about 20 calls/minute) is also well below MusicBrainz, Discogs, and Wikidata. Rejected on terms alone without live testing.

---

## 2026-09 | Metadata pipeline call/reconcile shape: MusicBrainz, Discogs, Wikidata

Decision: query both the track and its parent album across all three sources. Select the earliest valid year across all candidates, not just the first or top-scored match. Compare extracted integer `releaseYear` values, never raw date strings.

Why: testing on 42 songs (a mixed mainstream/mid-tier/niche/Romanian set and a 34-song YouTube playlist) showed that track-only queries often hit reissues, remixes, or later singles. Comparing integers avoids Wikidata's `"-00-00"` zero-padding sorting before real full dates.

Source rules (verified on live data):
- MusicBrainz: query the release-group endpoint only. Scan every release-group tied at top score, prefer the matching type (Single for track queries, Album for album queries), and take the earliest `first-release-date`.
- Discogs: follow release search results to every distinct master resource and take the earliest year. Treat master year `0` as unknown.
- Wikidata: search the title alone using a 20-result window. Prefer results whose description names the artist; otherwise accept only descriptions of music releases, never unrelated top hits. Use `P361` ("part of") claims to resolve parent albums directly.
- Title preprocessing: strip `(feat. X)` / `(ft. X)` clauses before MusicBrainz and Wikidata queries (Discogs tolerates them). Extract featured artists into a separate list for story 23.

Note: multi-source disagreements past a one-year gap stay under `prompt.py` confidence guidelines. Extracting artist names when YouTube titles and channels omit them (such as descriptions on anime openings) uses a structured-output LLM call, not per-channel regex (see `TASKS.md` spike).

---

## 2026-08 | Product standard: professional-grade, not just working

Decision: the project holds itself to the same standard for the product as for its external dependencies, official and compliant, not just functional. This includes a real privacy policy and terms of service, GDPR compliance, and production-grade observability (error tracking, monitoring).

Why: prompted by finding an existing web-based Hitster clone with no visible terms of service, privacy policy, or GDPR compliance. Not a story yet, a standard the project is held to as stories get defined.

---

## 2026-08 | Group and game session are separate entities

Decision: split the earlier ephemeral "session" into two entities. A group is the persistent lobby (invite-link membership, admin role, synced settings, chat, voice) that can run multiple game sessions. A game session is ephemeral round-by-round gameplay started by the group admin and purged at completion except for a downloadable results export.

Why: separating group and session keeps chat, voice, settings, and replay alive without tying their lifetime to one game or recreating invite links.

Notes:
- Group lifecycle uses fixed timers, not activity resets. Groups expire 30 minutes after creation if no session starts, or 30 minutes after a session ends. An active session with zero connected players abandons after 10 minutes.
- Reconnect runs through account state on app load; invite links work for first join only.
- Win condition is admin-configured: minimum 5 cards always, maximum 20 for 2-3 players, maximum 15 for 4 or more players.
- References: story 10, story 39, stories 9, 12, and 13 in `PROJECT_STATE.md`, `ARCHITECTURE.md`, and `GAME_DESIGN.md`.

---

## 2026-09 | Open source, non-commercial, no monetization or third-party tracking

Decision: the project is open source with no monetization plan, ever. No ads, no third-party trackers, no selling user data. First-party analytics (stories 33, 34) stay in scope, they're for improving the product for the people playing it, not for anyone else's benefit.

Why: built for friends and family, not to compete for users or ad revenue. Reaching the ~100-200 user scale of that group is a complete win, not a floor to grow past.

---

## 2026-09 | Whole-deployment cost ceiling: target $0, tolerate up to ~$20/month total

Decision: the full deployment (backend, AI microservice, frontend, database, observability) targets $0/month and tolerates up to ~$20/month total only for real value, such as skills investment, never convenience. The ceiling covers the whole stack, not each service. If usage exceeds the budget, respond with gameplay limits, session caps, or player queues instead of buying capacity.

Why: infrastructure spend should match a small-scale, non-commercial project rather than creeping up per service.

---

## 2026-09 | Game session mechanics: reconnect, leave, token earning, betting timing

Decision: a disconnected player keeps their timeline, tokens, and turn order, marked `isConnected: false`. An explicit leave, or 90 seconds of no answer on a disconnected active turn, marks the player `Left`. `Left` players leave future turns and DJ rotation, while their existing cards still count in final results. The active player can guess artist and title throughout the turn to earn a token on a full match. Placement lock-in plays a sound effect and starts a 3-5 second countdown, followed by a 15-second betting window. The window skips if nobody holds a token, can end early via skip-betting, accepts only the first bet safely under concurrency, and charges no token for failed attempts.

Why: this applies the group disconnect-versus-leave rule to sessions and keeps turn pacing tight after placement.

Note, 2026-12-30: partly replaced. Now several players can bet on one round, betting lasts 30 seconds, and the deadline dispatcher runs the timers.

---

## 2026-09 | Group additions: join code, per-group identity, voluntary admin transfer

Decision: players can join a group with a 4-letter code as well as an invite link. On join, a member sets a per-group display name and avatar, defaulting to their account profile and hidden from other members. The admin can promote another member voluntarily anytime, independent of auto-promote on leave.

Why: short codes are easy to share in person, and per-group identities let players separate profiles across friend and coworker groups.

---

## 2026-09 | Every story's tasks carry their own tests

Decision: every task breakdown in `TASKS.md` must include explicit test tasks alongside the feature tasks, not deferred to a separate test-coverage story. Story 22 stays scoped to backfilling tests for code that predates this rule.

Why: stories get implemented autonomously from `TASKS.md`; a story needs a real completion criterion beyond "the feature code works."

---

## 2026-09 | License: MIT

Decision: use the MIT license, allowing anyone to fork, redistribute, and self-host without restriction.

Why: AGPLv3 and the Business Source License protect revenue or user growth, neither of which exists in this non-commercial project. MIT gives engineers and recruiters zero friction when inspecting the portfolio repository.

---

## 2026-09 | Metadata pipeline final shape: two-tier lock-or-LLM, Wikipedia added as a fourth source

Decision: the metadata pipeline uses two tiers, with Wikipedia added as a fourth source alongside MusicBrainz, Discogs, and Wikidata.
- Patient tier (admin backlog and verification of fast-tier results): always queries MusicBrainz, Discogs, and Wikidata. Locks the year with no LLM call if all three agree. Otherwise extracts Wikipedia via `DeepSeek-V4-Flash` and reconciles all four sources via `gpt-5-nano`.
- Fast tier (immediate resolution): dispatches each song to either MusicBrainz or Wikipedia via dynamic work-stealing, never both. Every fast-tier result is provisional and re-queues through the patient tier.

Why: tested on 70 mainstream, adversarial, and niche songs, the patient tier scored 99% (69/70, with 53% locked without an LLM call) and the fast tier scored 90% (63/70). Wikipedia catches errors that the three structured sources share. Splitting models reflects test accuracy: `DeepSeek-V4-Flash` beat `gpt-5-nano` at Wikipedia reading comprehension, while `gpt-5-nano` reconciled candidates best.

Open item: downstream handling when all four sources have no data, and building this pipeline into the production AI microservice vs keeping it in the spike (`TASKS.md`).

Note, 2026-12-30: partly replaced. Now `gpt-6-luna` replaces `gpt-5-nano`.

---

## 2026-09 | Verification schema: one release-year field, four-tier verificationStatus, reportable at every tier

Decision: store one mutable release year plus `verificationStatus` instead of separate `submittedYear`/`verifiedYear` columns. The four tiers are:
- `UNVERIFIED`: default unprocessed state.
- `VERIFIED`: story 18 lock when all three structured sources agree; immutable except via report/re-verification.
- `NEEDS_REVIEW`: LLM-reconciled year, unlocked.
- `MANUAL_ENTRY`: human-entered year when no source, including Wikipedia, had data.

Every card is reportable at every tier, including `VERIFIED`. Reports on `VERIFIED` cards sink to the bottom of the admin review queue.

Why: this matches the 2026-08 community verification entry. One year field plus status preserves the trust audit trail while keeping one report code path. Queue priority prevents `VERIFIED` reports from wasting admin time ahead of lower-confidence entries.

Open item: manual vs automated report resolution, and vote thresholds for community thumbs-up signals on `NEEDS_REVIEW`/`MANUAL_ENTRY` cards.

---

## 2026-09 | Story 30 medium difficulty: median of individual scores

Decision: medium-difficulty group scoring (story 30) uses the median of the group's individual predicted scores.

Why: easy already uses the group's lowest individual score (worst-case protection) and hard uses a plain average (no protection, opt-in). The median sits between the two without introducing a new weighting factor to tune.

---

## 2026-09 | Report and confirmation resolution: fully manual, ranked by a five-tier priority queue

Decision: reports never change `verificationStatus` automatically; an admin decides every case manually. The review queue ranks cards in five tiers:
1. Converging reports (two or more independent reports suggesting the same year), regardless of status including `VERIFIED`.
2. Non-converging reports (one report or conflicting suggestions), ordered by confidence tier.
3. Unreported `NEEDS_REVIEW`/`MANUAL_ENTRY` cards with at least one community confirmation (thumbs-up shown only on these two tiers), ordered by confirmation count.
4. Unreported cards without confirmations, ordered by confidence tier.
5. Unreported `VERIFIED` cards never enter the queue.

The review UI displays the actual signals (report count, convergence year, confirmation count) instead of an opaque score.

Why: at 100-200 users, manual review prevents single claims or small vote groups from overriding real source reconciliation. A two-report convergence bar fits low report volume on niche songs.

---

## 2026-09 | Story 9 built (backend): DJ link-out endpoint, no server-side "opened the link" state

Decision: story 9 adds `GET /api/sessions/{sessionId}/link-out`, returning the round's YouTube video ID and canonical watch URL via `RoundLinkOutDTO`. Only the round's DJ can call it, and only before `REVEALED` or `SCORED` (`RoundDTO` withholds `youtubeId` until reveal). `YoutubeLinkParser.buildWatchUrl` constructs the URL from the video ID. "DJ opened the link" has no server-side state because round timers run from placement lock-in. Audio cutoff reacts client-side to `GUESS_LOCKED`. DJ view, audio warnings, WebRTC tab capture, and deep links belong to story 28.

Why: gating link-out to the active DJ before reveal prevents leaking unrevealed songs. Centralizing URL construction enforces the real-YouTube rule in one place and avoids dead server state.

---

## 2026-09 | Multi-artist storage: ordered list with roles, equal for guessing, remix/cover/mashup split into their own songs

Decision: store a song's artists as an ordered list tagged `MAIN` or `FEATURED`, allowing multiple `MAIN` artists for joint credits. Roles govern card printing only (main artists, then `"featuring"` featured artists). For guessing, any single named artist earns the token. Strip `(feat. X)`/`(ft. X)` from the title into the artist list (superseding the AI microservice rule that kept it in title text). Keep remix, cover, and mashup tags in the title and store each as a separate `Song` with its own artists and year; story 16's pgvector check must not merge them as near-duplicates.

Why: a flat list handles co-equal artists without punishing players who guess a featured artist. Remixes, covers, and mashups are distinct recordings with their own release years.

---

## 2026-09 | Database split: one explicit boundary, transactional versus analytics

Decision: define one database split under its own story (story 42). The transactional Postgres+pgvector database stores all entities used by both services (users, groups, sessions, rounds, guesses, songs, playlists, embeddings). Story 33's append-heavy store holds only usage and event data. Neither service gets a separate per-service database.

Why: separating the domain boundary into story 42 prevents inconsistent restatements across stories 33 and 34.

---

## 2026-09 | Session-long guess leaderboards, open to every player except the DJ

Decision: every player except the DJ, including the active player, can submit title/artist guesses. The active player's full match still earns a token, independent of placement. All guesses feed two session-end leaderboards alongside card count: "Most Artists Guessed" (each distinct correct artist, main or featured, counts once) and "Most Titles Guessed" (fully correct titles). These tallies never affect tokens, card ownership, or win conditions.

Why: non-active players stay engaged during every round without altering the token or betting economy.

---

## 2026-09 | Story 30: country/language filter dropped in favor of a sitelinks-based international default, and public playlists

Decision: drop the country/language filter for difficulty-generated sessions. Generated sets default to international scope, gated by a song's Wikidata sitelinks count passing a threshold set once real catalog data exists. Existing-playlist play covers playlists the player owns, belongs to, or finds published publicly.

Why: Wikidata sitelinks distinguish globally known hits from domestic tracks without an extra filter dimension. Public playlists let curated sets reach players outside the creator's group.

---

## 2026-09 | Typo-tolerance threshold for in-round title/artist guesses: normalized, flat edit-distance budget of 1

Decision: normalize both the guess and canonical answer (lowercase, strip punctuation and diacritics, collapse all whitespace) and compute Damerau-Levenshtein edit distance (adjacent transposition = 1 edit). A distance of 1 or less passes; anything higher fails, regardless of title or artist length. The same rule applies to the title and each artist name independently.

Why: whole-string edit distance on normalized text already rejects missing, reordered, or extra words and wrong short words without per-word rules. Testing titles up to 8 words and 30+ characters showed length scaling was unnecessary, so a flat budget of 1 applies everywhere.

---

## 2026-09 | Story 28 scoped: one unified redesign pass, fresh visual direction

Decision: story 28 redesigns existing pages (landing, auth, dashboard/playlist/song CRUD) and new gameplay screens (`GAME_DESIGN.md`: timeline, guess box, voice sidebar, chat overlay, DJ view, results/leaderboards) in one pass. Visual styling starts fresh while keeping shadcn primitives unless a component fails under the new design. Mockups are built as a multi-artboard canvas via the `design` skill (Claude Design) and reviewed before code starts.

Why: building new gameplay screens separately from existing pages would ship two visually mismatched halves of the app.

---

## 2026-09 | Story 30 cut to two top-level modes: Difficulty-Based and Custom, theme generation dropped

Decision: story 30 has two top-level modes: Difficulty-Based (Auto-Generated card set scored for the group's players) and Custom (accessible playlist or pasted link). Theme-request generation is dropped, and story 21 is marked `Dropped`. Owned, member, and public-playlist access stays, along with the `isPublic` flag and publish/unpublish endpoint.

Why: theme generation required catalog search (story 14) and new genre/popularity fields of unproven value. Keeping `isPublic` preserves playlist sharing without speculative scope.

---

## 2026-09 | Story 40's YouTube-ID check and story 16's pgvector check: exact-match sequencing decided

Decision: run story 40's exact YouTube-ID check first. Only unknown IDs reach story 16's pgvector embedding check. A high-confidence pgvector match links the new ID into story 40's alternate-ID table on the existing `Song` and skips the pipeline. The full pipeline runs only when both checks miss.

Why: ordering checks from cheapest to most expensive avoids paying for embeddings or full pipeline runs on known songs.

---

## 2026-09 | Wikidata sitelinks count also weights story 30's difficulty tiering

Decision: Wikidata sitelinks count weights difficulty selection in addition to gating international scope. Easy favors high-sitelink songs; hard adds no popularity weight and draws niche tracks equally; medium sits between. This blends with aggregate guess-correctness and collaborative filtering, and provides a fallback for newly verified songs without play history.

Why: sitelinks count is an immediate popularity proxy that keeps Easy focused on widely known hits while letting Hard use the niche catalog (`CLAUDE.md`).

---

## 2026-09 | Song editing narrows to MANUAL_ENTRY once verificationStatus ships

Decision: once story 23's `verificationStatus` ships, direct field editing is limited to `MANUAL_ENTRY` songs. `VERIFIED` and `NEEDS_REVIEW` songs keep only reporting (`NEEDS_REVIEW` also keeps story 17's thumbs-up confirmation). Current Song Detail editing remains unchanged until story 23 lands.

Why: hand-editing `VERIFIED` or `NEEDS_REVIEW` songs would bypass source locks and story 17 review, whereas `MANUAL_ENTRY` songs have zero source backing and benefit from direct fixes.

Note, 2026-12-30: partly replaced. Now `UNVERIFIED` songs can be edited too.

---

## 2026-09 | Import songs from an existing playlist, and its background-import UX, given their own scope

Decision: track two design-surfaced items in the backlog before implementation:
- Story 45 (blocked on story 15's join table): copy existing catalog songs from any accessible playlist (owned, member, or public) without calling the metadata pipeline.
- Story 40 frontend tasks: show a temporary left-sidebar icon and fading toast for background YouTube crawl progress so leaving the screen does not cancel the crawl.

Why: per `CLAUDE.md`'s task gate, new features surfaced during mockups are logged as stories or tasks before coding.

---

## 2026-09 | Playlist membership: owner/admin, granular permissions, kick versus ban, per-playlist identity

Decision: replace the flat `Playlist.users` relation with a single owner/admin who alone can rename, edit cover/color/description, toggle public status, delete, or manage members. Non-owners hold three independently revocable grants: read, write (add songs), and delete (remove songs). Kicking ends membership while allowing invite rejoin; banning blocks rejoining. Joining by invite prompts for a per-playlist display name and avatar, defaulting to the account profile.

Why: revocable read access allows temporary lockouts without permanent removal, and per-playlist identity keeps social contexts separate just like groups (`GAME_DESIGN.md`).

---

## 2026-09 | DJ holds no in-app round controls; reveal and turn advance run automatically

Decision: remove pause, play, close, end turn, and reveal controls from the DJ UI, leaving only "Open YouTube Link". Playback stays on YouTube. Betting countdowns and windows run on placement lock-in timers, firing reveal automatically when betting ends and advancing the active player after scoring.

Why: in-app playback buttons duplicate YouTube's own controls, and existing betting timers already drive reveal and turn advance without manual triggers.

---

## 2026-09 | A flagged prompt-injection attempt is an abuse-visibility event

Decision: story 41's prompt-injection flag writes an abuse-visibility event alongside story 34's rate-limit-exceeded and report-submitted events, rather than logging only an ambiguous-content result. Depends on story 34's event pipeline.

Why: prompt injection shows deliberate intent, so tracking it with other abuse signals exposes repeat patterns.

Open item: whether flagged submissions are rejected outright or sent to manual review.

---

## 2026-09 | Story 39's timer lifecycle runs on a scheduled sweep, not a per-group in-JVM timer

Decision: the two 30-minute group timers (creation-to-first-session and session-end-to-next) share a nullable `Group.expiresAt` column (null while a session runs). A `@Scheduled` job (`GroupExpirySweeper`, every 60 seconds) deletes expired groups, adding `@EnableScheduling` to `BackendApplication`.

Why: scheduled sweeps are directly testable by setting `expiresAt` in the past without waiting out real timer delays, unlike a per-group `Timer` or `ScheduledExecutorService`.

---

## 2026-09 | Story 11: STOMP config, JWT handshake auth, and the group-event messaging pattern

Decision: `WebSocketConfig` configures one STOMP-over-WebSocket endpoint (`/ws`, no SockJS fallback), one app prefix (`/app`), and one broker prefix (`/topic`). `StompAuthenticationChannelInterceptor` authenticates the same JWT as REST on the STOMP `CONNECT` frame native header rather than an HTTP handshake interceptor.

Group topics follow `GroupDestinations`: `/topic/groups/{groupId}/membership`, `/topic/groups/{groupId}/settings`, `/topic/groups/{groupId}/chat`, and `/topic/groups/{groupId}/voice`, plus a reserved `/app/groups/{groupId}/admin` destination. Story 10 extends the same pattern under `/topic/sessions/{sessionId}/...` and `/app/sessions/{sessionId}/...` (story 10 also owns `Player`). Chat and voice logic stay in stories 13 and 12.

`GroupService` does not call STOMP directly. It publishes `GroupBroadcastEvent` (event type and `GroupDetailDTO` snapshot) through `ApplicationEventPublisher`. `GroupBroadcastListener` serializes it with `ObjectMapper` and sends it via `SimpMessagingTemplate`. Broadcasts cover member joined, member left, settings changed, game session started, member connection changed, and admin transfer.

Clients register presence by subscribing to their group's membership topic after REST create/join. `GroupSessionEventListener` tracks socket sessions via `SessionSubscribeEvent` in `GroupPresenceRegistry` and handles `SessionDisconnectEvent` via `GroupService.disconnectMember(groupId, userId)` using the socket principal (`SecurityContext` does not exist on socket events). Group events log as `groupEvent type=... groupId=...`.

Why: `CONNECT` header auth matches Spring's documented token pattern since browser WebSockets cannot set `Authorization` headers. Event indirection decouples `GroupService` from transport (mirroring `GroupMapper` and `JwtUtil`) and keeps `GroupServiceTest` focused on `ApplicationEventPublisher`. Broadcasting full snapshots simplifies client updates. Because the sandbox JDK blocks loopback sockets (`NioEndpoint` and `java.net.http.HttpClient`, see `GroupLifecycleIntegrationTest`), `GroupWebSocketIntegrationTest` sends `SUBSCRIBE`/`DISCONNECT` frames through `clientInboundChannel` and asserts directly against `SubscriptionRegistry` rather than `SubProtocolWebSocketHandler` (`WebSocketSession`).

---

## 2026-09 | Story 10: round-timer scheduling, betting concurrency, and round-rotation rules `GAME_DESIGN.md` left unspecified

Decision: split each round timer (3-5 second lock-in countdown, 15-second betting window, 90-second turn timeout, 10-minute auto-abandon check) into an idempotent effect method on `GameSessionService` and a thin wrapper on `GameSessionScheduler` backed by `TaskScheduler`.
- `lockInPlacement` schedules `startBettingWindowEffect`.
- `startBettingWindowEffect` schedules `revealEffect` (or runs it immediately if no eligible player has a token).
- `disconnectPlayer` schedules `turnTimeoutEffect` mid-turn.
- `checkAutoAbandonEffect` schedules when every player is disconnected.
`SchedulingConfig` adds a `ThreadPoolTaskScheduler` bean, which `GroupExpirySweeper`'s `@Scheduled` job also uses.
The timer scheduling in this entry is replaced by the 2026-12-15 entry on the deadline dispatcher. The effect methods stay.

Betting concurrency uses an atomic `UPDATE` (`RoundRepository.tryAcceptBet` setting `bettor_player_id` `WHERE bettor_player_id IS NULL`) serialized by Postgres row locks instead of `SELECT ... FOR UPDATE`. `PlayerRepository.deductToken` runs only after the bet succeeds.

DJ rotation rules:
- `FIXED` mode: the earliest player in turn order is permanent DJ and never takes timeline turns; others rotate active-player turns, skipping `Left` players.
- `ROTATING` mode: every player rotates active-player turns, and the DJ is the next player after the active player.
- Fewer than 2 `ACTIVE` players after a round abandons the session.

Song selection pops one anchor card per player in playlist order and queues the rest sequentially (shuffled later). Ended or abandoned sessions purge roster, rounds, guesses, and cards immediately (`GAME_DESIGN.md`, `ARCHITECTURE.md`); `SessionResultsStore` keeps the results export in memory by group ID.

Why: separating timer effects from scheduling lets unit tests call transitions directly, while `ThreadPoolTaskScheduler` supports real concurrency tests (using `BETTING` state). Atomic conditional updates avoid explicit lock management. The DJ rules keep the DJ and active player separate.

---

## 2026-09 | Story 12: voice-chat backend is a signaling relay, a presence broadcast, and a config-gated TURN endpoint

Decision: voice chat stays browser-side (story 28), while the server provides three parts:
1. STOMP signaling relay: `VoiceSignalingController` handles `/app/groups/{groupId}/voice/signal`, derives sender ID from the `CONNECT` principal (same as `GameActionController`), checks membership via `GroupService.isGroupMember(groupId, userId)`, and forwards the opaque SDP/ICE payload with target member ID onto `/topic/groups/{groupId}/voice`.
2. Presence broadcast: `GroupService.joinVoice` and `leaveVoice` flip `Member.isInVoice` and publish `GroupBroadcastEvent` (`VOICE_PRESENCE_CHANGED`). `GroupBroadcastListener` routes that event to the voice topic with the full `GroupDetailDTO` snapshot (`MemberDTO.isInVoice`).
3. TURN endpoint: `GET /api/groups/{groupId}/voice/turn-credentials` (gated via `GroupService.getGroup`) uses `TurnCredentialsService` to return STUN always and Cloudflare TURN when key ID and API token are configured (read from properties with blank defaults, secret in `.env.example`). When unconfigured, it returns STUN-only with `turnAvailable=false`.

The 8-participant voice limit comes from `Group.MAX_REMOTE_MEMBERS` (8).

Why: relaying over group STOMP reuses story 11 auth and membership checks, and taking sender ID from the principal prevents spoofing. Degrading to STUN-only lets the endpoint work before Cloudflare credentials exist. Tests verify routing and TURN config with `SimpMessagingTemplate` and `ArgumentCaptor` mocks instead of live sockets.

---

## 2026-09 | Song deletion reversed: a song is independent of any playlist, never deleted for having zero

Decision: `PlaylistService.deleteSong` only unlinks the playlist join row and never deletes the `Song` row, even when zero playlists remain. `checkSongBelongsToPlaylist` replaces filtering `song.getPlaylists()` in memory with `SongRepository.existsByIdAndPlaylistsId`.

Why: a song is an independent catalog entity, and zero playlists is a valid state. Using a direct existence query avoids loading every playlist a song belongs to.

---

## 2026-09 | Story 14's song search is catalog-wide, backend built first

Decision: `GET /api/songs/search` searches the entire `songs` table as an authenticated top-level route without `PlaylistService` membership checks. Queries matching a bare YouTube ID or link (`watch`, `youtu.be`, embed URL via server-side `YoutubeLinkParser`, matching `AddSongForm.tsx`'s `extractYoutubeId`) match by exact YouTube ID; otherwise queries run a case-insensitive keyword search across title and artist. Frontend integration waits for story 28.

Why: duplicate prevention requires searching the full catalog, matching story 16's `VERIFIED` dedup scope.

---

## 2026-09 | Story 16 built: pgvector duplicate detection, similarity threshold, AI microservice database client

Decision: `resolve_metadata` in `metadata/service.py` runs pgvector dedup before source fetching and LLM synthesis. It normalizes `artist + title` (lowercase, no diacritics or punctuation, collapsed whitespace), embeds it with `text-embedding-3-small`, and checks cosine distance against `VERIFIED` songs. A distance `<= 0.08` (~0.92 cosine similarity) reuses the existing song and skips the LLM call. Check failures fall back to no match so the pipeline still runs.

Migration `V7__enable_pgvector_and_add_song_embedding.sql` enables `vector` and adds `embedding vector(1536)` with an HNSW cosine index on `songs`. `backend/docker-compose.yml` and Testcontainers switch from `postgres:18-alpine` to `pgvector/pgvector:pg18`. `ai/app/dedup/database.py` connects via `database_url` using pure-Python `pg8000` (avoiding `psycopg` native DLL blocks on Windows) and executes DML only, obeying `CLAUDE.md`'s schema rule. `store_verified_song_embedding` is built and tested, waiting for story 18 promotion hooks and story 15 multi-playlist review.

Why: 0.08 cosine distance is a conservative starting threshold before production data exists, and swallowing check errors prevents optimization failures from breaking submissions.

---

## 2026-09 | Owner leave and ownership transfer: leadership passes automatically, and the owner can hand it off at any time

Decision: a playlist owner can leave anytime. If other members remain, the earliest-joined member becomes owner automatically. The owner can also transfer ownership to any member through a dedicated endpoint while keeping their own membership without owner rights.

Why: blocking owner departure forced kicking everyone else first. Join-order promotion picks a deterministic successor, and explicit transfer supports planned handoffs.

---

## 2026-09 | Story 38 observability: everything short of the account-dependent pieces built now, degrading safely to no-op without credentials

Decision: build all account-independent observability now, leaving third-party account creation and live wiring for later:
- Metrics and health: Core uses `spring-boot-starter-actuator` and `micrometer-registry-prometheus` (`/actuator/health`, `/actuator/prometheus`). AI uses `prometheus-fastapi-instrumentator` (`/metrics`, `/health`).
- Tracing: Core uses `opentelemetry-spring-boot-starter` (`io.opentelemetry.instrumentation:opentelemetry-instrumentation-bom` 2.30.0), disabled by default via `otel.sdk.disabled=true` until `OTEL_SDK_DISABLED=false`. AI uses `opentelemetry-instrumentation-fastapi` with a `TracerProvider` that exports only when `OTEL_EXPORTER_OTLP_ENDPOINT` is set.
- Errors: `sentry-spring-boot-4` and `sentry-sdk` (`sentry_sdk.capture_exception`) no-op when no DSN is set. Source fetch and OpenAI failures log distinctly and report to Sentry instead of disappearing into `status="ERROR"`.
- Logs and correlation: both services write one JSON log line per entry (timestamp, level, logger, message, request ID, trace/span ID) to stdout. Core uses a custom Logback encoder to avoid Jackson conflicts on Spring Boot 4. `CorrelationIdFilter` (Core) and `CorrelationIdMiddleware` (AI) attach `X-Request-Id` as `request.id` on spans. `ClientHttpRequestInterceptor` forwards it from Core to AI.
- Dashboard: `observability/grafana/hittiguess-overview-dashboard.json` defines request rate, error rate, and latency panels.

Why: safe no-op defaults let instrumentation run and pass tests in every environment before live Grafana Cloud, Sentry, or production uptime accounts exist.

---

## 2026-09 | Story 38's account-dependent pieces built: Grafana Alloy for metrics, OTLP for logs, two real bugs fixed

Decision: connect the live Grafana Cloud and Sentry accounts:
- Metrics: a Grafana Alloy container (`observability/alloy/config.alloy` in `backend/docker-compose.yml`) scrapes `/actuator/prometheus` and `/metrics` via `host.docker.internal` and remote-writes to Grafana Cloud Prometheus.
- Logs: ship logs through Grafana Cloud's OTLP gateway alongside traces. Core adds `OpenTelemetryAppender` (`opentelemetry-logback-appender-1.0` via `opentelemetry-instrumentation-bom-alpha`). AI adds `LoggingHandler` (`opentelemetry-instrumentation-logging`).

Fixes from live verification:
- `tracing.py` now appends `/v1/traces` and `/v1/logs` explicitly to `settings.otel_exporter_otlp_endpoint` for `OTLPSpanExporter`, because `pydantic-settings` loads `.env` into `Settings` rather than process env vars for the SDK's path auto-resolution (fixing silent 404s).
- AI attaches the OTLP log handler to the `"app"` logger (`logging.getLogger(__name__)` hierarchy) rather than the root logger, preventing an infinite loop where `urllib3` exporter HTTP logs trigger new exports.

Why: Alloy keeps metrics-push code out of host processes, and unified OTLP avoids separate Loki credentials.

---

## 2026-09 | Story 44 built: TEST role, Spring profiles as the environment mechanism, startup guard instead of a CI check

Decision: wire `spring.profiles.active` to `APP_ENV`. `EnvironmentGuard.isProduction()` wraps `Environment.acceptsProfiles` as the single definition of production used by `TestRoleAccessGuard` and `TestAccountSeeder`. `TEST`-role guardrails disable behavior only when `isProduction()` is true, regardless of whether `TEST` rows exist. `ProductionTestAccountStartupGuard` checks at startup instead of a CI job. Test credentials are documented in `docs/DEV_SETUP.md` until story 36's `CONTRIBUTING.md` merges.

Why: Spring profiles (`@Profile`, `Environment`) compose natively (verified on Spring Boot 4.1) and reuse `APP_ENV` alongside `CookieUtil` (`app.env`). A startup guard inspects the real production database, which CI cannot reach.

---

## 2026-09 | Story 37 built: song attribution survives account deletion, legal pages are markdown for now

Decision: make `Song.addedBy` nullable (`V11__make_song_added_by_nullable.sql`) and update `SongDTO.addedBy` and `SongMapper.toDTO`. Account deletion sets `addedBy` to null instead of failing or deleting songs. `deleteUser()` reuses `leavePlaylist()` rules via a shared `departFromPlaylist` helper that deletes membership rows directly through `PlaylistMembershipRepository` before deleting the user (avoiding Hibernate flush FK violations on non-null `user_id`).

`GET /api/users/me/export` and `PersonalDataExportService` (separate from PDF `ExportService`) return account fields, playlist memberships, and submitted songs. Privacy policy and terms of service live at `docs/legal/privacy-policy.md` and `docs/legal/terms-of-service.md`. Cookie consent waits for story 34.

Why: songs outlive playlists and submitters; reusing departure rules avoids duplicate ownership logic, and Next.js legal pages wait for story 28.

---

## 2026-09 | Story 36 built: open-source collaboration readiness

Decision: `CODE_OF_CONDUCT.md` adapts Contributor Covenant 2.1 with enforcement routed to the maintainer's email. `CONTRIBUTING.md` documents the three required dev secrets (`YOUTUBE_API_KEY`, `OPENAI_API_KEY`, `INTERNAL_SERVICE_API_KEY`) plus `DISCOGS_CONSUMER_KEY` and `DISCOGS_CONSUMER_SECRET` (production source from story 25 that falls back safely when unset). Unused variables in `ai/.env.example` (DeepInfra client from story 18, Wikidata/Wikipedia bot logins, spike providers) are omitted from setup docs because `resolve_metadata` does not call them yet.

Why: Contributor Covenant is standard, and documenting only active secrets avoids confusing contributors with spike-only keys.

---

## 2026-09 | Story 27 built: Bucket4j for the core service, a hand-rolled sliding-window limiter for the AI microservice

Decision: Core adds `bucket4j-core` in `RateLimitingFilter` after `JwtAuthenticationFilter`. General requests allow 60/minute keyed by user ID (or socket IP). `/auth/login` and `/auth/register` always key by socket IP at 5/minute. Both ignore `X-Forwarded-For` because no reverse proxy exists yet. `SongMetadataService` keeps its single-in-flight gate on `/api/metadata/song`. All 429 responses now return `ErrorResponse` (`RateLimitExceededException` replaces `ResponseStatusException`/`ProblemDetail`).

AI adds an in-memory sliding-window limiter (`app/rate_limit.py`, no `slowapi` dependency) on `/metadata/resolve` at 30/minute by client IP, checked before `X-Internal-Api-Key`. Both services use in-memory state because each runs one instance.

Why: one servlet filter covers every endpoint consistently, IP keying prevents unauthenticated bypass, and AI's own limiter protects against key-guessing calls.

Note, 2026-11-13: partly superseded by 2026-11-06 (per-endpoint auth limits) and 2026-11-01 (proxy header handling). Bucket4j, the single filter, the 60/minute general limit, the 429 shape, and AI's `/metadata/resolve` limit still stand.

Note, 2026-12-30: partly replaced. Now the per-address limit on `/metadata/resolve` is gone, and Bucket4j is at 8.24.0.

---

## 2026-09 | Story 33: analytics store is a second Postgres database, not a new store technology

Decision: provision the story 42 analytics store as a second Postgres service (`analytics-db` alongside `db` in `docker-compose.yml`). It has its own `DataSource`, `Flyway`, and `JdbcTemplate` in `AnalyticsDataSourceConfig`, using `db/analytics-migration` separate from `spring.datasource` and `V1-V10`. Schema is one `analytics_events` table (event type, timestamp, JSONB payload) with typed payload records in code. A daily `@Scheduled` sweep (matching `GroupExpirySweeper`) enforces retention (default 180 days via `analytics.retention.days`). Story 34 will wire write callers.

Why: reusing Postgres avoids new container and client tooling while isolating connection pools and migrations. JSONB avoids schema migrations per new event type.

Note, 2026-12-30: partly replaced. Now retention is 365 days.

---

## 2026-09 | All frontend work consolidated into story 28; every other story is backend-only

Decision: story 28 owns all frontend pages, components, WebRTC browser code, and frontend tests. Other stories (including 9, 12, and 13, alongside 10, 11, 14, and 46) are backend-only; their frontend tasks remain listed for traceability without gating backend completion.

Why: building gameplay UI in pieces before story 28's design system exists would force rewriting it.

---

## 2026-09 | Story 34 abuse-visibility event writes are stubbed until story 34 ships

Decision: abuse-visibility events (story 41 injection flags, story 17 report submissions, story 27 rate-limit breaches) write a structured log stub marked `TODO: story 34` until story 34 (Phase 3) replaces them with real analytics writes.

Why: stubs keep earlier stories testable without blocking on or pulling forward Phase 3 analytics.

---

## 2026-09 | Story 41 flagged-injection submissions are rejected outright; story 26 cache skipped

Decision: reject prompt-injection-flagged submissions outright (still writing the stubbed abuse event) rather than sending them to manual review. Skip story 26 (metadata result caching) because story 40's YouTube-ID lookup and story 16's pgvector check already cover repeats, leaving only rare same-ID double-submit bursts at 100-200 users.

Why: injection attempts show intent, and false positives can resubmit. Rare burst duplicates do not justify cache invalidation complexity.

---

## 2026-09 | Story 17 report resolution: uphold semantics without a re-resolution pipeline

Decision: upholding open reports marks them upheld and moves `UNVERIFIED` or `MANUAL_ENTRY` songs to `MANUAL_ENTRY`. Locked songs (`VERIFIED`, `NEEDS_REVIEW`) keep their year and status unchanged. Dismissing reports leaves the song unchanged. Confirmations apply only to `NEEDS_REVIEW`/`MANUAL_ENTRY`; reports apply to all tiers including `VERIFIED`.

Why: without story 40's re-resolution pipeline, `MANUAL_ENTRY` is the manual fix path, while reusing `PlaylistService.EDITABLE_VERIFICATION_STATUSES` protects locked years. Abuse-event logs stay stubbed until story 34.

Note, 2026-12-30: partly replaced. Now an admin can also correct a locked song.

---

## 2026-09 | Story 13 group chat: history bound, deletion cascade, and where the length limit lives

Decision: store group chat in `chat_messages` (`ChatMessage`: `group_id`, `sender_id`, `content`, `created_at`; migration `V14`), scoped to the group lifetime. `GroupChatController` handles `/app/groups/{groupId}/chat`; `ChatService` saves and broadcasts via `SimpMessagingTemplate` and `ObjectMapper` (like `GroupBroadcastListener`) to `/topic/groups/{groupId}/chat`. `GET /api/groups/{groupId}/chat/messages` returns the latest `HISTORY_PAGE_SIZE` (50) messages newest-first to members only.

Deletion uses database `ON DELETE CASCADE` on the group FK instead of `@OneToMany` on `Group`. `ChatService` enforces the 500-character limit (`ChatMessage.MAX_CONTENT_LENGTH`) because STOMP skips `@Valid`. `RateLimiterRegistry` limits sends to 5 per 10 seconds per group and user, writing the `TODO: story 34` event via `AbuseVisibilityEvents` on breach. Chat UI stays in story 28.

Why: fixed-page history fits short-lived overlays, DB cascades avoid loading messages into memory on expiry, and shared STOMP/limiter patterns avoid duplicate infrastructure.

---

## 2026-09 | Story 45 import from playlist: reuse existing mechanisms, defer the public-source path

Decision: `POST /api/playlists/{playlistId}/imports` links songs from a source playlist ID in the body into the target path playlist via `song_playlists` and `Playlist.addSong`, skipping duplicates. Requires `PlaylistAccessService.requireRead` on source (owner or member) and `requireWrite` on target, with no schema changes. Public-source (`isPublic`) support waits for story 30, and frontend UI waits for story 28.

Why: copying catalog songs is a join-table link operation, and `Playlist.isPublic` belongs to story 30.

---

## 2026-09 | Story 30 backend: the difficulty model lives in the core service, computed on the fly, with the play-data tier scaffolded

Decision: build the difficulty model in Core (`org.dariusturcu.backend.difficulty`), computed on the fly with no new schema or `SongDifficulty` table (`SYSTEM_REFERENCE.md` entry left unbuilt). `RoundRepository.aggregatePlacementStatsBySong` supplies live play stats from story 10 rounds.

`SongDifficultyScorer` outputs a `[0, 1]` score (lower = easier), blending correct-placement complement with a Wikidata sitelinks proxy weighted by round count, defaulting to neutral midpoint with no data. All weights and thresholds are named heuristic constants awaiting real play data. `DifficultyTunedSongSelector` filters verified songs into tiers using group rules (`GAME_DESIGN.md`): Easy = minimum player score, Medium = median, Hard = average. Empty catalogs or unmatched tiers return empty lists.

Deferred pieces:
- `wikidata_sitelinks_count` persistence (currently only in `ai/spikes/wikidata_spike.py`, not `ai/app/metadata/`); scorer uses an `Optional` seam until story 23 persists it and adds the international-scope filter.
- `PersonalizedDifficultyPredictor` is wired with `AggregateBaselinePredictor`; trained collaborative filtering awaits real `Guess` history.
- Generation endpoints, `Playlist.isPublic`, and UI wait for subsequent story 30/28 work.

Why: on-the-fly queries avoid refresh jobs, heuristic constants avoid fabricated tuning, and clean interfaces isolate deferred persistence and ML.

---

## 2026-09 | Betting targets the active player's shared timeline, one bet per interval, not one bettor per round

Decision: supersede the single-bettor-per-round model above. Players bet against the active player's timeline during the 15-second window. Multiple players may bet concurrently on distinct gaps, excluding the active player's gap, at most one bet per gap and one bet per player (excluding active player and DJ). Tokens deduct immediately on acceptance.

A `Bet` entity (`round`, `player`, `position`, `placedAt`) replaces `Round`'s `bettorPlayer`/`betPosition`/`betPlacedAt` columns. Unique constraints on `(round_id, position)` and `(round_id, player_id)` in `bets` enforce concurrency via `BetRepository.insertBet` (`INSERT` catching `DataIntegrityViolationException`), replacing `RoundRepository.tryAcceptBet`'s conditional `UPDATE`. If the active player is wrong and a bettor sits on the true gap, that bettor wins the card placed automatically in their own timeline; all other bettors lose their tokens.

Why: confirmed by owner review; shared-timeline betting allows multiple spectators to wager on the same round.

Note, 2026-12-30: partly replaced. Now the betting window is 30 seconds.

---

## 2026-09 | Story 40: playlist-link expansion lives in the AI microservice, progress is a per-user STOMP channel

Decision: expand YouTube playlists (`playlistItems.list`) in the AI service (`fetch_playlist_video_ids` in `ai/app/metadata/sources/youtube.py` paginating `nextPageToken`) via internal `POST /metadata/playlist-video-ids` (`X-Internal-Api-Key`, matching `/metadata/resolve`). Core calls it through `PlaylistExpansionService`, merging and deduplicating submitted links for `BulkImportService.importImmediately` and `CatalogSeedingService.enqueue` (`AdminCatalogSeedingRequest`). Invalid links or fetch failures throw `PlaylistImportException` (HTTP 400 in `GlobalExceptionHandler`).

Bulk-import progress (`ImportPlaylistProcessingDark.dc.html`) streams per user: `BulkImportService` publishes `BulkImportProgressEvent`, and `BulkImportProgressListener` sends to `/user/queue/bulk-import-progress` via `SimpMessagingTemplate#convertAndSendToUser` (registering `/queue` alongside `/topic` in `WebSocketConfig` for `UserDestinationMessageHandler`). Admin seeding (`AdminCatalogBacklogDark.dc.html`) stays synchronous without per-item progress.

Why: AI already holds the YouTube API integration, `PlaylistExpansionService` avoids duplication, and per-user STOMP beats polling for live row updates.

---

## 2026-09 | Story 30 public playlists: publish/unpublish, browsing, and saving without membership

Decision: add `Playlist.isPublic` (default `false`, migration `V15`) with owner-only `POST /api/playlists/{playlistId}/publish` and `POST /api/playlists/{playlistId}/unpublish` gated by `PlaylistAccessService.requireOwner` (matching `updatePlaylist` and member endpoints). Extend `PlaylistAccessService.requireRead` to allow public playlists, which unlocks reading and story 45 `PlaylistImportService` imports automatically.

`GET /api/playlists/public` returns `PublicPlaylistSummaryDTO` (`id`, `name`, `color`, `songCount`, `owner` as `UserSummaryDTO` like `SongDTO.addedBy`), leaving `PlaylistSummaryDTO` unchanged. `SavedPlaylist` (`user`, `playlist`, `savedAt` in `saved_playlists` with unique `(user_id, playlist_id)`) provides bookmarking via `POST`/`DELETE /api/playlists/{playlistId}/save` and `GET /api/users/me/saved-playlists`, separate from `PlaylistMembership` and `PlaylistBan`. Saving a non-public, own, or already-saved playlist throws `ConflictException` (matching `PlaylistService`, `UserService`, `joinPlaylist`).

Why: extending `requireRead` keeps one access path, and a separate `SavedPlaylist` entity avoids mixing bookmarks with membership grants (`PROJECT_STATE.md` story 30 stays open for difficulty generation).

---

## 2026-09 | Admin report resolution can override a locked song, superseding the uphold-only lock rule

Decision: replace `POST /api/admin/song-reports/{songId}/uphold` with `POST /api/admin/song-reports/{songId}/resolve`, taking `ResolveReportRequest` (nullable `correctedYear` and required `verificationStatus` of `VERIFIED`/`NEEDS_REVIEW`/`MANUAL_ENTRY`). Resolving marks open reports upheld and applies the admin's year and status unconditionally, including on `VERIFIED` songs. This supersedes the uphold-only lock rule for this admin action and removes `EDITABLE_VERIFICATION_STATUSES` from `SongReportService`. All other paths still respect `VERIFIED` locks.

Why: `docs/design/source/AdminReportQueueDark.dc.html` submits year and status edits together on `VERIFIED` songs, confirmed by the owner as the manual override path when story 40 re-resolution is absent (extending story 17/18 rules).

---

## 2026-09 | Test account seeding grows from one account to three

Decision: `TestAccountSeeder` (story 44) seeds three `TEST`-role accounts (`test-agent-1`/`2`/`3@hittiguess.local`) idempotently via `seedTestAccounts()` iterating a `List<TestAccount>` and calling private `seedTestAccount()`.

Why: multiplayer testing needs three simultaneous browser sessions (DJ, active player, other player) with separate cookies and WebSocket connections.

---

## 2026-09 | Story 50 auth hardening: login blocks unverified accounts, totpSecret stays a plain column, and the 2FA login step uses a scoped JWT

Decision:
- Email verification: unverified local accounts (`emailVerified=false`) cannot log in; `AuthService.login` throws `EmailNotVerifiedException` (HTTP 403, distinct from `BadCredentialsException` 401). `POST /auth/register` creates the account, sends verification email, and returns `AuthResponse` with no cookies. Migration `V18` backfills existing accounts to `emailVerified=true`, then sets default `FALSE`.
- TOTP storage: `User.totpSecret` stays a plain column (matching `JWT_SECRET`, `User.password`, and `RefreshToken` reliance on DB security) and is never serialized in any DTO or response.
- Pending 2FA token: `JwtUtil.generateTwoFactorPendingToken` issues a 5-minute JWT (`jwt.two-factor-pending-expiration`) carrying `userId` and `tokenType: "two_factor_pending"`. `JwtAuthenticationFilter` rejects it (reads `access_token` cookie only, skips `/auth/**` except `/auth/2fa/setup`, `/confirm`, `/disable`); only `AuthService.verifyTwoFactor` accepts it.
- Rate limits: add `/auth/resend-verification`, `/auth/password-reset/request`, and `/auth/2fa/verify` to `RateLimitingFilter`'s strict IP bucket alongside `/auth/login` and `/auth/register` (not the 60/minute general bucket).

Why: blocking login closes unverified access cleanly without per-endpoint checks, plain `totpSecret` avoids one-off encryption infrastructure, and a scoped JWT avoids a pending-login database table.

Note, 2026-12-30: partly replaced. Now `totpSecret` is stored encrypted.

---

## 2026-09 | Story 28's retheme-only rule is superseded for pages whose mockup layout differs from the existing page

Decision: under `docs/FRONTEND_IMPLEMENTATION_GUIDE.md`, mockups govern both layout structure and styling. Rebuild existing pages to match mockup layouts whenever they differ (for example, narrow icon rail and cover-art grid vs full sidebar and text list), keeping shadcn primitives for controls, dialogs, and tables.

Why: retheming old layouts alone failed review because mockups are authoritative over existing code.

---

## 2026-09 | Metadata locks include corroborated Wikipedia and one-year source clusters

Decision: after the three structured sources miss an exact lock, extract Wikipedia as before. Promote to `VERIFIED` without four-source reconciliation when at least three of the four source years match exactly, or when at least three non-null source years fall within a one-year range (taking the earliest year). Earliest-candidate extraction stays unchanged.

Why: corroborated sources and one-year ranges stay within gameplay tolerance without paying for reconciliation, while requiring all available sources to fit the range prevents outliers.

---

## 2026-09 | Batch F keeps shadcn primitives as the interaction boundary

Decision: Batch F keeps shadcn and Radix primitives for accessible controls, dialogs, popovers, and form fields. Page-specific composition and design tokens provide the visual system. Components are replaced only when the required interaction cannot be expressed through the existing primitive.

Why: the primitives already provide keyboard behavior, focus management, and semantic defaults. Replacing them would duplicate tested accessibility behavior while making the visual design harder to keep consistent.

---

## 2026-09 | Story 30 sitelinks persistence: nullable count column, separate count fetch, unknown stays null

Decision: add nullable `songs.wikidata_sitelinks_count` (`V21`), populated by `SongResolutionService` and `PlaylistService`. The AI microservice fetches `sitelinks` only via `wbgetentities` for the matched track entity and passes it through `SongMetadataResult`, `AiMetadataContent`, and `SongMetadataResponse`. Failed lookups store `null` (never `0`), which the difficulty scorer treats as neutral midpoint. International cutoff and scorer minima keep their heuristic defaults until catalog data exists.

Why: fetching `sitelinks` separately keeps candidate searches small, and `null` avoids falsely tagging unknown songs as maximally obscure (`0`).

---

## 2026-09 | Pixel-art image rule: pixelized uploads stored as database bytes

Decision: store playlist covers and user avatars as normalized PNG bytes in Postgres (`playlists.cover_image`, `users.avatar_image`, `V25`) rather than hotlinking originals. Clients shrink uploads to a 32-pixel grid with smoothing off; the server validates decodable images up to 64x64 pixels and 256 KB, then normalizes to PNG. Cover writes require playlist write access; reads are public so image elements load without credentials. Default playlists show thumbnail mosaics, and default users show initials.

Why: storing tiny PNG bytes prevents broken external links and enforces size limits without adding external object storage.

Note, 2026-12-30: partly replaced. Now pictures keep a normal resolution, and 20 ready-made characters replace the initials. Storage in the database stays.

---

## 2026-09 | OAuth returnTo: additionalParameters round trip, validated on both ends

Decision: preserve `returnTo` across Google sign-in inside the OAuth2 authorization request. Login and register pages append a validated `returnTo` to `/oauth2/authorization/google`, the request resolver saves it in `additionalParameters` on the authorization cookie, and the success handler appends it to the redirect URL. Both ends validate same-origin absolute paths only, dropping invalid values.

Why: the authorization request cookie is the only state surviving the provider round trip, and validation on both ends prevents open redirects.

---

## 2026-09 | Export duplex interleave replaces the combined single-face mode

Decision: remove the combined card-and-answer face and add an interleaved duplex PDF: info page, matching mirrored QR page, repeating in natural order. Separate info and QR PDFs keep manual flip-the-stack sheet reversal; the interleaved PDF omits reversal so double-sided printers align fronts and backs in one pass.

Why: printing QR codes beside answers spoiled the game, and natural-order interleaving supports automatic duplex printing.

---

## 2026-09 | Group invite preview mirrors the playlist one

Decision: `GET /api/groups/invites/{inviteCode}/preview` returns member count and members without authentication, matching the playlist preview endpoint. Both join pages show an invalid-link screen on preview error instead of a placeholder form.

Why: invalid codes should fail before the user submits a join request.

---

## 2026-09 | Featured artists ride a structured list, not the title string

Decision: the precheck prompt extracts featured credits into `featured_artists`, keeping only the song name in the title. Java persists them as `FEATURED` song-artist rows after `MAIN` rows. Card rendering already handles both roles.

Why: keeping featured artists in the title leaks answers on card faces and forces fragile string re-parsing downstream.

---

## 2026-09 | YouTube import progress lives on its own page with a slim playlist banner

Decision: keep the YouTube import page open with a progress bar and per-song checklist instead of redirecting to the playlist. The playlist song list refetches as items finish, the sidebar links to the progress page, and the playlist banner shrinks to a one-line link there.

Why: redirecting away hid per-song progress, and thumbnail banners duplicated the sidebar and progress page.

---

## 2026-09 | Import progress resumes from storage, 404 alone means done

Decision: the YouTube import page initializes from the playlist's stored active-import job. Only HTTP 404 from the active-job poll marks completion; other fetch errors keep the last known list visible with a retrying note while five-second polling continues.

Why: stored jobs survive page reloads, and transient network errors must not look like finished imports.

---

## 2026-09 | Dedup match carries artist lists split by role

Decision: the verified-song similarity query aggregates artists into separate `main` and `featured` arrays instead of one comma-joined string. Match, precheck, and result schemas preserve both lists end to end; source queries and prompts join mains for display, and persistence writes one row per artist.

Why: comma-joining collapses roles and splits artist names containing commas incorrectly.

---

## 2026-09 | Public group preview exposes display identity only

Decision: the unauthenticated group invite preview maps members to a lean shape with display name, avatar, and admin flag. User ids, presence, voice state, and join time stay behind membership.

Why: the preview needs no auth by design, so everything it returns is public to anyone holding a code. The full member DTO was built for logged-in members, not for that audience.

---

## 2026-09 | STOMP subscriptions are authorized, and voice signals go to one user

Decision: `StompSubscriptionAuthorizationInterceptor` authorizes every STOMP `SUBSCRIBE`. `/topic/groups/{groupId}/...` requires group membership, `/topic/sessions/{sessionId}/...` requires session participation, and `/user/...` passes because Spring resolves it to the caller's session. Everything else, including direct subscriptions to resolved `/queue` paths, is denied. `VoiceSignalingController` sends signals to `/user/queue/groups/{groupId}/voice-signal` via `convertAndSendToUser` (rejecting non-member targets), leaving `/topic/groups/{groupId}/voice` for presence only. Supersedes the story 12 fan-out rule.

Why: authenticating `CONNECT` alone let signed-in users subscribe to other groups' topics and expose peer network addresses. User-destination routing already exists for bulk imports.

---

## 2026-09 | The AI service installs from a uv lockfile

Decision: `ai/uv.lock` (from `uv lock`) pins all direct, transitive, and dev dependencies for the AI service. CI installs with `uv sync --locked --extra dev` and runs tests with `uv run --locked`, failing if `pyproject.toml` drifts from `ai/uv.lock`. `pyproject.toml` keeps version ranges, and `uv lock` reruns whenever ranges change.

Why: unpinned `>=` ranges made builds non-reproducible and un-auditable, while `uv` uses the existing `pyproject.toml` and `.venv`.

---

## 2026-09 | Game sessions recover from restarts and no longer stall

Decision: players stay connected while any socket subscribes to the session round topic, and subscribing restores connection state. Starting requires at least `players * winCondition` songs, and an exhausted queue ends the game on current standings. Rounds have a 3-minute placement deadline; timeouts discard the card with no bets without marking the player `Left`. Skip betting is limited to eligible token-holding bettors and ends the window once all have bet or skipped. On startup, active sessions reschedule timers from stored round timestamps, reset players to disconnected until reconnect, and arm auto-abandon. Results persist in `session_results`. Guess outcomes go to the guesser only, and first correct artist or title broadcasts without revealing the answer.

Why: missing reconnect handling, in-memory timers/results, idle-turn hangs, and unconstrained skips broke live games; 3 minutes covers YouTube ads and matches lobby generation sizes.

---

## 2026-09 | Shared songs, covers, member identity, and results are access-checked

Decision: a song is editable directly only by users who can write every playlist holding it; others submit reports. Custom playlist covers require playlist read access. Per-group display names must be 1 to 30 characters with no control characters, and avatar URLs must be `https` Google profile images. Stored session results are readable only by users who played in that session.

Why: shared songs could otherwise be altered across playlists, public covers leaked private playlists, arbitrary avatar URLs enabled tracking, and sequential group IDs exposed results.

---

## 2026-09 | Imports are capped and metered, and group admins can remove members

Decision: both bulk and background playlist imports cap at 200 songs per request and 500 new resolved songs per user per UTC day. Quota is tracked in `import_quota_usage` and reserved atomically before paid lookups; existing catalog songs do not count. Bulk imports check target playlist write access first. Uploaded images reject oversized dimensions from headers before decoding pixels. Join codes allow 10 attempts per user per 10 minutes. Group admins can remove members while no session runs; removed users cannot rejoin, and their sockets close after commit.

Why: limits cap OpenAI/YouTube costs and prevent concurrent quota bypasses or brute-forced 4-letter codes, while closing sockets forces STOMP subscription re-authorization.

---

## 2026-09 | Batch 7 preserves explained refusals and hides unexpected failures

Decision: the global exception handler preserves `ResponseStatusException` status and reason, maps `AccessDeniedException` to 403, maps `IllegalArgumentException` to 400 with its message, and returns a generic 500 while logging unexpected failures. OAuth `returnTo` accepts only slash-prefixed paths without backslashes, control characters, or protocol-relative prefixes. Production startup requires a Resend API key; non-production skips email sending without logging token links.

Why: explicit refusals drive UI state while internal errors and access tokens must stay out of responses and logs, and browsers normalize backslashes in URLs.

---

## 2026-09 | Batch 8 uses response headers and transactional locks for low-risk hardening

Decision: the frontend sends a CSP allowing the API origin, WebSocket origin, YouTube thumbnails, Google avatars, self-hosted fonts, media blobs, Next inline scripts, and `unsafe-eval` in dev only. Production disables Springdoc. The `'unsafe-inline'` part of `script-src` is superseded by the 2026-12-16 per-request nonce entry below. The AI service rejects empty internal keys at startup, compares keys in constant time, and hides docs and metrics. CSV exports prefix formula characters with an apostrophe. Group joins lock the group row pessimistically via dedicated finders before checking capacity, leaving read-only invite previews unlocked.

Why: CSP matches runtime dependencies, pessimistic row locks serialize concurrent capacity checks, and the AI service has no public docs.

---

## 2026-09 | AI service metrics are served behind the internal key

Decision: the AI service exposes `/metrics` again, guarded by the same `X-Internal-Api-Key` check as its other routes. The Alloy scrape sends that header from `INTERNAL_SERVICE_API_KEY`, which it already loads from `backend/.env`. This supersedes the part of the batch 8 entry that disabled the metrics route.

Why: disabling the route stopped AI metrics from reaching Grafana. The key restricts the route to the scraper without a separate credential or port to manage.

---

## 2026-09 | Rounds are full passes, games end at a round's end, and guessing is one shot per field

Decision: a round is one full pass through active players (each `rounds` row is one turn), advancing the displayed round number when rotation wraps. Reaching the win target ends the game at the close of that round, not mid-round. Final standings use competition ranking so ties share places on cards, artists, and titles.

Players start with 2 tokens. Each turn allows one title guess. Artists are guessed one at a time: a correct artist counts and lets the player guess another, while a wrong or repeated artist ends artist guessing for that turn. The active player earns 1 token for matching the title plus at least one artist. On session end, the ended event carries the group ID, the group broadcasts open status, and the results screen reads the group from its URL. Supersedes the earlier both-artist-and-title token rule and single-turn round definition.

Why: playtests showed mid-round endings gave early turn-order players an extra turn and blocked ties, full multi-artist matching was too strict, unlimited guesses invited brute force, and session purges left refetching clients on 404.

---

## 2026-09 | LAN playtests with voice run behind a local HTTPS proxy, and the DJ's audio share starts from the YouTube click

Decision: voice LAN playtests run `scripts/lan-https-proxy.mjs`, a dependency-free Node HTTPS proxy using a `keytool` self-signed certificate. It forwards `/api/`, `/auth/`, `/ws`, OAuth handshakes, and API docs to Spring Boot and everything else to Next.js. Clicking "Open on YouTube to play" requests tab-audio capture first (using click activation), then opens YouTube in a named window without `opener` (phones keep a plain link). Signaling sockets connect before joining is announced. The voice sidebar stays 76px wide and appears only on the lobby or during an active call.

Why: `getUserMedia`, `getDisplayMedia`, and Clipboard APIs require a secure origin, one proxy avoids cross-origin TLS setup, a separate window keeps the picker visible, and pre-connecting sockets prevents dropped offers and 8-second retries.

Note, 2026-12-30: partly replaced. Now the DJ shares audio once, in the audio check before the game.

---

## 2026-09 | Every user YouTube import runs on the fast tier, in parallel, and the patient tier rechecks it

Decision: all YouTube imports (background playlist and bulk) resolve new songs via the fast tier regardless of batch size. The AI service exposes `/metadata/identify` (YouTube fetch, filter, verified-duplicate check, precheck LLM) and `/metadata/date-fast` (provisional year from the first free lane of MusicBrainz or Wikipedia+LLM, falling back to the other).

Core dispatches all `/metadata/identify` calls onto a bounded pool and immediately advances each song to `/metadata/date-fast` without waiting on other songs. AI paces source requests under locks; cooldowns pause shared pacers for all callers. Resolved songs link to the playlist immediately as `UNVERIFIED` and queue as `FAST_TIER_RECHECK` (or `USER_ADD_RECHECK` for manual adds) for patient-tier verification, showing both years in the admin backlog with a run-now drain. Songs undated by both lanes run the full pipeline once inline (one at a time within `/metadata/resolve`'s 30/minute limit). Existing limits remain: backend fast-tier rate pacing, >=5s import polling within Core's 60 req/minute limit, 200-song batch cap, and 500-song daily quota. Test account 1 is seeded as `ADMIN`. Supersedes the earlier claim that the fast tier lived only in spikes.

Why: playtests showed sequential patient-pipeline imports took minutes; streaming fast-tier results (90% spike accuracy) lets players start early while patient rechecks fix edge cases.

---

## 2026-10 | Production databases move from Supabase to Neon

Decision: both production Postgres databases (transactional core with pgvector, and analytics) move from Supabase to Neon. Production remains a single deployment with closed-beta access as a phase, keeping Azure Container Apps and Vercel unchanged.

Why: Neon Free suspends after 5 minutes idle and wakes automatically in ~0.5 seconds, whereas Supabase Free pauses after a week until manually restored. Neon Free also provides 1 GB per project (up from 0.5 GB on 2026-10-02) vs 500 MB on Supabase. Flyway histories and Spring datasource configs carry over, with Spring pool connection retirement configured before Neon's idle suspend.

---

## 2026-10-09: Playlist metadata and lobby design requirements

Decision: approved product requirements supersede older mockups, so design sources and the published canvas must match before serving as visual references. Keep Library and Explore filters, playlist member popups, import inside Add song, separate lobby playlist selection, and group-admin transfer confirmation with immediate permission updates.

New playlists store creation timestamps; existing playlists keep `null`. Song duration comes from the submitted upload's official YouTube metadata (including duplicates), remains nullable, and expires after 29 days via hourly cleanup without inference from titles or other uploads. Account/profile/settings UI, legal UI, stats, and export-scope updates stay deferred to a later documentation-review batch.

---

## 2026-10-09: Automatic YouTube duration refresh

Decision: replace hourly duration deletion with a 6-hour refresh sweep. Batch due video IDs (up to 50 per request) through official `videos.list` (`contentDetails`) without running the metadata pipeline. Successful lookups refresh timestamps; missing videos clear duration; failed lookups leave freshness unchanged for the next sweep and clear expired cached values.

Notes: `videos.list` costs 1 quota unit per batch up to 50 IDs, shared with new-song lookups. Refreshing 1 million evenly spaced videos every 29 days costs ~690 units/day (more with spikes or partial batches). No separate refresh cap exists yet.

---

## 2026-10-09: Gameplay feedback and voice presentation

Decision: gameplay keeps automatic reveal after betting, full-pass rounds, joint winners, and guessing closing on placement lock-in; opening YouTube does not start round timers (superseding older manual-reveal and first-to-target text).

The voice sidebar is a non-collapsing 76px rail shown on the lobby or during an active call, with Join at the top outside a call. It reuses voice peer connections for per-group avatars, speaking rings (excluding shared song audio), and mute/deafen indicators over a reliable ordered data channel that syncs on open and clears on peer close. Away state shows active player, round, own tokens, and current phase server deadline. Unlocked own turns trigger a clickable banner and one sound per turn across reconnects (after browser interaction). Token-drop feedback fires only on new token awards, separate from wrong-guess feedback, with reduced-motion support. Account and legal work stay deferred.

---

## 2026-10-09: Verified results populate the catalog independently of playlists

Decision: every new verified pipeline result enters the shared catalog immediately, even without preview confirmation, while playlist membership still needs an explicit action. Unverified previews stay temporary until submitted; imports and admin runs keep existing persistence. A 10-minute per-user/per-video preview cache avoids duplicate work on confirmation.

Verified duplicate responses return the existing song ID so Core links alternate uploads to that `Song` without altering its primary video, duration, metadata, or attribution. Primary inserts, alternate links, and playlist confirmations share transaction locks by YouTube ID. Provisional responses never downgrade verified songs.

Admin origin never bypasses the pipeline. The combined structured precheck handles extraction, classification, and injection detection, halting downstream fetches on rejection; 3-source locks skip Wikipedia and reconciliation only (superseding admin auto-trust and separate pre-LLM detectors). Automatic Topic searches, upgrade prompts, genre enrichment, and genre game modes are dropped (nullable genre columns stay for compatibility). Raw evidence storage, match-safety tuning, and gather timeouts remain outside this change.

---

## 2026-10-09 | Core game history, prepared difficulty, and one-year analytics retention

Decision: user-visible game history, stats, and prepared song difficulty scores live in Core rather than Analytics (superseding serving player history from Analytics). Compact game and participant summaries persist before session purge, remain participant-only after group expiry, keep ties and departures, and omit timelines, raw guesses, chat, and voice. Interrupted games do not count as wins. Account deletion removes identity fields, keeps anonymized participant rows while other participants remain, and deletes the summary once the last linked account is deleted.

Raw analytics retention increases from 180 to 365 days (covering research observations); anonymous per-song aggregates outlive raw expiry, and research identities obey account deletion. Difficulty scores compute in the background from analytics (cold starts use popularity; personalization stays deferred) and publish to Core. Lobby Confirm saves tier only; Start draws a pool of `connected players * win target * 3` without exposing previews or requiring analytics uptime. Contracts and tasks live in `SYSTEM_REFERENCE.md` and `TASKS.md`.

---

## 2026-10-09: Durable research delivery and prepared global selection

Decision: scored turns queue pseudonymous research observations inside the Core gameplay transaction. Analytics commits observation, retry key, and anonymous aggregate together before Core acknowledges, without making gameplay depend on Analytics uptime. Account deletion queues anonymization, removes Core identity mapping, and writes Analytics tombstones so late deliveries never restore identity. Raw observations expire after 365 days (even if still queued); anonymous aggregates survive.

Prepared Core difficulty uses popularity for new verified songs and retained placement aggregates for measured songs, refreshing every 6 hours and keeping prior scores if Analytics is unreachable. Start selects via tier and sampling-key index using a random pivot with wraparound, then shuffles. Confirm persists tier only; compact summaries outlive temporary sessions and groups; personalized models stay deferred.

---

## 2026-10-10 | Durable verified catalog embedding indexing

Core owns a versioned embedding queue and database triggers so every verified catalog save path, including verification upgrades and artist/title edits, schedules indexing after its transaction commits. Existing verified entries with missing embeddings enter the same queue. AI performs the embedding call through an authenticated internal endpoint, with bounded requests, leased jobs, retry backoff, and stale-result checks. A separate core scheduler invokes it only when work is due. Indexing does not delay submission requests or change playlist membership; similarity reuse begins once the embedding is stored.

---

## 2026-10-16 | Backfill and user imports run through seven persisted stage queues

Decision: split metadata backfill and imports into seven persisted stage queues (YouTube metadata, MusicBrainz, Discogs, Wikidata, Wikipedia, LLM reconciliation, embedding), leased at each stage's own pace and finalized once all required stages finish. Wikipedia queues only when MusicBrainz, Discogs, and Wikidata disagree. Core owns the job tables; AI workers lease jobs. Transient upstream errors retry with backoff without failing songs; permanent errors store the stage and reason. LLM usage has no cap and tracks estimated cost from official prices. Real YouTube quota with a user-import reserve replaces the fixed daily drain cap.

Why: the earlier synchronous single-call pipeline kept pacing in memory, idled fast sources behind slow ones, lost work on restarts, and failed songs permanently on transient outages.

Note, 2026-12-30: partly replaced. Now core leases the stage jobs and calls the AI service.

---

## 2026-10-16 | External API usage is recorded per day and priced on read

Decision: the AI service logs every YouTube Data API request, chat completion, and embedding call into Core's `api_usage_daily` table (one row per day, provider, and operation, storing call counts, YouTube units, and input/output tokens). YouTube days use Pacific time (matching quota reset); DeepInfra and OpenAI use UTC. Estimated costs calculate on read using dated price constants from provider pricing pages, so price corrections fix historical reads too. Recording runs off the request path and swallows errors so it never alters pipeline output or pacing.

---

## 2026-10-16 | The stage pipeline job engine reclaims leases lazily and pauses a stage on a rejected key

Decision: each stage lease call reclaims expired leases lazily with no background poll (avoiding extra queries that wake serverless Postgres). Lost leases count as failed attempts so crashing jobs eventually hit max attempts. Rejected API keys pause the stage and requeue the job without consuming an attempt. A partial unique index and video-ID advisory lock enforce at most one active run per YouTube ID.

---

## 2026-10-16 | AI stages share resolve functions and persist source pacing

Decision: internal stage endpoints reuse `resolve` functions for identification, source lookups, and reconciliation. Stage calls return sanitized failure causes, providers, and upstream statuses so Core can retry outages and pause rejected keys, while `resolve` keeps best-effort fallbacks. Wikipedia returns lead text with null earliest year; extraction stays in reconciliation to preserve call order and usage accounting. Exact 3-source locks still skip Wikipedia extraction and reconciliation.

Core owns `V45` `stage_pace`. AI reserves source slots via one atomic update and sleeps outside the database, persisting cooldowns across restarts. Stage calls reject pace waits over 30 seconds with HTTP 429 and `retryAfterSeconds` without reserving (`resolve` still waits). DB outages fall back to in-memory pacing with a 30-second DB retry window; response averages write asynchronously.

---

## 2026-10-16 | Admin pipeline reporting keeps skipped counts and protects songs used by games

Decision: Core migration `V46` stores skipped duplicate counts per import batch so empty submissions report known or already-queued videos. Queue and song controls stay admin-only; cancelling a batch stops `retry-all` from restarting its failed runs. Embedding controls pause the `V41` scheduler when the stage pipeline is enabled (missing terminal history and attempt cap remain unknown in the API).

Explicit admin song deletion removes playlist links, alternate IDs, reports, confirmations, and artists, and cancels unfinished runs for its video IDs, while blocking deletion if any active game round, card, or queue uses the song.

---

## 2026-10-16 | Pipeline stages overlap requests and wake after committed work

Decision: stage control rows enforce cross-process concurrency (default slots: YouTube identification 4, reconciliation 3, other metadata sources 2). Bounded executors run stage calls separately from the timer scheduler, draining up to 20 jobs per burst. Committed job creation and stage completion wake the next worker immediately, while retries schedule wake-ups. Recovery polling runs on startup, every 5 seconds while active, and every 10 minutes while idle (exceeding Neon's 5-minute suspend window, though other timers can still keep DB awake). AI stays one Uvicorn process with AnyIO worker threads raised to 100 so waits and upstream calls overlap while pace reservations stay serialized.

Admin averages measure 60-minute completed job duration; 10-minute throughput, duration, concurrency, and pace feed drain estimates (excluding uncreated downstream jobs). Core `V47` adds embedding claim/storage triggers (`V41` still lacks failure caps or terminal history). Successful jobs clear failure fields, and read paths hide stale failures on completed runs. `failedTries` and `maxTries` expose attempt counters cleanly; transient upstream failures log warnings without Sentry alerts.

---

## 2026-10-16 | The closed-beta gate is removed and the deployed app is fully accessible

Decision: remove the closed-beta gate (`NEXT_PUBLIC_CLOSED_BETA`, `BETA_ACCESS_PASSWORD`, `beta_access` cookie, `/closed-beta`, `/api/beta-access`, and cookie-redirect proxy logic) from the frontend. All visitors reach landing, `/login`, `/register`, and normal auth routes (`session_hint` proxy redirect and backend API auth remain). Landing restores signed-in redirects and CTAs to `/register` and `/login`.

Why: verification is complete and public access replaces the tester gate and legacy link (2026-10 Neon entry remains valid history for the beta phase).

---

## 2026-10-17 | Persisted stages are the only backfill and patient-recheck pipeline

Decision: remove the sequential backlog drain, daily song cap, scheduled sweeper, manual drain/status endpoints, and catalog-backlog page. Stage workers, completion, HTTP stage calls, and scheduling run unconditionally (ignore leftover `PIPELINE_STAGES_ENABLED` env var). Queue UI reads pipeline runs/jobs while `V41` handles embeddings and fast-tier previews/imports stay unchanged. Historical `pending_imports` rows remain readable with no migration or column drops. YouTube reserve, stage concurrency, polling, and pacing stay configurable.

---

## 2026-10-17 | Container Apps definitions are updated from the live definition

Decision: never send partial Container Apps YAML updates that only specify images and probes, because full-container replacement drops env vars, secret references, and resource limits. Build updates from the live container definition, verify no env vars were lost before applying, and roll back if the new revision fails health probes. `scripts/azure/apply-health-probes.ps1` follows this rule for startup, liveness, and readiness probes on both Core and AI.

---

## 2026-10-17 | Production reuses the local Sentry, Grafana, and Cloudflare credentials

Decision: production Container Apps reuse the local Sentry projects, Grafana Cloud stack, and Cloudflare TURN key. `scripts/azure/set-observability-secrets.ps1` syncs them from local `.env` files and verifies stored secrets. Metrics stay off in production until an Alloy container and internal metrics port exist.

Why: environment tags already separate telemetry without extra accounts, and Core's `/actuator/prometheus` requires auth (publicly exposing it belongs in its own security change).

---

## 2026-10-17 | DJ audio is shared once per match, and players can leave a running session

Decision: the DJ shares the entire screen with system audio once per match across all rounds and DJs, opening YouTube as a tab in the same window. Players can leave a running session to the lobby while the game continues; closed tabs or dropped sockets remove players from voice after 2 minutes.

Why: browser share prompts require user clicks, and picking a nonexistent tab misses audio, so one long-lived screen share avoids repeated prompts. Browsers without audio capture (like Firefox) cannot DJ. Players also needed a way to leave active games.

---

## 2026-10-18 | The song travels on its own connection, separate from voice

Decision: DJ song audio uses a separate WebRTC peer mesh that every session player joins as a listener, leaving voice chat for microphones only. Song tracks detach (rather than mute) outside the DJ's turn, streaming stereo Opus at 128 kbps with voice processing off; microphones keep noise suppression, noise gate, and optional RNNoise. Game screens (lobby, loading, rounds) fit the viewport without scrolling.

Why: sharing one call broke audio for non-voice players, muted the DJ's voice, triggered visualizers on speech, and distorted music; detaching prevents off-turn leaks.

---

## 2026-10-18 | Difficulty selection widens past the requested tier when that tier is short

Decision: session Start draws prepared songs from the requested tier first, then other prepared tiers, then international `VERIFIED` songs without prepared rows. Start fails only if the widened pool still cannot reach `connected players * target * 3`, reporting available vs required song counts.

Why: requiring a single tier band to fill the entire pool blocked Easy, Medium, and Hard games whenever one band was small, without showing counts.

---

## 2026-10-18 | The chat history endpoint stays newest-first and the panel reverses it

Decision: `GET /api/groups/{groupId}/chat/messages` returns pages newest-first. The UI reverses pages to render oldest-first with new messages at the bottom, scrolling down on open or arrival unless the user scrolled up. Sender avatars derive a stable color from sender ID, and timestamps use a 24-hour clock.

Why: paging contracts stay newest-first while chat reads bottom-up, and render-index colors shifted avatars on every new message.

---

## 2026-10-18 | Joining a group the caller already belongs to is idempotent

Decision: `POST /api/groups/join` returns the target group unchanged if the caller is already a member, without duplicate rows or join events. Belonging to a different group returns HTTP 409 prompting leave-and-retry. The join page displays server 409 messages directly and reserves `"That invite link isn't valid."` for missing codes (404 when deleted).

Why: surviving tab-closed memberships caused 409s on link reuse to show a misleading invalid-link error.

---

## 2026-10-18 | The game's song list is built and deduplicated at session start

Decision: at Start, both Difficulty-Based and Custom paths build one session-only song list, deduplicate by normalized artist+title key, shuffle it, and deal starting cards and the round queue.

Why: the unshuffled entity-distinct Custom query dealt identical opening hands across games and allowed duplicate song rows; loading screens already hide start latency.

---

## 2026-10-18 | Game screens fit the viewport and do not scroll

Decision: the group lobby, loading screens, and all round phases size to the viewport height without scrolling. Playlists, editor, import, explore, history, admin, auth, and results keep normal scrolling.

Why: fixed minimum heights taller than laptop screens covered round subtitles and pushed footer buttons off screen.

---

## 2026-10-18 | The frontend reports to Sentry

Decision: the frontend adds the Sentry SDK and initialises it from a DSN environment variable, recording share-outcome breadcrumbs alongside console logs. Initialisation is skipped when the variable is absent, so no DSN is committed.

Why: the share-outcome logging asks for a breadcrumb, and Sentry covers only the backend and the AI service today, so the frontend has no place to put one.

---

## 2026-10-19 | `main` is the only trunk and `dev` is retired

Decision: `main` holds production and is the sole target for pull requests, CI checks, and backend deploys. `dev` is deleted; `legacy` remains frozen. Earlier entries mentioning `dev` reflect history at the time.

Why: merging `dev` into `main` removed an unnecessary promotion step.

---

## 2026-10-28 | Countdowns run on the server's clock

Decision: every `RoundDTO` includes `serverTime` (creation timestamp). Clients compute deadlines against the median of their last five `serverTime` offsets without network-latency compensation (early by half a round trip, under 100ms in practice).

Why: skewed local clocks (e.g., 27 seconds behind) displayed wrong countdowns against server-published deadlines.

---

## 2026-10-28 | Starting a playlist session asks what to do with an existing group

Decision: Start session on a playlist creates a default group if the caller has none and opens the lobby with that playlist selected. Callers already in a group choose between using it or leaving it for a new one (leaving disabled during active games).

Why: previously only existing-group members reached a lobby, and switching groups must be an explicit user choice.

---

## 2026-10-28 | Pages render a loader while a redirect they know about is pending

Decision: pages with pending query-driven redirects render a loading state until navigation completes instead of flashing outgoing content. `proxy.ts` runs the `/` signed-in redirect using the `session_hint` cookie before page render.

Why: rendering outgoing UI before redirects flashed stale session, lobby, and landing screens.

---

## 2026-10-28 | Placement previews carry the card's position so every player sees the drag

Decision: the active player sends placement previews as phase (`IDLE`, `DRAGGING`, `DROPPED`), hovered gap, and card center in track-box fractions. Backend clamps fractions and relays `PLACEMENT_PREVIEW` unpersisted at up to 30 frames/second per player. Spectators render the same mystery card with audio bars: small floating (`IDLE`), full wobbling with 60ms transition (`DRAGGING`), or slotted (`DROPPED`).

Why: gap indices alone hid pre-drag movement, fractions scale across phone and 1440px screens, and rate caps protect the session topic.

---

## 2026-10-28 | Duration refresh treats a missing lookup time as due

Decision: the 6-hour duration refresh queries songs with a YouTube ID whose fetch time is null (returned first) or older than 29 days. Missing videos record the check timestamp with a null duration so they wait 29 days before retrying. Sweeps stop with a warning if a batch updates zero rows. Imports without durations keep null fetch times, and editing a song's video clears both duration and fetch time.

Why: SQL comparisons against `null` skipped legacy songs, missing videos otherwise saturated every batch, and the zero-row guard prevents infinite sweep loops.

---

## 2026-10-29 | Catalog rows that predate pipeline tracking are LEGACY, not UNKNOWN

Decision: songs with no pipeline run and no retained `pending_imports` row set `pipeline` and `addedByKind` to `LEGACY` (displayed as `"Before tracking"` in admin catalog) without inventing `added_by`. `UNKNOWN` applies only when queue evidence exists without naming the pipeline or adder, including historical `pending_imports` rows.

Why: showing `UNKNOWN` for pre-tracking songs looked like a bug when no tracking data existed.

---

## 2026-10-29 | MusicBrainz looks up tracks by the first main artist and finds parent albums through recordings

Decision: MusicBrainz queries use the first main artist from precheck and keep results whose normalized artist credit matches at least one main artist. Track candidates take top-scored original release groups, ignoring remix, live, or compilation groups even with higher scores. Parent albums resolve via the recording endpoint instead of release-group search, because YouTube omits album names. Eligible candidates are official Album or EP groups without compilation, live, remix, DJ-mix, mixtape, or demo secondary types, dated by the earliest release containing that recording. Soundtrack groups stay when credited to the song's artist. Supersedes banning the recording endpoint and always using release-group `first-release-date`.

Why: joined multi-artist queries missed 55 of 101 multi-artist songs, skipping recording lookups forced single dates onto album-first tracks, and keeping low-score hits let unrelated songs set wrong years.

---

## 2026-10-29 | Live placement previews validate against in-memory round state

Decision: `PlacementPreviewGate` caches each active session's preview state (`roundId`, active `userId`/`playerId`, timeline size) from committed `SessionBroadcastEvent` messages. `AWAITING_PLACEMENT` updates the entry; other statuses or `SESSION_ENDED` clear it. `GameSessionService.previewPlacement` validates sender, status, and gap bounds non-transactionally from memory, querying the DB once under a per-session lock only on cache misses (such as after restarts).

Why: 20 fps drags otherwise cost ~20 multi-query DB round trips per second against Neon for state that changes only at round boundaries.

---

## 2026-10-29 | Replacing a group is one server transaction, never two client requests

Decision: `CreateGroupRequest` and `JoinGroupRequest` accept `replaceCurrentGroup`. When true for an existing member, Core checks capacity, codes, and status, leaves the old group, and creates or joins the target in one transaction. Leave events broadcast only on commit, and running game sessions return a conflict error. The frontend sends one request instead of chaining leave then create/join.

Why: two separate requests left users stranded without a group if the second request failed.

---

## 2026-10-29 | Discogs masterless releases are kept only when no master-based candidate exists

Decision: Discogs searches use structured `artist`, `track`, and `type=release` parameters, match main artists, and exclude compilations, unofficial releases, and `"Various"` titles. Masterless release years act only as a fallback when zero master-based candidates exist across track and album queries.

Why: masterless rows often hold promo samplers or bootlegs with wrong early dates, while remaining useful for niche independent releases without masters.

---

## 2026-10-29 | One-year cluster lock requires at least two sources for the earliest year

Decision: in `_find_wikipedia_assisted_lock_year`'s one-year cluster path, pick the earliest year only when at least two sources report it. If only one source reports the earlier year, pick the year with the most sources (breaking ties toward the earlier year). The exact-majority rule (3+ identical years) stays unchanged.

Why: single earlier outliers often come from promo samplers or pre-release compilations.

---

## 2026-10-29 | Pipeline reruns propose year updates on verified songs instead of overwriting them

Decision: when a pipeline rerun finds a different year for an already `VERIFIED` song, store it in `proposed_release_year` and `proposed_at` without changing the song's release year or status. Matching reruns clear any pending proposal. Admins accept or dismiss proposals in the catalog; unverified songs still update directly.

Why: batch rechecks with updated heuristics should not overwrite verified songs without human review.

---

## 2026-10-29 | A rerun of a catalog video skips its own song in the duplicate check and runs as an admin recheck

Decision: `youtube-metadata` passes the video ID to the verified-duplicate check, which ignores songs already owning that ID as primary or alternate. Single-song reruns and catalog rechecks queue with origin `ADMIN_RECHECK` instead of `ADMIN_SEED` (displaying `FULL` pipeline without implying who added the song). Catalog rechecks queue each run in its own transaction.

Why: verified songs with embeddings previously matched themselves at distance zero, blocking proposals, and `ADMIN_SEED` mislabeled pre-tracking songs.

---

## 2026-10-29 | Pipeline completion guards against duplicate songs by normalized key

Decision: `PipelineCompletionService` computes a normalized key from the primary main artist and title and takes a Postgres transaction advisory lock on it before saving. If any song already holds that key (any status), link the video as an alternate YouTube ID instead of inserting a duplicate. `POST /api/admin/songs/{keepId}/merge/{dropId}` moves playlist links and alternate IDs and deletes the duplicate, locking both songs in ascending ID order and refusing songs in active games.

Why: identification-time dedup checked verified embedded songs only, letting parallel imports insert duplicate rows.

---

## 2026-10-29 | Songs store their normalized artist and title key for the completion guard

Decision: `songs.normalized_key` (`V52`, indexed, non-unique) stores `GameSongList.normalizedKey` of the first main artist and title, set on pipeline save, playlist add, and playlist edit, and backfilled on startup by `SongNormalizedKeyBackfill`. Completion lookups query the index directly. Normalization changes ship with a migration resetting `normalized_key` to `NULL` for startup recomputation.

Why: loading every song and artist per completed run scaled poorly during full rechecks.

---

## 2026-10-30 | A song's year is the earliest release two sources support, measured on a benchmark

Decision: define a song's year as its earliest release as a single, EP, or first album edition containing it. Discogs dates albums by the matching track-containing release rather than the master. Wikidata uses full-text search on title and first main artist across `en` and `mul` labels. MusicBrainz falls back to a word search accepting transliterated release titles.

The lock takes the earliest year supported by at least two of MusicBrainz, Discogs, Wikidata track date, and Wikipedia extraction (Wikidata album date votes only when MusicBrainz matches it). Wikipedia prompts use the same definition. When no source has a year, the video's upload year is proposed for review. Replaces the 2026-10-29 one-year cluster rule. Lock changes must make zero wrong locks on the 65-song `ai/benchmark` suite.

Why: catalog rechecks caught tracks added to later album editions where Discogs masters and Wikidata parent albums both reported the original album's earlier year, while short titles and `mul` labels missed Wikidata matches. Benchmark score improved from 61 correct / 1 wrong / 3 review to 64 correct / 0 wrong / 1 review.

---

## 2026-10 | Only browsers that can share system audio are offered as DJ, and groups start rotating

Decision: offer DJ sharing only on Chromium browsers on Windows, ChromeOS, or macOS from Chrome 141. Firefox, Safari, Linux Chromium, older macOS Chromium, and all phones or tablets (including iPad desktop mode via touch points) report audio capture as unsupported. DJ rotation skips unsupported players when another player can DJ, showing a dismissible lobby/game warning (and warning listeners if no DJ can share). The old flag letting all desktop browsers try is removed. New groups default to rotating DJ mode; existing groups keep their mode.

Why: capturing the screen with system audio before the YouTube tab exists is unsupported in Firefox (Mozilla bug 1541425), Safari (WebKit bug 186294), and Linux or older macOS browsers. Chrome 141 on macOS 14.2+ was confirmed by developer testing. Fixed DJ defaults would stall games on unsupported browsers.

---

## 2026-10-30 | A request rejected for a replaced CSRF token is retried once

Decision: the frontend response interceptor retries a request once on HTTP 403 when its message names the CSRF token, re-reading `XSRF-TOKEN` on the retry. Other 403s and failed retries return as is.

Why: parallel post-login requests can replace `XSRF-TOKEN` before an early mutation (such as reporting audio capability) arrives, leaving mobile devices falsely eligible as DJ.

---

## 2026-10-30 | Two-against-two year ties get no automatic tie-breaker

Decision: when two sources report one year and two report a later year, lock the earlier year and fix errors manually in the admin drawer.

Why: measured on 308 labelled catalog songs, production scored 293 correct; preferring Wikipedia's side scored 293 (fixing some ties while breaking album-first songs), and preferring album-backed earlier years scored 294. A one-song gain does not justify special-case complexity.

---

## 2026-10-30 | Promo and regional pre-releases do not count as the release year

Decision: a song's release year is its first commercial single, EP, or album-edition release, excluding promos, samplers, and regional pre-releases. Because locks require two sources, single-source promo dates are ignored automatically.

Why: single early outliers are usually promos or bootlegs; two-source promo dates fall into the manual tie path above.

---

## 2026-10-30 | The year benchmark includes the production catalog

Decision: alongside 65-song `songs.csv` (kept offline in `tests/metadata/test_year_benchmark.py`), `ai/benchmark/catalog.csv` holds the production catalog (369 rows, 357 distinct songs, 308 labelled). `OBSERVATIONS.md` logs scores, misses, and tie-breaker trials. On labelled catalog songs, the current lock gets 293 correct, 4 wrong, and 11 for review (up from 256 correct and 48 for review).

Why: 65 songs were too few to measure niche and non-English behavior before shipping rule changes.

---

## 2026-10-30 | The public launch is gated by an ordered release task list

Decision: `TASKS.md` tracks six ordered Release sections under story 56 (legal and compliance, site basics, security audit, reliability and operations, product polish, launch). Public launch waits until every task through Release 6 is checked or waived in this log. Tasks marked `Owner:` or sections headed `In progress` are skipped by agents picking work. Primary unblocking decisions are legal controller details, a domain contact mailbox, minimum age, launch mobile scope, and YouTube terms for relayed DJ playback.

Why: removing the closed-beta gate (2026-10-16) left legal drafts, account UI, public pages (including 404/sharing metadata), and security/ops audits unfinished before public announcement.

---

## 2026-10-30 | Every DJ shares once on an audio check before the game

Decision: starting a game opens group status `AUDIO_CHECK` (between `OPEN` and `LOCKED`) so members can join or leave live before creating the session. Rotating games require every connected member to pass the share test; fixed games require only the DJ (host can switch to a passing fixed DJ; zero capable players block start). The test passes once track level exceeds about `-40 dBFS` for 0.5 seconds; silent or audio-less shares fail immediately.

The song mesh keeps one peer connection per pair for the whole match, swapping the active DJ's track in via `replaceTrack` before reveal without renegotiating SDP or ICE. Running games pause when a required DJ stops sharing or reloads without a share (reported by browser events, not socket presence, so navigating the app works); phase timers reset to full deadlines on resume. If a fixed DJ leaves, the role moves to another capable non-active player (preferring a passing share, pausing if needed).

Why: per-turn share prompts interrupted rounds mid-song, and pre-checking all DJs catches unsupported browsers while groups can still pick a fixed DJ.

---

### 2026-10-31: Bulk accept and dismiss of proposed release years

Decision: `POST /api/admin/songs/proposals/accept` and `POST /api/admin/songs/proposals/dismiss` process up to 500 song IDs per transaction. Accept applies `proposed_release_year` and clears the proposal, skipping missing songs, songs without proposals, or songs in active games (returned in `skippedSongIds`). Dismiss clears proposals without altering years. Neither changes `verificationStatus`.

Why: catalog rechecks create hundreds of proposals, partial skips let valid batches proceed, and skipping active-game songs protects live matches.

---

## 2026-10-31 | Pausing a session when a required DJ disconnects

Decision: when a required DJ's socket disconnects, schedule a 10-second `DJ_DISCONNECT_GRACE` timer. Reconnecting clears the timestamp; expiry while still disconnected sets audio status to `NOT_SHARED` and pauses the session (detaching the song sender track and muting remote audio). Resuming uses the re-share and audio test flow.

Why: closed tabs cannot send client stop events; a 10-second grace window absorbs page reloads without stalling games indefinitely.

---

## 2026-10-31 | Reporting stopped audio share from the app shell

Decision: the app-shell active session widget subscribes to `song-capture.ts`. When a required sharer's share stops (via browser bar, window close, or navigation) on any non-session page, the shell posts `NOT_SHARED` to `POST /api/sessions/{sessionId}/audio-status` to pause the session immediately.

Why: capture streams outlived session-page unmounts, so binding stop listeners only inside `useSessionAudioShare` missed shares ended on other routes.

---

## 2026-10-31 | Persisting staged songs across backend restarts during audio check

Decision: persist staged song IDs for reviewed difficulty sets and custom starts in `group_staged_songs` (`(group_id, stage_position)` via `@ElementCollection` on `Group`), replacing in-memory `PendingSessionSongPool`. Clear staged IDs on session start or audio-check cancellation.

Why: backend restarts during `AUDIO_CHECK` wiped the in-memory pool and fell back to default playlists.

---

## 2026-10-31 | Full query refetch on STOMP reconnect

Decision: on STOMP reconnect, `useGameSessionRealtime` refetches session, guess state, round link-out, and completed results; `useGroupRealtime` refetches group, active membership, and chat history; `GroupChatOverlay` refetches history on connect. Refetching membership transitions removed players to the unavailable view and completed sessions to results.

Why: invalidating only session or group queries left guesses, link-outs, chat, and completion state stale after offline phase changes.

---

## 2026-10-31 | Return 204 No Content for absent active import job

Decision: `GET /api/playlists/{playlistId}/import-jobs/active` returns HTTP 204 No Content instead of 404 Not Found when no import job is active, with the OpenAPI client regenerated to match.

Why: normal polling with no active job previously triggered false 404 error logs in browser developer tools and console telemetry.

---

## 2026-10-31 | Song track attachment timing at DJ turn start

Decision: attach the DJ's captured song track to peer transceivers as soon as the player becomes DJ for the round, without pre-attaching earlier.

Why: persistent `sendrecv` Opus transceivers swap tracks immediately via `replaceTrack` during the 3-second round intro before YouTube opens, while pre-attaching risks leaking tab audio during the previous reveal.

---

## 2026-10-31 | Sound-bar canvas zoom scaling and reduced motion

Decision: `drawSoundBars` and `SoundBars` scale canvas backing dimensions by `window.devicePixelRatio` with a matching 2D transform, show a static resting pattern on silence, and hold that static pattern when `(prefers-reduced-motion: reduce)` matches. `SoundBars` redraws on resize, `ResizeObserver`, and media-query changes.

Why: `devicePixelRatio` scaling keeps bars sharp from 100% to 200% zoom, and reduced-motion support disables bouncing animations.

---

## 2026-10-31 | Account settings route and design artboards

Decision: the `/settings` route provides account management with profile and email editing (`PATCH /api/users/me`), personal data JSON export (`GET /api/users/me/export`), and account deletion behind typed username confirmation (`DELETE /api/users/me`). The design board includes dark and light artboards (`AccountSettingsDark.dc.html`, `AccountSettingsLight.dc.html`) registered in `canvas.json` and embedded into `hittiguess-design.html`.

Why: users require direct access to self-service profile updates, GDPR personal data exports, and irreversible account deletion without manual intervention. Typed confirmation matching the user's username prevents accidental account deletion while preserving an accessible native dialog experience.

---

## 2026-10-31 | Two-factor screens and second login step

Decision: `/settings` exposes two-factor controls alongside profile settings. Setup displays a TOTP QR code and secret, confirms a code, and issues one-time backup codes with copy and download buttons. Disabling requires current password or a verification code. `/login` handles `twoFactorRequired` with a second step accepting either a 6-digit TOTP code or a backup code.

Why: guided setup preserves recovery codes up front, disabling proves account ownership, and backup-code login protects access if an authenticator is lost.

---

## 2026-10-31 | Production deployment smoke test script and AI reachability check

Decision: `scripts/smoke-test-production.sh` checks production (`https://api.hittiguess.com` and `https://www.hittiguess.com`) for unauthenticated Core probes (`/actuator/health`, `/actuator/health/liveness`, `/actuator/health/readiness`), `/api/enums/countries`, TLS `/ws` STOMP handshake, proxy redirects (`/playlists` 307 to `/login` without `session_hint`, 200 with it), and `AiServiceHealthIndicator`.

Why: automates post-deploy checks across DNS, TLS, CORS, proxy auth, and inter-service routing.

Note, 2026-11-13: the AI reachability claim no longer holds. `PublicHealthController` (2026-11-06) checks the database only without an `aiService` component, so the script passes without contacting AI until replaced (open task in `TASKS.md`).

---

## 2026-10-31 | Core management port isolation, dashboard import tooling, and telemetry delivery verification

Decision: isolate Core management and Prometheus endpoints on internal port `management.server.port=${MANAGEMENT_SERVER_PORT:8081}`. `SecurityConfig` permits management-port requests for scraping while port 8080 hides Prometheus metrics and `PublicHealthController` serves `/actuator/health` and probes on 8080. `observability/alloy/config.alloy` and `scripts/hetzner/config.alloy` scrape `core:8081/actuator/prometheus` and `ai:8000/metrics`. `scripts/observability/import_dashboard.py` uploads `hittiguess-overview-dashboard.json`, `scripts/observability/setup_uptime_monitoring.py` configures uptime checks, and `scripts/observability/verify_telemetry_delivery.py` verifies Sentry, OTLP, and Prometheus delivery without printing any part of a secret.

Why: separating port 8081 lets Alloy scrape unauthenticated without exposing JVM metrics on public port 8080.

---

## 2026-10-31 | Data retention category lifetimes, database cascading, and automated retention sweepers

Decision: enforce `docs/legal/privacy-policy.md` retention limits via Core sweepers:
- Unverified accounts (`email_verified = false`): tracked via `users.created_at` (`V55`) and purged after 7 days by `AccountRetentionSweeper` (`AccountRetentionService`).
- Auth tokens: cascade FKs added to `refresh_tokens`, `password_reset_tokens`, and `email_verification_tokens`; hourly `TokenRetentionSweeper` (`TokenRetentionService`) deletes expired or used tokens.
- Pipeline runs: daily `PipelineRetentionSweeper` (`PipelineRetentionService`) deletes terminal runs (`DONE`, `FAILED`, `CANCELLED`) older than 30 days, stage jobs, and orphaned terminal jobs.
- Chat and analytics: group chat cascades on delete via `GroupExpirySweeper`; raw analytics retain 365 days via `AnalyticsRetentionSweeper`.

Why: enforces published privacy lifetimes and avoids orphan/FK errors on account cleanup.

---

## 2026-10-31 | Complete account deletion and privacy export coverage

Decision: `V56__cascade_user_deletions.sql` adds delete cascades on `two_factor_backup_codes`, `chat_messages`, `saved_playlists`, `members`, `players`, and `song_confirmations`, and makes `song_reports.reporter_id` nullable (`ON DELETE SET NULL`). `UserService.deleteUser()` clears chat messages, saved playlists, backup codes, and active group memberships (deleting sole-member groups and staged songs) before deleting the user, and publishes `AccountHistoryDeleted` to sync the history DB.

`PersonalDataExportService` and `PersonalDataExportDTO` export every category in `docs/legal/privacy-policy.md`: credentials/profile, registration timestamp, avatar bytes, 2FA status, owned/joined playlists and permissions, submitted songs, group membership, chat messages, game history, and research observations. Covered by `UserAccountDeletionIntegrationTest` (`DELETE /api/users/me`) and `PersonalDataExportIntegrationTest` (`GET /api/users/me/export`).

Why: GDPR compliance requires deleting all personal data across tables without leaving residual rows and exporting every promised category.

---

## 2026-10-31 | Cookie and browser storage audit and strictly necessary classification

Decision: document every cookie and browser storage key in `docs/legal/privacy-policy.md` as strictly necessary under ePrivacy Directive 2002/58/EC Article 5(3) and GDPR (no consent banner needed, zero ad/tracking cookies, Sentry sets no storage):
- Cookies: `access_token`, `refresh_token`, `session_hint`, `XSRF-TOKEN`, `sidebar_state`, `oauth2_auth_request`.
- `localStorage`: `theme`, `hittiguess-microphone-device-id`, `hittiguess-speaker-device-id`, `hittiguess-microphone-volume`, `hittiguess-speaker-volume`, `hittiguess-song-volume`, `hittiguess-noise-gate-sensitivity`, `hittiguess-rnnoise-enabled`, `hittiguess-active-playlist-import`.
- `sessionStorage`: `hittiguess-round-intro-seen-[sessionId]`, `hittiguess.audioShareWarningDismissed`, `bulk-import-progress-events`, `bulk-import-connection-state`.

`frontend/lib/cookie-and-storage-audit.test.ts` checks code references against the privacy policy list.

Why: strictly necessary authentication, CSRF, and explicit preference storage is exempt from consent banners when audited.

---

## 2026-10-31 | YouTube API Services compliance verification and policy checklist

Decision: update `docs/legal/privacy-policy.md` to reference YouTube API Services and Google Privacy Policy (`https://www.google.com/policies/privacy`), and `docs/legal/terms-of-service.md` to bind users to YouTube Terms of Service (`https://www.youtube.com/t/terms`). Confirm zero-embed playback via explicit link-out, 29-day duration refresh/wipe in `SongDurationRefreshService`, and 30-day purges of raw titles and channels in `PipelineRetentionService` and `PipelineJobRepository`. Keep thumbnails uncached from YouTube CDN, and restrict API calls to single-unit `videos.list` and `playlistItems.list` requests (giving 10,000 video imports and 500,000 batched durations per day headroom). Add the full checklist to `docs/ARCHITECTURE.md`.

Why: meets YouTube API Services Developer Policies Section III on attribution, ToS binding, 30-day retention, and player integrity.

---

## 2026-10-31 | Public credits and licences page and upstream terms verification

Decision: add `/credits` (`frontend/app/(marketing)/credits/page.tsx`) linked from the public footer, listing data providers, fonts, and client libraries verified against current licenses (`credits/page.test.tsx`):
- Data: MusicBrainz (`CC0 1.0` core, `CC BY-NC-SA 3.0` supplementary), Discogs (`"Data provided by Discogs"`), Wikidata (`CC0 1.0 Universal`), Wikipedia (`CC BY-SA 4.0` and `GFDL`, linking consulted articles), YouTube (API Services, ToS, Google Privacy Policy).
- Fonts: Bungee, Baloo 2, Space Grotesk, Kanit (`SIL Open Font License 1.1`).
- Client libraries: React, Next.js, Tailwind CSS, Radix UI, Lucide Icons, Sentry SDK, StompJS, RNNoise worklet (`MIT`, `ISC`, `Apache 2.0`, `BSD-3-Clause`).

Why: satisfies open-source, Creative Commons, and API attribution rules in one public page.

---

## 2026-11-01 | Comprehensive SEO metadata and robot indexing controls

Decision: configure metadata in `frontend/app/layout.tsx` with `metadataBase` from `NEXT_PUBLIC_APP_URL` (default `https://hittiguess.com`), title template `%s | hittiguess` (default `hittiguess | Multiplayer Music Guessing Game`), product description, root canonical `./`, and light/dark `themeColor` in `viewport`. Public pages (`/`, `/about`, `/credits`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`) export titles, descriptions, and canonicals. `(app)/layout.tsx`, `(join)/layout.tsx`, and `(auth)/oauth2/redirect/layout.tsx` set `{ robots: { index: false, follow: false } }`. Verified by `seo-metadata.test.ts`.

Why: makes public pages indexable with accurate previews while keeping private sessions, invite tokens, and OAuth callbacks out of search engines.

---

## 2026-11-01 | Dynamic robots.txt and sitemap.xml route generation

Decision: generate `robots.txt` (`frontend/app/robots.ts`) and `sitemap.xml` (`frontend/app/sitemap.ts`). `robots.txt` allows `/`, `/about`, `/credits`, `/login`, `/register`, `/forgot-password`, `/reset-password`, and `/verify-email`; disallows `/admin`, `/admin/*`, `/playlists`, `/groups`, `/history`, `/explore`, `/sessions`, `/settings`, `/playlists/join/*`, `/groups/join/*`, and `/oauth2/*`; and points to `/sitemap.xml`. `sitemap.xml` indexes public pages with priorities and change frequencies. Verified by `robots-and-sitemap.test.ts`.

Why: guides search crawlers to public pages and blocks traversal of authenticated or tokenized routes.

---

## 2026-11-01 | Email notification content compliance and contact address integration

Decision: update `EmailService` and `EmailConfig` so verification and password-reset emails send multipart HTML plus plain-text (`.text(plainTextBody)`), naming `hittiguess`, `contact@hittiguess.com` (`email.contact-address`), and the triggering sign-up or reset request (`EmailServiceTest`).

Why: plain-text fallbacks, clear sender contact info, and trigger explanations improve deliverability and spam compliance.

---

## 2026-11-01 | Endpoint authorization matrix and cross-user ownership verification

Decision: extract `SecurityConfig.PUBLIC_ALLOW_LIST` covering `/auth/**`, `/oauth2/**`, `/login/oauth2/**`, `/swagger-ui/**`, `/v3/api-docs/**`, `/api/enums/**`, `/api/playlists/invites/*/preview`, `/api/groups/invites/*/preview`, `/api/users/*/avatar`, `/api/ground-truth/**`, `/actuator/health/**`, `/health`, and `/error`. Gate `/auth/2fa/setup`, `/auth/2fa/confirm`, and `/auth/2fa/disable` on authentication, and `/api/admin/**` on `.requestMatchers("/api/admin/**").hasRole("ADMIN")` alongside `AdminAccessGuard`. `EndpointAuthorizationMatrixTest` walks `RequestMappingHandlerMapping` to verify `PUBLIC_ALLOW_LIST`, HTTP 401 on unauthenticated protected routes, HTTP 403 on `/api/admin/**` for normal users, and HTTP 403 on cross-user access across playlists, groups, sessions, songs, exports, and avatars.

Why: centralizing public routes and testing every live handler mapping catches accidental unauthenticated endpoints and enforces admin checks before controller binding.

---

## 2026-11-01 | CSRF exemption audit, cookie security posture, and state-changing rejection tests

Decision: extract `SecurityConfig.CSRF_EXEMPT_ENDPOINTS` covering `/auth/register`, `/auth/login`, `/auth/2fa/verify`, `/auth/verify-email`, `/auth/password-reset/**`, `/auth/refresh`, `/error`, `/oauth2/**`, and `/login/oauth2/**`. All authenticated mutations (`/auth/logout`, `/auth/2fa/setup`, `/auth/2fa/confirm`, `/auth/2fa/disable`, and `/api/**`) require CSRF validation. In production (`appEnv=prod`), `SecurityConfig.csrfTokenRepository()` sets `Secure=true`, `SameSite=None`, and `HttpOnly=false` on `XSRF-TOKEN` (development omits `Secure` and `SameSite=None` for localhost). Verified by `CsrfCookieDomainTest` and `CsrfSecurityTest` (HTTP 403 without token across `POST`/`PUT`/`PATCH`/`DELETE` on `/api/playlists`, `/api/groups`, `/api/admin/users/1/role`, `/auth/logout`, `/auth/2fa/setup`).

Why: cross-subdomain frontend/backend cookies need `SameSite=None; Secure` and CSRF protection on every session-mutating route, leaving exempt only pre-auth, token-proof, or path-scoped cookie rotation routes.

Note, 2026-12-30: partly replaced. Now the cookie uses `SameSite=Lax`.

---

## 2026-11-01 | CORS origins, explicit methods and headers, and foreign origin rejection

Decision: set production allowed origins in `application-prod.properties` to `https://hittiguess.com,https://www.hittiguess.com` and dev in `application.properties` to `http://localhost:3000`. `SecurityConfig` throws `IllegalStateException` if origins contain `*`. `corsConfigurationSource()` sets `allowCredentials=true`, max-age 3600 seconds, methods `GET, POST, PUT, PATCH, DELETE, OPTIONS`, allowed headers `Content-Type, Accept, X-XSRF-TOKEN, X-Request-Id, Authorization`, and exposed header `X-Request-Id`. Verified by `CorsIntegrationTest` (HTTP 403 for foreign origins and disallowed headers) and `SecurityConfigTest`.

Why: credentialed CORS forbids wildcard origins/headers, and explicit method/header allow-lists block unintended cross-origin access.

---

## 2026-11-01 | Rate limiting review, proxy header handling, and sensitive endpoint protection

Decision: configure distinct token buckets in `RateLimitingFilter`:
- Auth and recovery (IP-keyed, 5/min): `/auth/login`, `/auth/register`, `/auth/resend-verification`, `/auth/password-reset/request`, `/auth/password-reset/confirm`, `/auth/verify-email`, `/auth/2fa/verify`.
- Song add and import (user/IP-keyed, 10/min): `POST /api/playlists/*/songs`, `POST /api/playlists/*/imports`, `POST /api/playlists/*/import-jobs`, `POST /api/bulk-import`, `POST /api/bulk-import/expand`, `POST /api/metadata/song`.
- Reports and avatars (5/min): `POST /api/reports`, `POST /api/confirmations`, `PUT /api/users/me/avatar`.
- General HTTP: 60/min.

`server.forward-headers-strategy=native` lets Tomcat `RemoteIpValve` read `X-Forwarded-For` from trusted proxies only. STOMP limits enforce 5/10s on chat (`ChatService`), 30/s on placement drag previews (`GameSessionService`), and 30/10s per user on WebRTC signaling (`SongSignalingController`, `VoiceSignalingController`, throwing `RateLimitExceededException`). Verified by `RateLimitingReviewIntegrationTest`, `SongSignalingControllerTest`, `VoiceSignalingControllerTest`, and `ChatServiceTest` (HTTP 429 or rate-limit exceptions).

Note, 2026-11-13: partly superseded by 2026-11-06 regarding the shared 5/min auth bucket and the report/metadata routes. Song/import, avatar, proxy headers, and STOMP limits still stand.

Why: per-endpoint limits protect expensive AI/YouTube calls and auth routes, trusted-proxy extraction stops header spoofing, and STOMP caps prevent broker flooding.

---

## 2026-11-06 | Game session state changes serialize on the session row

Decision: every mutating `GameSessionService` entry point (HTTP/STOMP actions, socket connect/disconnect, and scheduled effects) locks the `game_sessions` row with `SELECT ... FOR UPDATE` before reading any session, player, or round state, holding it until commit. Timer effects look up the session ID with a scalar query first, verify their scheduled timestamp (`lockedInAt`, `bettingWindowEndsAt`, `scoredAt`, or `disconnectedAt`, matching `djDisconnectTimeoutEffect`), and return early on mismatch. Service timestamps truncate to microseconds (Postgres precision). Winning bets on a correct gap pick the earliest accepted `(placedAt, id)`.

Why: unserialized `READ COMMITTED` transactions checking `round.status` let concurrent skip actions and timers score the same round twice; timestamp matching prevents stale timers from firing after pauses.

---

## 2026-11 | Playlist access, email change, case-insensitive identity, and fail-closed environment

Decision:
- Playlists: non-owner/non-member reads omit invite codes and non-owner members; invite joins grant read and write only (owner grants delete separately).
- Identity and email: email changes (disabled for Google accounts) require current password, store a pending address on the verification token, apply on confirmation, and revoke active sessions. Emails store lowercase and compare case-insensitively with unique indexes on `lower(email)` and `lower(username)` (migration halts on duplicate emails and disambiguates duplicate usernames with account ID). Locked accounts return the same error as wrong passwords; Google sign-in requires `email_verified` and returns `account_exists` on email clash.
- Environment: test seeding requires `dev.seed-test-accounts=true`, container images set `APP_ENV_REQUIRED=true`, and production startup rejects `.local` `ADMIN` accounts.

Why: fixes leaked invite codes, unverified email hijacks, lookalike accounts, and default-`dev` seeding of admin test accounts.

---

## 2026-11-06 | Per-endpoint auth limits, normalized paths, bounded limiter state, probe independence

Decision: `RateLimitingFilter` uses per-endpoint IP buckets: login 10/min, register 5/min, resend-verification and password-reset request 3/min, and password-reset confirm, verify-email, and 2FA verify 10/min. `RateLimitingFilter` and `JwtAuthenticationFilter` match `RequestPaths.normalizedPath` (handling encoded paths like `/auth/%6Cogin`). Report and metadata limits cover the real routes (`POST /api/songs/*/reports`, `POST /api/songs/*/confirmations`, `GET /api/metadata/song`). IPv6 keys by `/64` prefix, and `RateLimiterRegistry` sweeps idle buckets periodically. `RateLimitTestSupport` replaces production `resetForTesting` hooks via reflection. `ManagementPortStartupGuard` rejects `management.server.port == server.port` (permitting only positive ports), and `PublicHealthController` serves constant 200 liveness and 5-second cached DB readiness without calling AI.

Why: shared IP rooms hit the old 5/min auth bucket, raw URI checks missed encoded paths, `/64` keying and sweeps bound memory, and decoupled probes avoid cascading AI restarts.

---

## 2026-11-13 | Request body cap, search bounds, and request validation

Decision: `RequestBodySizeLimitFilter` rejects bodies over 1 MB with HTTP 413 before security and rate limiting; multipart limits stay 512 KB per file and 1 MB per request. Request records enforce `@Valid` length and list bounds. Catalog search escapes `%`, `_`, and the escape char, requires 2 to 200 keyword characters, and caps results at 50 songs. `GameSessionService` caps STOMP guesses at 255 characters, and `GuessMatcher` exits early when length difference exceeds the edit budget. Core and AI accept YouTube links only over `http`/`https` on YouTube hosts and reject internal/private IPs. Password minimum remains 6 characters.

Why: stops multi-megabyte JSON memory pressure, `%` wildcard catalog dumps, 255-char DB 500s, quadratic edit-distance inputs, and SSRF via link fields (1,000-link seeding bodies remain under 100 KB).

---

## 2026-12-14 | Semi-remote play mode for one room, and native apps as a mobile option

Decision: a new semi-remote play mode serves people in one room. A TV shows the timeline. There is no screen or audio sharing. The existing remote mode stays desktop only for playing. Phones must support everything else, such as finding and joining playlists and adding songs. Native mobile apps are an option instead of Flutter. The device model is replaced by the 2026-12-18 entry "In-room play model"; the original wording is in `ARCHIVE.md`.

Why: the players share one room, so one screen shows the timeline for everyone and one device plays the music for everyone.

---

## 2026-12-15 | Group presence counts sockets and broadcasts only on change

Decision: `GroupPresenceRegistry` stores the group and member for each STOMP session. `GroupSessionEventListener` marks a member away only when the last socket of that member closes, and it passes a socket check to `GroupService`. `GroupService` rechecks that check and writes `Member.connected` while holding the group row lock (`findByIdForUpdate`). A write that keeps the stored value publishes no `MEMBER_CONNECTION_CHANGED` event. The HTTP `/disconnect` and `/reconnect` routes use the same locked path.

Why: a second tab, a page change, or a TV with the same account closed one socket and marked a connected member as away, which also left that member out of game start. Each repeated subscribe rebroadcast the whole group snapshot, which added to the request burst at game start.

---

## 2026-12-15 | Stop microphone and song capture on every exit path

Decision: the frontend stops voice and song capture when the player leaves the group or the game, when the game ends, and at logout. An empty `GET /api/groups/active` answer (HTTP 204, resolved to "" by the axios client) counts as no group. `app-voice-sidebar` and the session page test active-group membership with a truthiness check, not `!== undefined`. `use-voice-mesh` stops the microphone on hook unmount. The logout handler calls `stopSongCapture`.

Why: a 204 answer resolves to "", so the earlier `!== undefined` check read a departed player as still in a group and left the microphone and screen share running after leave and logout.

---

## 2026-12-15 | Audio capture ownership and retrying failed OK reports

Decision: `AudioCheckStatusRequest` accepts an optional `captureId` (up to 128 characters) stored on `members.audio_capture_id` and `players.audio_capture_id` (`V60__audio_capture_id.sql`). `startSession` copies `audioCaptureId` from passed members to players. The server ignores `NOT_SHARED` reports whose `captureId` does not match the recorded owner, ignores non-owning `FAILED` reports while `OK`, and ignores delayed `TESTING` reports for an already-`OK` capture. On the frontend, `ActiveSessionWidget` and `useSessionAudioShare` report `NOT_SHARED` only after that tab held capture and lost it, and send a `keepalive` `NOT_SHARED` request on `pagehide` while capturing. `useAudioShareTest` retries retryable failures (HTTP 429, 408, 5xx, and network errors) on `OK` reports with backoff (1s to 8s) until the request succeeds, the server leaves `TESTING`, capture stops, or the check ends.

Why: browser capture streams live in one tab, so opening a second tab or device previously reported `NOT_SHARED` and paused the live game for everyone. Rate-limited `OK` reports after a share test passed previously left the game stuck in `TESTING`.

---

## 2026-12-15 | Placement result is a reveal-only field (S-H1)

Decision: `SessionMapper.toRoundDTO` sets `RoundDTO.placementCorrect` only when the round status is `REVEALED` or `SCORED`. Before that it is null in the `GUESS_LOCKED` event, in later round events, and in `GET /api/sessions/{id}`. The server still stores the value at lock-in and uses it for scoring. `placedPosition` stays public from lock-in because bets target gaps relative to it.

Why: the result is part of the reveal, like the song title, artist, and year. All round payloads go through one mapper, so one rule covers every path.

---



## 2026-12-15 | Credentials are redacted from logs and error reports (S-H2)

Decision: the AI service sends the YouTube API credential in the `X-Goog-Api-Key` request header. The URL builders in `ai/app/metadata/sources/util.py` take no credential, and `_youtube_get` adds the header to every YouTube call. `app/observability/redaction.py` holds one redaction function for credential-bearing query parameters. `SecretRedactionFilter` returns a redacted copy of each record for the OTLP handler, with the exception type, message, and stack trace as redacted attributes. The stdout `JsonLineFormatter` redacts the message and the exception text. `init_sentry` passes `before_send` and `before_send_transaction` hooks that redact every string in an event.

Why: HTTP client errors carry the full request URL in their text, and the OTLP handler exports exception text and stack traces from `exc_info`. A header keeps the credential out of exception text. The redaction layers cover credentials that still appear in URLs, messages, or stack data.

---

## 2026-12-15 | Dependencies move to current patch releases (S-H3, A-H8, A-L5, A-L6)

Decision: the core service runs Spring Boot 4.2.1. Bucket4j comes from `com.bucket4j:bucket4j_jdk17-core` 8.24.0, the maintained artifact for Java 17 and later. The package name `io.github.bucket4j` and the API stay the same. Other core libraries, the frontend packages, and `ai/uv.lock` move to the newest releases inside their current major version. `npm audit --omit=dev` reports no finding. The AI lock keeps `sentry-sdk` below 3 and `python-dateutil` below 3 until a major upgrade is planned. CI runs the AI tests on Python 3.13, the version of `ai/Dockerfile`. The lint rule `react-hooks/set-state-in-effect` reports warnings until the direct setState effects are reworked; see the 2026-12-15 entry on direct setState effects.

Why: patch releases carry dependency fixes with no code change. The old Bucket4j artifact receives no releases. A CI Python version that differs from the image can hide failures that only occur in production.

---

## 2026-12-15 | Realtime events carry snapshots and clients write them into the cache (F1, A-H5, F17)

Decision: group events carry the whole `GroupDetailDTO`, and session round events carry the whole `GameSessionDTO` in a new `session` field next to the changed `RoundDTO` payload. `SessionMapper.toSnapshotDTO` builds it from the same round mapping as the REST read. The frontend writes snapshots with `setQueryData` after cancelling older requests for the same key. Chat events add one message to the cached history, capped at 50. REST serves the first load and one refetch after each socket connect. All callers of `useGroupRealtime` share one socket for each group, a loading screen opens none, and the chat list follows the newest message id.

Why: every event made every client refetch the group, the active membership, the session, and the guess state, so each added player raised the request count of every other player past the limit of 60 requests a minute. A snapshot already existed on group events and was dropped by the client. The guess state is per player and the link-out is for the DJ, so both stay on REST and refetch once per round change.

---

## 2026-12-15 | One deadline dispatcher runs every game transition and retries until it commits (A-H3, A-M12)

Decision: `DeadlineDispatcher` replaces `GameSessionScheduler` and the three copies of timer logic in `GameSessionService` (inline scheduling, `restartRoundTimer`, and `rescheduleRoundTimer`). The database holds every deadline. `GameDeadlineReader` derives the pending transitions from the stored round fields, `players.disconnected_at`, and `game_sessions.zero_connected_since`, with no schema change. The dispatcher runs each due transition through the existing effect methods and plans the next pass at the earliest deadline ahead. A transition that throws stays due in the database, so the next pass after `game.deadlines.retry-interval-millis` (default 2000) runs it again until it commits.
- The dispatcher extends `IdleAwareJob`. Round, player, and session commits wake it through `GameActivityWakeListener` and `AfterCommit`. With no running game it sleeps until the shared idle boundary. `GameSessionRecoveryListener` starts it after startup recovery, so its first pass reads recovered state.
- Resume and recovery write fresh deadlines instead of scheduling timers. A resume moves a disconnected active player's `disconnectedAt` to the resume time, and recovery sets `disconnectedAt` to the recovery time for every player who has not left. The turn timeout applies only when the disconnect happened after the turn started, as before.
- `checkAutoAbandonEffect` takes the `zeroConnectedSince` it was read with and does nothing when the stored value differs.
- The dispatcher plans its passes on `gameDeadlineTaskScheduler`. The group, voice, and research sweeps and `@Scheduled` jobs stay on `taskScheduler`.

Why: a transition that threw once was never run again, so the game stayed in countdown, betting, or reveal until the core restarted. Three copies of the timer logic had to agree on every deadline. Reading deadlines from the database makes a retry, a restart, and a resume the same code path. A shared pool let a slow sweep delay a game transition.

Note, 2026-12-16: the turn timeout now also covers an active player already disconnected at turn start; see the 2026-12-16 disconnect timeout entry.

---

## 2026-12-15 | One realtime transport refreshes the login before each reconnect (A-H4, F10, F11, F19)

Decision: every frontend socket comes from `createRealtimeTransport`. It refreshes the login through the shared `refreshLoginOnce` request in `beforeConnect` before each reconnect, skips the refresh on the first attempt, backs off from 3 to 30 seconds, restores subscriptions on connect, and runs resync listeners on connect and when the page becomes visible. `useGameSessionRealtime` also refetches when a phase deadline passes with no event and sends the last placement preview again on connect. `RealtimeReconnectBanner` shows while any socket stays down for 2 seconds. `createPeerAudioMesh` replaces the duplicated peer logic of `useVoiceMesh` and `useSongMesh`, closes its socket on cleanup, and sends no offer until the relay credentials query has settled. The hooks keep one transport each, not one socket for the whole tab.

Why: the handshake reads the 15-minute access token cookie, and nothing refreshed it, so a phone sleep or a deploy left the socket failing every 3 seconds with no event to trigger a refresh. A dropped socket froze timers because nothing refetched. The song hook never closed its socket, so each visit left a live client. Song offers went out before the relay credentials loaded and waited 8 seconds for a retry. Group presence counts the sockets that subscribe to the membership topic, so merging all hooks into one socket would keep a member present after the group page closed. The interceptor and the transport share one refresh request, because a rotated refresh token would fail a second request that runs at the same time.

---

## 2026-12-15 | The session page shows only data of the current round (F6, F7)

Decision: the page uses a link-out only when its `roundId` equals the current round id. `useGameSessionRealtime` refetches the link-out only for an unrevealed round whose link-out is not cached, on round or DJ events and after a resync, and it waits for the session refetch before it decides. Timeline cards key on `songId`. `timelineBeforeScoredCard` removes the scored card from the active player's timeline only when the card at `placedPosition` has the revealed title, artist, and year.

Why: a DJ who held an earlier round kept that song on the card and the YouTube link until the refetch returned. A resync asked for the link-out at the same time as the session, and the server refuses the link-out after the reveal with 409. The removal by position alone dropped a card the player already owned whenever the scored timeline had not arrived. Index keys remounted every card after an inserted card.

---

## 2026-12-15 | Leaving a game leaves the group, and rejoining clears cached session state

Decision: `POST /api/sessions/{sessionId}/leave` removes the player from the session and the group membership in one transaction. The frontend sends only that request, clears the active membership, session, and group query state, and suppresses the ended-session results redirect after the player chooses to leave. A missing session without loaded session data never redirects to the active group's results. Joining by code or invite clears cached group and active session entries and writes the returned group into the active membership cache. The voice sidebar sends the audio capability report only after the active group's member list includes the current user. `GameSessionDTO` carries `difficultyTier`, and the session header shows the tier label instead of group playlists when it is present. `PlaylistService` confirmation uses only the cached preview and performs no AI lookup inside the add-song transaction.

Why: the separate leave-group call failed after the session left, the 404 redirect sent abandoned players to an earlier game's results, and cached locked group and session entries sent rejoined players back into the old session instead of the next audio check. An invite join reported capability before the member row existed, which returned 403. A second lookup inside the open transaction held a database connection while the AI service ran.

---

## 2026-12-15 | Pipeline stage idle polls follow the shared idle boundary (A-B1 follow-up)

Decision: `PipelineStageDispatcher` reads the database at the next shared idle boundary from `IdleSchedule` using `scheduling.idle-interval-seconds` (default 1800). Its ordinary 5-second poll stays in memory while idle and makes no database query before that boundary. A committed wake-up still starts work immediately, and the next poll after a wake-up reads the due work. `IdleAwareJob` stays the base of `SongEmbeddingScheduler`, `ResearchProcessingScheduler` (delivery), `GroupExpirySweeper`, `VoicePresenceSweeper`, and `DeadlineDispatcher`. The boundary is a multiple of `scheduling.idle-interval-seconds` on the clock, so every idle job, the pipeline dispatcher, and the readiness check wake a suspended database together. Signals fire after commit: JPA entity listeners on `Song`, `SongArtist`, `Group`, and `Member`, an enqueue in `SongResearchService`, an admin song edit, and stage wake-ups. An empty embedding pass plans a wake at the earliest `available_at` of a queued row. `PublicHealthController` caches a reachable readiness result until the next idle boundary (`health.readiness.cache-seconds`, default 1800) and an unreachable result for 5 seconds; liveness never queries the database. The core datasource sets Hikari `max-lifetime=0` and `minimum-idle=0` so pool maintenance does not retire and reopen idle connections between boundaries.

Why: the pipeline dispatcher kept its own 10-minute idle poll on its own phase, so a suspended database could wake about six times an hour outside the shared boundary. A Hikari `maxLifetime` at its 30-minute default would also retire and replace idle connections on a timer. Signals cover work that this process creates; a write from another process waits for the shared idle boundary. The difficulty refresh, the song duration refresh, and the daily sweepers keep their own long timers.

---

## 2026-12-15 | Effects do not call setState directly (S-H3 follow-up)

Decision: the frontend lint rule `react-hooks/set-state-in-effect` is an error again. Form fields on the settings, playlist edit, and join pages hold an optional user override and fall back to the loaded account or playlist value while the override is null. `PlaylistCoverMosaic` remembers the URL whose image failed instead of resetting state in an effect. The admin report detail remounts through a key when the selected song or its locked values change. `useIsMobile` and the sidebar mount flag read browser state through `useSyncExternalStore`. The active playlist import job lives in a small external store in `lib/playlist-import-job.ts` with a cached snapshot, and clearing it notifies subscribed components.

Why: state derived from props or browser state during render avoids an extra render pass and stale first paint. External stores give one shared snapshot for every subscriber and keep the stored import job in sync without effect-driven setState calls.

---

## 2026-12-15 | Failed refetches keep the loaded screen (F4)

Decision: the shared TanStack Query client retries network and 5xx failures up to three times through `shouldRetryQuery` in `lib/query-error.ts`, and does not retry any 4xx answer. The lobby and session pages show their unavailable or access error only when no data is available or the error status is 403 or 404. A transient background refetch error keeps the cached lobby or game on screen. A session first load failure that is not 404 shows a load error with a retry button, not the ended screen. A 404 still shows the ended screen, and a 403 shows an access error.

Why: one rate limit or server error during a background refetch previously replaced a loaded lobby with the unavailable screen. A 404 means the purged or missing game, while a 500 or 429 is retryable and does not mean the game ended.

---

## 2026-12-15 | Rejected game actions send a private action error (F12, A-M2)

Decision: `GameActionController` catches `ConflictException`, `IllegalArgumentException`, `ResourceNotFoundException`, and `AccessDeniedException` from place, guess, bet, and skip-betting, and sends `GameActionErrorDTO` (`action`, `message`) to the acting user on `/user/queue/sessions/{sessionId}/action-error` through `SimpMessagingTemplate#convertAndSendToUser`. An unexpected runtime failure logs the error and sends the generic message `That action did not go through. Try again.` Preview actions send no error. `useGameSessionRealtime` subscribes to the queue and passes the error to the session page. The page shows the message in the existing feedback line, clears the pending control for that action, restores a rejected guess value, and clears a staged bet on rejection. A staged bet sends only while the socket is connected and retries on reconnect.

Why: STOMP handlers return no response to the client, so a refused action left the player with no reason and left pending controls or staged bets stuck. The simple broker carries JSON strings, not `GameActionErrorDTO` objects, so the controller serializes the payload with `ObjectMapper`.

---

## 2026-12-15 | Audio levels draw on the canvas without page state (F8)

Decision: `useAudioLevels` creates one stable level source with `getLevels` and `subscribe`. The analyser loop updates the source and notifies listeners each animation frame, with no React state update. `SoundBars` takes either fixed `levels` or a live `levelsSource`, subscribes in an effect, and calls `drawSoundBars` on its canvas whenever the source changes. The session page passes the level source to its mystery cards. `useGameSessionRealtime` memoizes its action publishers with `useCallback`.

Why: storing audio levels in page state re-rendered the whole game page every animation frame just to redraw five bars. The canvas redraw needs no React render. Stable publisher identities stop effects that depend on them from rerunning when unrelated page state changes.

---

## 2026-12-15 | Laptop heights keep guess fields visible and card text at 12 px (V23, V24)

Decision: `FitText` uses a 12 px minimum font size. At viewport heights up to 700 px, the session page trims main padding and gaps, reduces timeline track vertical padding, and hides the idle card labels and drag hint. The guess fields and rules line stay inside the viewport without hidden scrolling at 1280x600 to 1366x768.

Why: the fixed grid rows and full padding left the guess fields below the stage scroll edge on common laptop heights, and the 6 px floor shrank the DJ card artist and title to unreadable sizes.

---

## 2026-12-15 | Public pages fit narrow screens and show the right verification state (V1, V34)

Decision: the landing highlight cards apply their vertical offsets only from 1030 px wide. The verify-email page shows the "Link expired" heading when the link has no token. The 404 page uses compact header and card padding below the small breakpoint, hides the duplicate header Home link below it, uses `font-wordmark` for the wordmark, and keeps the action buttons on one line.

Why: the landing cards overlapped between 768 px and 1027 px. The verify-email heading said "Verifying..." while the body said the link was invalid. The 404 page overflowed inside the app rail at 320 px.

---

## 2026-12-15 | Narrow dialogs, popovers, and forms stay inside the viewport (V13, V35 to V40)

Decision: the account menu and lobby launcher popovers cap their width at the viewport minus the app rail (`calc(100vw - 96px)`). The playlist invite menu aligns to its end with collision padding, and the members popover uses the same width cap. The export dialog stacks its labels above full-width selects on narrow screens. The delete account footer stacks buttons vertically below the small breakpoint. The new-song link step and YouTube import card use smaller padding on narrow screens, the fetch button has tighter horizontal padding, and the URL placeholder is shorter.

Why: fixed widths beside the 76 px rail pushed popovers and dialogs past 320 px, and the delete action forced a single-row footer.

---

## 2026-12-15 | Library layouts stack below 1150 px and scroll from the top (V5, V7, V12, V14, V17, V29)

Decision: the edit playlist page stacks its form and member cards below 1150 px. The Explore grid uses one column below 480 px, two below 1280 px, and four above. The playlist detail page uses `min-h-full` so short viewports scroll instead of trapping songs in a small inner box, tightens narrow row spacing, and makes the search field full width on phones. Import-from-playlist pages use narrow padding and smaller icon tiles. The edit song page centers inside `min-h-full` so its top stays reachable on short windows.

Why: fixed side columns and fixed-height inner scroll boxes clipped content at 320 px to 1024 px widths and landscape phone heights.

---

## 2026-12-15 | Add song, admin rail, and admin tables work at narrow widths and short heights (V6, V15, V16, V28, V31, V32, V33)

Decision: the add-song search page scrolls from the top with a 240 px results panel minimum and wraps the add button label. The app rail scroll area uses a thin visible scrollbar (`.rail-scroll-area`) when links overflow. Recheck rows wrap below a 1024 px container and hide the column header there. The backfill stage grid drops to one column below a 448 px container. The report queue list clears `contain-size` below 48 rem when stacked, the report detail stacks signal labels and action buttons below 24 rem, and admin pages use smaller horizontal padding on phones.

Why: landscape phones collapsed the add-song results to zero height, the hidden admin rail scrollbar gave no hint of more links, and fixed admin columns and non-wrapping detail rows clipped content.

---

## 2026-12-15 | Playlist titles stay readable in light theme, Cards to win matches the server range, and counts use singular forms

Decision: `playlistTitleColor` returns a theme-aware CSS variable for the six preset colors, with darker light-theme values defined in `globals.css` and the pastel values kept for dark theme. Non-preset hex colors keep their literal value, and tile backgrounds use `playlistColorHex`. The lobby `Cards to win` input clamps to the server range: 5 to 20 cards for groups of three or fewer members and 5 to 15 for larger groups. A refused settings save shows the server message inline and in a toast. Count labels use the shared `pluralize` helper so a count of one reads as a singular noun.

Why: pastel title colors had 2.0:1 contrast on white cards, the lobby accepted values the server rejects, and history and invite screens showed "1 minutes" and "1 members".

---

## 2026-12-15 | Explore, edit playlist members, and history fit phone widths

Decision: the Explore page uses phone padding, a full-width search field capped at 420 px, and wrapping tabs. Edit playlist member rows wrap their grant and moderation buttons to a second line on narrow cards. History uses phone padding, stacks summary tiles below `sm`, hides the mode, result, and cards columns on phones, and shows those values under the game name. A Playwright viewport sweep covers landing, verify-email, not-found, library, Explore, playlist detail, edit playlist, add song, import from playlist, history, and lobby settings at 320, 390, 768, 844x390, 1280x650, and 1440 widths.

Why: the phone sweep found controls outside the viewport on Explore, member action buttons outside the edit playlist card, and the history table wider than the page.

---

## 2026-12-15 | Cancelled drags clear, timeline edge scroll runs in a frame loop, and keyboard placement keeps focus

Decision: a `pointercancel` clears the placement or bet drag without dropping the card or placing a bet. While a drag is active, a `requestAnimationFrame` loop scrolls the timeline whenever the pointer stays in the 72 px edge zone and recalculates the hovered gap after each scroll. The dropped card keeps the `dropped-card` slot key across gap changes and focus returns to the dropped card after keyboard placement moves.

Why: a system gesture could place a card or spend a bet token, edge scroll stopped when the finger stopped moving, and each arrow key move remounted the focused card.

---

## 2026-12-15 | Song search waits 300 ms after typing stops

Decision: the add-song search step and the catalog quick-add search use the shared `useDebouncedValue` hook with a 300 ms delay. Search requests enable only after the debounced query reaches the two-character minimum. While the debounced value catches up, the list shows the searching state and hides stale results.

Why: searching on every keystroke sent one request per character and could reach the request limit during fast typing.

---

## 2026-12-15 | Repaired load test, measured 1 vCPU and 2 GiB capacity, and JIT comparison (A-H2)

Decision: repair `scripts/loadtest/run_loadtest.py` to authenticate via `/auth/login` cookies and `XSRF-TOKEN` headers (`X-XSRF-TOKEN`), call current `/api/groups` and `/api/sessions` routes, wait on real STOMP round broadcasts and user queues (failing on `/action-error`), and scrape `/actuator/prometheus` on management port `8081`. Add `scripts/loadtest/seed_local_data.py` for verified local accounts and a `100`-song catalog. Keep `MAX_ACTIVE_GAMES=50` (returning HTTP `503 Service Unavailable` with body `"Server is at maximum game capacity. Please try again shortly."` at audio check initiation and game start when full), container allocations of `1.0 vCPU / 2.0 GiB` for core and `0.5 vCPU / 1.0 GiB` for AI in `scripts/azure/create-container-apps.ps1`, `$MinReplicas = 1` for both core and AI, and default Tiered Compilation (C1 + C2) in `backend/Dockerfile`.

Measured on a `hittiguess-core` Docker container capped at `1.0` vCPU and `2.0 GiB` RAM with `4` players per game and `2` rounds (all tiers had `0` failed actions):
- C1 + C2 cold startup took `10.279 s`. At `1`, `5`, `10`, `20`, `30`, and `50` concurrent games (`4` to `200` players), peak heap rose from `103.8 MiB` to `186.3 MiB` and container RSS from `410.0 MiB` to `587.4 MiB` (`28.68%` of `2.0 GiB`).
- Process CPU reached `96.14%` at `10` games and `100.0%` at `30` and `50` games. At `50` games (`200` WebSockets), `card_placement` p95 was `182.8 ms`, `bet_placement` p95 was `23.6 ms`, `song_signaling` p95 was `416.7 ms`, `voice_signaling` p95 was `783.1 ms`, and HikariCP reached `10` active and `9` pending connections.
- At `20` games (`80` players), C1-only (`-XX:TieredStopAtLevel=1`) started in `5.862 s` with `400.2 MiB` RSS vs `10.279 s` and `510.7 MiB` RSS for C1 + C2, while C1 + C2 reduced `auth_login` mean from `2660.5 ms` to `2207.5 ms`, `session_start` mean from `419.2 ms` to `300.7 ms`, `card_placement` p95 from `19.2 ms` to `12.9 ms`, and `voice_signaling` p95 from `170.1 ms` to `84.5 ms`.

Why: the earlier unmeasured `2026-10-31` numbers (archived in `ARCHIVE.md`) came from a harness using deprecated routes and unauthenticated payloads. Real measurements confirm `2.0 GiB` RAM holds `50` games with wide heap headroom, while `1.0` vCPU, `BCrypt` cost `12`, `10`-connection HikariCP pooling, and the default `2`-thread STOMP inbound pool (tracked by `A-H7`) set tail latency above `20` games.

---

## 2026-12-15 | Batch fetch size and join table indexes for session and playlist reads (A-H6)

Decision: core sets `spring.jpa.properties.hibernate.default_batch_fetch_size=100`. Migration `V61__index_song_artists_and_song_playlists_lookups.sql` adds `song_artists_song_id_idx` on `song_artists(song_id)` and `song_playlists_playlist_id_idx` on `song_playlists(playlist_id)` with `CREATE INDEX IF NOT EXISTS`. The existing `@BatchSize(20)` annotations on session and playlist collections stay. `SessionPlaylistReadQueryCountIntegrationTest` limits a late session read to 15 statements and a 500 song playlist read to 12.

Why: `Song.artists` loaded one statement per song, so a late session read ran 85 statements and a 500 song playlist read ran 503. With the batch size, the same reads run 10 and 8. The primary key of `song_playlists` starts with `song_id`, so lookups by playlist had no usable index.

---

## 2026-12-15 | STOMP inbound executor sizing and AI client timeouts (A-H7, A-M4)

Decision: `WebSocketConfig` sets the `clientInboundChannel` executor to a fixed pool of `websocket.inbound.pool-size` threads (default 16) with a queue of `websocket.inbound.queue-capacity` messages (default 500) and `CallerRunsPolicy`. Idle threads stop after 60 seconds. The outbound channel keeps the default. `AiServiceConfig` gives `aiServiceRestClient` a connect timeout of `ai.service.connect-timeout` (default `5s`) and a read timeout of `ai.service.read-timeout` (default `120s`). `AiServiceConfigTimeoutTest` pins that a hung stub ends in a handled failure for metadata resolution, fast-tier calls, and playlist expansion.

Why: the default inbound pool is twice the CPU count, so 2 threads on the 1 vCPU core, and every game action, drag preview, chat message, and signal queued behind them. A full queue under caller-runs slows the sending socket and never drops a game action or closes the connection, which a rejection exception would do. The 120-second read timeout matches the indexing client and covers the slowest call, the metadata resolve with its 90-second provider limit. At 50 concurrent games the larger pool cut card placement p95 from 2312.7 ms to 10.4 ms and song signaling p95 from 2688.1 ms to 77.2 ms (see `scripts/loadtest/README.md`). Database waits remain the limit with the 10 connection pool.

---

## 2026-12-16 | Two-factor on every sign-in method, bounded PDF export, and failure counting on 2FA confirm and disable (S-M1, S-M2, S-M3)

Decision: the Google sign-in success handler issues no session for an account with two-factor on. It redirects to `{frontend.url}/login` with a short-lived pending token in the URL fragment and keeps a safe `returnTo` query. The login page reads the fragment, removes it from the address bar, and shows the existing code step, which completes through `/auth/2fa/verify`. `ExportService` holds a semaphore of `export.max-concurrent-renders` permits (default 2) and returns 429 without waiting when none is free. `RateLimitingFilter` adds a shared per-user bucket of 10 requests per minute for the playlist export routes and a shared per-user bucket of 5 requests per minute for `/auth/2fa/confirm` and `/auth/2fa/disable`. Both 2FA routes now count a wrong attempt with `LoginAttemptService`, refuse a locked account with 429, and clear the count on success. `disable` skips the code check when the password already matches.

Why: two-factor is required for every sign-in method, export size is bounded, and the two 2FA routes share the failure limit of sign-in. Each page render holds a full-size bitmap, so concurrent renders stay capped. A backup-code check costs several password-hash checks, so the lockout and the small buckets bound that work. The fragment keeps the pending token out of server logs and referrer headers. Lockout limit and duration stay the shared values of 5 failures and 15 minutes. The concurrency and bucket sizes are conservative defaults the owner can tune.

---

## 2026-12-16 | AI service limit, lookup quota, member list access, and client address check (S-M4, S-M5, S-M6, S-M8)

Decision: the AI service has no per-address limit on `/metadata/resolve`, playlist expansion, and video info. Core is the only caller and limits per user. The fast-tier limit stays and counts only requests that passed the API key check. The single-song metadata lookup is `POST /api/metadata/song` with a JSON body. Each lookup, and each paid recheck queued by a manual song add, takes one from the per-user daily count of `ImportQuotaService`, up to `import-quota.daily-song-lookup-limit` (default 100). A manual add over the limit still adds the song and skips the recheck. `GET /api/playlists/{id}/members` requires membership, not read access. `server.tomcat.remoteip.internal-proxies` reads `TRUSTED_PROXY_RANGES`, and production logs one warning when a forwarded request still resolves to an internal address.

Why: a per-address bucket cannot tell users apart when core is the only caller, and a request that changes data belongs on a method with CSRF protection. Lookups cost money, so they share the daily count of imports. A public playlist is readable by any signed-in user, but its member list holds account details. A proxy outside the trusted range gives all clients one rate limit bucket, and the warning shows that case without a live test.

---

## 2026-12-16 | Tests before deploy and a drain switch for new games (S-M7, A-M6)

Decision: `deploy-backend.yml` calls `pr-checks.yml` as a reusable workflow in a `tests` job, and the `publish` and `deploy` jobs need it. Every external action is pinned to a commit, `pr-checks.yml` limits the token to `contents: read`, and `scripts/test_workflows.py` checks the test dependency, the permissions, and the pins. `GameSessionAdmissionGuard` has a drain switch. While it is on, every new audio check and game start answers 503 with a fixed message. An admin turns it on and off with `PUT /api/admin/admission`, and `game.admission.draining` (`GAME_ADMISSION_DRAINING`) sets the starting value. The deploy workflow does not set the switch.

Why: a push to `main` reached production without a test run, and a restart drops sockets and in-memory game state. An environment change on a container app creates a new revision, so it cannot drain the old one. A runtime switch can. The workflow holds no admin credentials, so the owner turns the switch on before a merge. Base images still float and stay a follow-up.

Note, 2026-12-30: partly replaced. Now a deploy waits by itself until no game runs. The switch stays for new games.


---

## 2026-12-16 | One refresh token per device (A-M7)

Decision: `refresh_tokens` holds one row per device or browser. Migration `V62` drops the unique constraint on `user_id`, indexes that column, and adds `created_at`. A login adds a row, a refresh rotates only the row it uses, and logout deletes only that row. A rotated token keeps working for `jwt.refresh-reuse-grace-seconds` (default 10) and then returns 401. Each user keeps at most `jwt.max-refresh-tokens-per-user` rows (default 10), oldest removed first. A password reset, a confirmed email change, and account deletion still delete every row of the user.

Why: a single row per user meant a login on one device ended the session on another. Two requests from one device can carry the same token at nearly the same time, and a short window lets both succeed with no stored raw token and no lock. Inside that window the old token can issue one more session, which the cap bounds.

Note, 2026-12-30: partly replaced. Now the old token ends when the new one is used.

---

## 2026-12-16 | Fixed song queue rows, counted playlist lists, and paged public playlists (A-M8)

Decision: the session song queue is written once and read by `game_sessions.next_queue_position` (`V63`, nullable, no backfill). A session with a null index keeps consuming its queue from the front. Playlist lists read song counts and cover previews with two queries, and a song removal deletes one join row. `GET /api/playlists/public` returns one page and applies the search and the saved filter in the database. Hibernate batches JDBC writes. PDF export counts songs before loading them, loads them only with a render permit, and renders outside a transaction. The voice credential endpoint checks membership without loading the group.

Why: each of these read or rewrote a whole list to use a small part of it. A null index leaves running games on the behaviour of the release that started them, so the migration needs no data change. A release without the column cannot play a game that carries an index without repeating songs, so a deploy or rollback relies on the drain switch. A page of results cannot be searched or filtered in the browser, so both move to the server.

---

## 2026-12-16 | Session revocation, per-address password lockout, and stored secret handling (S-L1 to S-L8)

Decision: access tokens use the user id as subject and carry `users.token_version` (`V64`). Logout, a password reset, and a confirmed email change raise the version and close the user's sockets after commit, and account deletion closes them too. The refresh cookie path is `/auth`. Production cookies are `SameSite=Lax`, which replaces `SameSite=None`. Password failures lock an account and client address pair, held in memory, and two-factor failures still lock the account. Game actions and topic subscriptions have per-user limits. Email links carry their token in the URL fragment, and browser error reports redact token values. LLM prompts delimit all third-party text, and the display color must be six hex digits. Two-factor secrets are encrypted at rest with `TOTP_ENCRYPTION_KEY`, or a key derived from `jwt.secret`, which replaces the plain column.

Why: a signed-out or reset account must stop working at once, and the refresh cookie must reach the logout route. The site and the API are same-site. A password lockout applies to the client that failed, so sign-in from other addresses stays available. A fragment is not sent to any server. The derived key needs no new secret to deploy. A release without the encryption cannot read the encrypted secrets, so a rollback affects sign-in for accounts with two-factor on.

---

## 2026-12-16 | Session read indexes and pinned base images (A-H6 and S-M7 follow-ups)

Decision: migration `V65` indexes `players(session_id)`, `player_cards(player_id)`, and `rounds(session_id)`. Every external `FROM` line in the Dockerfiles carries the tag and the multi-architecture index digest, Dependabot updates them weekly, and `scripts/test_workflows.py` rejects an unpinned base image. Compose images keep their tags.

Why: session reads query all three tables, and no primary key or unique constraint covered those columns. A floating tag can change the image between two builds of one commit. The index digest keeps both amd64 and arm64 builds working.

---

## 2026-12-16 | Paged playlist songs and recheck candidates (A-M8 follow-up)

Decision: `GET /api/playlists/{playlistId}/songs` returns one page and searches title and artist in the database. The playlist detail takes `includeSongs=false`, which the web app sends, and then carries the song count, cover previews, and review facts without the songs. The default keeps the full list for other callers. The recheck page reads month totals first and each month's songs page by page. A selection is sent as whole months, single song IDs, and excluded song IDs, and the server resolves it.

Why: both screens loaded every row to show the first few. A filter covers rows the browser never loaded and stays under the request size limits, which a list of IDs for the whole catalog does not.

---

## 2026-12-16 | Pooled AI service clients and an indexed duplicate search (A-L1, A-L2)

Decision: the AI service shares one pool of `pg8000` connections with one outage backoff (`CoreDbClient`), one `httpx` client for source requests, and one `MediaWikiClient` class for both wikis. Only a failed connection attempt starts the backoff. The duplicate search picks the nearest verified song by the distance operator before it reads artists, with `hnsw.iterative_scan` on for its transaction. Source candidates are Pydantic models with unchanged wire field names.

Why: each database operation opened a new TLS connection. The old query grouped every row before it ordered them, so it never used the vector index. The pool stays on `pg8000` because a driver change rewrites every statement and changes how `sslmode=require` checks the certificate. Production runs pgvector 0.8.6, where a filtered HNSW scan stops early without the iterative scan.

---

## 2026-12-16 | One song import intake, one presence listener, and recheck history on pipeline runs

Decision: `SongImportIntake` replaces the two import services, and playlist linking is an insert that skips existing rows. `PlaylistService` owns playlist membership, `GroupService` owns the group handoff on account deletion, and `UserService` keeps the account. One `PresenceRegistry` and one listener serve group and game presence. Migration `V66` adds `pipeline_runs.patient_year` and backfills it. Rechecks no longer write `pending_imports` while they run. Retention copies finished recheck runs into `pending_imports` before it purges them.

Why: two import paths repeated the admission rules and one of them needed a lock to link songs. The two writes per recheck could disagree, and the history query matched them by time. The archive step keeps the history that the 30 day purge would delete. `V66` only adds a column, so the previous release runs on the new schema. No column or table becomes unused, because `pending_imports` stays as the history archive.

---

## 2026-12-16 | Toasts at the top right, and dialog errors stay inside the dialog

Decision: toasts show at the top right, below the theme toggle and the reconnect banner and inside the app rails. An action that leaves an `AlertDialog` open on failure shows the reason in the dialog and raises no toast.

Why: `NotificationOptions.dc.html` places toasts at the top right. Bottom right covered the voice rail, the page footers and the active game card. A modal dialog hides the toaster from assistive technology and blocks its close button.

---

## 2026-12-16 | An unreachable analytics database does not stop core, and realtime payloads are validated (A-L3)

Decision: `AnalyticsSchemaMigrator` replaces the eager analytics Flyway bean. It skips the migration when the database is unreachable and retries on a schedule. A migration that fails on a reachable database at startup still stops core. The web app checks every STOMP message, mesh signal, and stored import state with a zod schema in `lib/realtime-payloads.ts`, and ignores a message that fails.

Why: analytics holds no product data, so its outage must not block a start or a deploy. A broken migration is a code defect and stays visible. A type cast let a malformed message reach the query cache and the peer connections.

---

## 2026-12-16 | Only the game screens get a new design, and they look like a game

Decision: new mockups cover the lobby, gameplay and results. The library, playlists, Explore, history, admin and app shell keep their current design. The lobby on tablet and desktop keeps the players orbiting the join code. A phone shows a grid and offers only the semi-remote mode. Results keep the podium and separate leaderboards. Gameplay shows the timeline as large as the screen allows, with little text. A timeline is always one row, oldest to newest. Cards keep a minimum size and the row scrolls.

Why: the owner rejected gameplay mockups that replaced the game design with a static website layout.

---

## 2026-12-16 | STOMP transport limits and dependency scans apart from the deploy checks

Decision: one inbound STOMP message holds at most 16 KiB, a socket buffers at most 1 MiB of outbound data, and one send takes at most 15 seconds. `security-checks.yml` holds `npm audit`, OSV-Scanner, `pip-audit` and CodeQL, apart from `pr-checks.yml`. OSV-Scanner reads `backend/pom.xml`, and `scripts/check_osv_report.py` fails the job on high, critical or unrated findings. The fix for two moderate advisories raises the OpenTelemetry instrumentation BOM to 2.33.0 and sets `org.json` to 20260719.

Why: the largest real inbound message is a WebRTC offer of about 1.5 KiB, and the largest session snapshot is about 274 KiB. The deploy workflow reuses `pr-checks.yml`, so an advisory published overnight would block a deploy. GitHub dependency review reads only the changes of a pull request, and Maven transitive dependencies need a submission step with write access to the repository. OSV-Scanner reads the whole tree with read access and no account. It has no severity threshold, which is why a script decides.

Note, 2026-12-30: partly replaced. Now the send buffer is 2 MiB.

---

## 2026-12-16 | Disconnect timeout skips the turn and leave keeps a locked placement (A-M5)

Decision: when the active player is disconnected at turn start or mid-turn, the turn skips after 90 seconds and the player stays in the session, not marked `Left`. An explicit leave marks the player `Left`. A placement locked before an explicit leave still resolves and scores normally; leave does not clear a locked placement. A connected player who lets the 3-minute deadline pass skips the turn without leaving, as before.

Why: a sleeping phone must not remove a player for the rest of the game, and a placement already locked in is part of the current round.

---

## 2026-12-16 | Focused session services behind a play-mode policy (A-M9)

Decision: `GameSessionService` becomes a thin facade over `SessionStartService`, `GameSessionRoundEngine`, `SessionLifecycleService`, `SessionPresenceService`, `SessionAudioPauseService`, `SessionGuessService`, `GameSessionQueryService`, and `PlacementPreviewService`. `GameSessionStore` holds the shared lock, lookup, and broadcast helpers. `PlayModePolicy` decides required audio shares and audio pauses, and `RemotePlayModePolicy` keeps the `SessionAudioRules` behavior. `GroupService` starts sessions through `SessionStartService` and delegates group audio-check state to `GroupSessionStateService`. `GameSessionStartListener`, the `@Lazy` self reference, and `GameSessionService.cancelAudioCheck` are removed. No schema or behavior change.

Why: the single service held every session transition and needed a listener and a lazy self reference to close a dependency cycle. Focused services separate start, rounds, lifecycle, presence, audio pause, and guessing so room play can supply another play-mode policy and each module has direct unit tests.

---

## 2026-12-16 | Production secrets inventory

Decision: the production secrets inventory in `DEV_SETUP.md` records each Azure Container Apps secret, its provider source, and the owner as the only rotator. The repository tracks only `.env.example` files with local defaults and placeholders. GitHub secret scanning and push protection stay enabled.

Why: the full-history scan found no leaked secrets, and the inventory gives each secret a single owner and rotation path.

---

## 2026-12-16 | Per-request script nonce replaces unsafe-inline, and the API sends its own headers

Decision: the frontend `script-src` drops `'unsafe-inline'`. The proxy (`frontend/proxy.ts`) generates a fresh nonce per request, builds the CSP with `'nonce-<value>' 'strict-dynamic' 'wasm-unsafe-eval'`, sets the policy on the response, and passes the nonce to the render through the `x-nonce` request header. `frontend/app/layout.tsx` reads the nonce, hands it to `next-themes`, and sets `dynamic = "force-dynamic"` so every page server-renders per request and carries a matching nonce. The CSP builder and static-header builder move to `frontend/lib/security-headers.ts`; `next.config.ts` keeps only the static headers. The API (`SecurityConfig`) now sends a strict `Content-Security-Policy` (`default-src 'none'`), `Referrer-Policy: no-referrer`, a `Permissions-Policy`, nosniff, `X-Frame-Options: DENY`, no-store `Cache-Control`, and HSTS over HTTPS, skipping the strict CSP on Springdoc paths. `style-src` keeps `'unsafe-inline'` because the UI still ships inline styles.

Why: `'unsafe-inline'` in `script-src` lets any injected inline script run, which defeats the CSP against cross-site scripting. A nonce with `'strict-dynamic'` admits only the scripts the server marks, so the per-request nonce and forced dynamic rendering are the cost of removing it. The API served no security headers of its own, so a direct API response carried none; the strict `default-src 'none'` policy fits a JSON API that never renders HTML. Springdoc needs inline assets, so its paths skip the strict CSP and stay outside production anyway.

---

## 2026-12-16 | Admin routes require two-factor and record every write action

Decision: `AdminAccessGuard.requireAdmin()`, the single chokepoint every admin controller calls, now refuses an admin account that has not enabled two-factor. The refusal is a dedicated 403 (`AdminTwoFactorRequiredException`), and the account keeps access to the `/auth/2fa/*` setup routes so it can enrol. Every admin write action records one append-only row in `admin_audit_log` (migration V67) through `AdminAuditService`: the actor id and username, an action code, the target type and id, an optional detail, and the time. The actor username is stored beside the id so a later account deletion, which nulls the id, still shows who acted. A read-only `GET /api/admin/audit` endpoint and a new `/admin/audit` page show the log newest first. Account suspension is not logged yet, because the feature arrives with the moderation task. Admin pages stay out of the search index through the existing `robots` metadata and `robots.ts` rules, and the admin nav rail already renders only for an admin.

Why: an admin account is the highest-value target, so a second factor on every admin route raises the cost of a stolen session, and the grace flow avoids locking out an admin who has not yet enrolled. An append-only audit log makes every pipeline control, catalog correction, deletion, and merge attributable to a named admin at a known time, which a launch-grade admin surface needs. Enforcement and logging both live at the guard and the controllers, the two points every admin action already passes through, so no action can skip either.

---

## 2026-12-16 | LLM spend ceiling pauses only the paid reconciliation stage

Decision: `LlmSpendGuard` compares the recorded DeepInfra and OpenAI cost against configurable daily and monthly USD ceilings (`usage.llm.daily-cost-limit-usd`, `usage.llm.monthly-cost-limit-usd`; `0` or unset means no limit, a negative value fails startup). When either ceiling is reached, `PipelineStageWorker` holds the `LLM_RECONCILIATION` stage and leaves the free metadata stages running, so a run stalls at reconciliation and resumes when the next UTC day or month opens or an admin raises the ceiling. The reached ceiling shows on the admin dashboard through `AdminUsageDTO.llmSpend`. The guard reads the same cost estimate the admin usage view already computes, so there is one source of truth.

Song embedding calls run in a separate queue and stay outside the ceiling.

Why: the reconciliation stage is the only paid LLM call in the stage pipeline, so pausing just that stage stops spend without freezing the free metadata work or touching gameplay. Reusing the existing cost estimate avoids a second accounting path. The in-app ceiling is a fast, deploy-free brake; the owner still sets hard monthly caps in the provider consoles as a backstop.

---

## 2026-12-16 | A registration waitlist switch absorbs a signup spike

Decision: `RegistrationGate` is an in-memory waitlist switch (default `registration.waitlist-enabled`, default off) that mirrors the game admission drain switch. While it is on, `POST /auth/register` answers 503 with a waitlist message and creates no account, a first-time Google sign-in is refused with the same message, existing accounts keep logging in, and an admin turns it on or off without a deploy through `GET`/`PUT /api/admin/registration`, recorded in the admin audit log as `REGISTRATION_WAITLIST_SET`. The register page shows the server's 503 message rather than the generic duplicate-account message. The switch resets to its default on restart. The existing per-address rate limits on registration and verification mail, the HikariCP pool against the Neon plan, and single-replica core remain the first line against a burst.

Why: a public launch can draw a registration spike that outruns the Resend send rate or the database connection pool faster than a deploy can react. An in-memory switch lets an admin stop new sign-ups in one call and reopen them the same way, without a code change or a restart, while the rate limits and the pool continue to shape ordinary load. Reusing the admission-switch shape keeps one operating pattern for both pauses.

---

## 2026-12-16 | Legal basics for the public launch

Decision: the data controller is Darius Turcu as an individual. The contact email is `contact@hittiguess.com`; no home address or phone is published. The minimum age is 16. The governing law is Romania. No lawyer review is planned for now; the owner approves the final legal texts. The Release 1 tasks rewrite and publish the privacy policy and terms from these facts.

Why: the policy must name the controller and a contact route. A domain mailbox keeps the owner's personal mailbox private. Age 16 is the EU default.

---

## 2026-12-16 | Moderation of user content

Decision: users can report chat messages, public playlists, users, avatars, group and playlist names, and display names. An admin queue lists reports. Admins can hide a public playlist, delete a reported chat message, suspend an account, and mute a player's chat. Reports are reviewed and offending content is hidden or removed within 7 days of the report. There is no proactive scanning. The contact route is the legal contact route in `docs/legal`.

Why: abuse in names, avatars, playlists, and chat needs a response path before public launch. A 7-day response time is workable for a one-person project.

---

## 2026-12-16 | Admin two-factor and audit log

Decision: admin accounts require two-factor authentication. Admin actions (pipeline controls, merges, year changes, deletions, suspensions) are recorded in an audit log with an admin view. Admin routes are not indexed or linked for normal users.

Why: admin actions can change the catalog and user accounts, so they need a stronger sign-in and a reviewable record.

---

## 2026-12-16 | Secrets handling

Decision: enable GitHub secret scanning and push protection. `.env` files stay untracked and `.env.example` holds placeholders. The production secret list with storage location and who can rotate each secret is documented in `docs/DEV_SETUP.md`. A key is rotated only when a secret scan finds it.

Why: the history scan found no leaks, and a named secret inventory keeps rotation possible.

---

## 2026-12-16 | Alert notifications go to the owner's account email

Decision: alert rules and the uptime monitor send notifications to the email address on the existing Grafana Cloud and Sentry accounts. The rules cover 5xx rate, p95 latency, core and AI container restarts, database connection failures, a stalled pipeline stage, YouTube quota near the daily limit, LLM spend, and external uptime checks for the site, API health, and a WebSocket connect.

Why: the monitoring accounts exist and email is the notification route the owner reads.

---

## 2026-12-16 | Public launch offers in-room mode; remote mode is a closed allowlist feature

Decision: the public launch markets and offers the semi-remote in-room mode only. The existing remote mode with screen-share YouTube song audio remains available only to accounts on a server-side allowlist for friends and family, as a private part of the same service on the same domain. The server refuses a remote-mode start for accounts outside the allowlist, the lobby shows only in-room mode to other accounts, and remote mode is not promoted. The public terms of service cover the public features only and leave remote mode out. The privacy policy describes the private mode and its audio relay honestly. The owner accepts the residual YouTube Terms of Service and music licensing risk for this closed, non-promoted group.

Why: capturing and relaying YouTube playback audio to other players is not permitted for a public product. A closed allowlist keeps remote play for friends and family without offering it publicly.

---

## 2026-12-16 | Launch site and deployment choices

Decision: the public launch has no public status page. Alerts email the owner and the existing uptime checks stay private. Production deployments do not require GitHub environment reviewers; a merge to `main` after CI checks deploys. External analytics is skipped at launch and no third-party analytics account or script is added. Internal first-party analytics stays in scope. The canonical public address is `https://hittiguess.com`, and `https://www.hittiguess.com` redirects to it.

Why: at this scale the owner reads alert emails directly, a second deployment gate adds friction without a team, and internal analytics covers product use without a third-party service.

---

## 2026-12-16 | Production starts with a fresh song catalog

Decision: the songs in the development database do not enter production. Production starts with its own verified catalog, and no catalog import from development is performed.

Why: the development database stays out of production and the production catalog contains only songs verified for launch.

## 2026-12-17 | Core accepts up to 100 preferred languages per request

Decision: the core Tomcat connector accepts up to 100 entries in `Accept-Language`, set in `TomcatConnectorConfig`.

Why: Tomcat fails the whole request with a 500 above its default of 10, and some browsers list more languages than that.

## 2026-12-16 | A drop places the card and Lock in locks it

Decision: the game screen mockups keep a Lock in button. A drop only places the card. The player can drag it or move it with the keyboard until Lock in is pressed. A placed card looks movable and a locked card does not.

Why: `GAME_DESIGN.md` and the approved mockups have a separate lock step.

---

## 2026-12-17 | Desktop lobby and gameplay design is approved

Decision: the owner approved the desktop lobby and gameplay design in the `Rebuild*Dark` mockups. The tablet and phone screens, betting, reveal, the players panel and results follow the same design.

Why: one approved reference keeps card style, sizes and controls the same on every game screen.

---

## 2026-12-17 | Timeline card sizes follow the screen width

Decision: gameplay cards are 132px on phones, 168px on tablets, 260px on desktops from 1280px wide, and 340px from 1600px wide. The window decides the class, not the panel between the rails. A card never takes more than 37% of the window height, so the rows above and below it keep their room. The guess fields, Lock in and the hints flow under the timeline and are not placed at fixed heights. The timeline gap is 8, 10 and 12px, and the edge fades are 48, 72 and 110px. A timeline row starts in its middle, scrolls with a swipe, the wheel, a card dragged near an edge or its round arrows, and the arrows appear only when the row does not fit.

Why: the timeline must be the largest element on every game screen, and one fixed card size cannot serve both a tablet and a wide desktop.

## 2026-12-17 | Placement keeps a separate placed and locked state

Decision: the hidden card waits small above the timeline and grows to card size while dragged. A drag parts the neighbors by half a card and gap and shows a thin peach landing line. Releasing the card on a gap places it without locking it. A placed card sits 14px higher, tilts by 3deg, has a peach border and wobbles. The player can drag it again, move it with the arrow keys, or return it with Escape or a release away from the timeline. A gap click places the card too. Only Lock in sends the placement, and the locked card lies flat on the timeline.

Why: the approved mockups expect a separate lock step, a clear placed state and a gap target that also works without a drag.

## 2026-12-17 | Game controls announce once and pause with the game

Decision: the game screen keeps one persistent polite status region in the center turn tag. It carries the phase, turn and guess feedback messages. The visible feedback toast and the correct guess toast are decorative copies with `aria-hidden`, because the status region announces the same text. Unread chat counts are tracked in the client from live chat events for messages from other players while chat is closed, and they clear when chat opens or the connection closes. The round intro and the phase timers run from their server deadlines on a 250ms tick, stop while the game is paused, and use linear animations with a reduced motion fallback. The pause dialog is opaque and the game behind it is inert. On tablet widths the navigation rail moves behind a 48px menu button while the voice rail stays visible. The round intro keeps its ring and tick outside the status element.

Why: repeated announcements interrupt screen reader users, timers that run during a pause mislead every player, and the tablet screen needs the width for the timeline.

## 2026-12-17 | The game screen shows no explanation text

Decision: the game screen drops the line under the turn tag (the win condition and the hint to drag again), the guessing rules under Lock in, and the placement caption. The status region carries the turn, the win condition and the dragged or placed gap for screen readers.

Why: the owner asked for little text on screen. The card position and the turn tag already show the same facts.

## 2026-12-17 | Betting and reveal mark the gaps and the result on the timeline

Decision: betting targets are buttons on the timeline gaps and show only to a player who can still bet. The countdown and betting clocks sit above the timeline, and the turn tag carries the player to bet against and, at the reveal, the next player and DJ. The reveal result is a card outline and a short toast. A locked row fades a side only when the row continues past it.

Why: the approved mockups carry these facts on the timeline and the tag with very little text, and an outer gap must stay visible when the row fits the screen.

---

## 2026-12-17 | The lobby lays out against the window, not a scaled stage

Decision: the group lobby drops the scaled 1288x900 `GameStage`, which no screen uses now. Desktop and tablet players move along an ellipse that `frontend/lib/lobby-orbit.ts` sizes from the rendered controls, up to the approved 460 by 300 radius (248 by 370 on a tablet). Names get shorter and then avatars get smaller when the space is tight, and the players become a still grid when no ellipse fits. A phone shows the grid, opens both rails from buttons and scrolls when the content is taller than the screen. A guest opens Settings to read the DJ mode and the cards to win.

Why: the scaled stage shrank the join code and the touch targets on small screens. A fixed ellipse overlapped the controls at 1280x720 and on tablets.

---

## 2026-12-17 | The whole app is redesigned

Decision: Story 58 redesigns every screen. The approved game screens stay as they are. The other screens follow in six batches: the app frame and playlist screens, the song and import screens, history, settings and the game views without a mockup, the login and public pages, the landing page, and admin. Each batch is mockups, owner approval, then the build with tests. One light theme and contrast pass comes last. The landing page keeps its look and gets improvements only. All interface text is rewritten in short plain English. This replaces "Story 58 covers the game screens only" (`ARCHIVE.md`). It also replaces the part of "Only the game screens get a new design" (2026-12-16) that keeps the other screens. The rest of that entry stays in force.

Why: the interface is inconsistent across screens and much of its text reads as generated. Redesigning only the game screens leaves both problems in place.

---

## 2026-12-17 | Playlist actions are visible and members open from a picture stack

Decision: the playlist page shows every playlist action without a menu, and song rows show their actions as buttons. Members are a stack of overlapping profile pictures in the header, and clicking it opens the full member list. In that list the owner has icon buttons for Kick and Ban, and the song permissions sit under a three-dots menu on each member row. The invite code is always visible next to the playlist title, and clicking it copies the invite link. The page has no member column.

Why: the owner wants every option available right away. A member sidebar or panel left empty space and took width from the song list.

---

## 2026-12-17 | Profile settings centres the player's picture and name

Decision: profile settings is one centred group with the picture, username, email and Save changes. Two-step sign-in and Your data are round buttons beside it, and Delete account is a quiet button below it.

Why: the owner chose this layout over a player card and a row of setting cards, and rejected stacked form cards.

---

## 2026-12-17 | Phone pages scroll as a whole, and Ban asks first

Decision: on a phone the page scrolls as a whole, with no separately scrolling list, and only the bottom bar and the game bar stay fixed. Banning a playlist member needs a short confirmation.

Why: the owner found that a song list scrolling under a fixed header had too little room. A ban cannot be undone by rejoining.

---

## 2026-12-18 | Redesign mockups approved

Decision: the owner approved all redesign mockups in dark theme, set by set in this order: app frame and menus; playlists, playlist page and Explore; profile settings with two-step sign-in, account deletion and the picture picker and crop; edit playlist; add song; song page and edit song; import; landing and guest join; sign in, invites, public and error pages; game history; the remaining game views and lobby panels; party mode; admin. The playlist page has outlined 44px Edit playlist, Export cards and Leave playlist buttons, a stacked member picture group that opens a popup, and an invite code beside the title that copies the link on click. Profile settings use the centered layout. Edit playlist is a centered 800px column. Add song, song page and edit song use the larger original frames, with the 520px song card. Import uses the in-between density, a column of about 1016px with 28px titles, and the import from playlist select and confirm frames stay unchanged. Admin has tabs along the top of each page and one Admin item in the rail. Guest play by join code with ready-made pictures and no upload is drawn in the guest join mockups and still needs a backend definition. Where the docs and mockups differed in small ways, the docs follow the mockups: `MANUAL_ENTRY` songs have no confirmation, report or Remove, and edit playlist has no members column.

Why: the owner reviewed every set and approved it. The build follows the approved frames.

---

## 2026-12-18 | Density is the owner's call

Decision: a screen is not shrunk or made calmer without a before and after comparison that the owner approves. The larger original frames of add song, song page and edit song stay authoritative over the smaller redraws.

Why: the owner rejected smaller redraws that changed density without being asked.

---

## 2026-12-18 | In-room play model

Decision: this replaces the 2026-12-16 entry "Semi-remote mode rules" and the separate DJ device of the 2026-12-14 entry. The device that starts the lobby is the TV by default. There is no paired TV or DJ device and no pairing code. The DJ is a player. The DJ rotates by default or stays fixed, set in the host's game settings exactly as in online play. The DJ never places a card, never guesses and never bets. Every other member joins by the 4-letter code on any device, and controller screens exist for phone, tablet and desktop. The TV and controller game screens are the approved game screens with only the inapplicable controls removed. Controllers use the same full-size timeline, up to 20 cards, with no miniature cards. Betting is the normal timeline: the player moves a token into a gap and then presses Lock in, and the first player to lock a token into a gap takes it, as in the board game. On a phone, Lock in sits directly under the timeline and the artist and title fields sit at the bottom. Room mode has no audio check, audio pause or screen sharing, supports 2 to 8 players, keeps the 90-second disconnect rule, and removes the unused game start and presence routes as before. The TV is a display and not a player, and it is not counted as a member. The host plays by joining with the code from their own phone or laptop with their account, so the same account on two devices causes no conflict. The TV shows the DJ as a small tag. The DJ cannot bet, in remote and in room mode, because the DJ sees the track and knows the release year. The server already enforces this (`eligibleBettors` in `GameSessionRoundEngine` excludes the active player and the DJ). The DJ starts with the same tokens as everyone, and they stay unused while the player is DJ. Remote betting stays as approved: a token is placed the moment it is dropped. Only the party controllers add the Lock in step. A token moves freely before locking and a locked token is final. A winning bettor's token is spent and the winner gets only the card. Skip bet sits under Lock in on the controllers.

Why: the owner rejected a separate paired device. Room play should look and work like online play, with fewer controls, and any laptop or phone should be able to play.

---

## 2026-12-18 | The light theme maps from the dark theme

Decision: no light theme mockups are drawn. The light theme maps color for color from the dark theme and needs no approval step. The moving waveform on public pages and the 12 ready-made pictures are deferred with no date and block nothing.

Why: the owner does not use the light theme and wants effort on the dark theme.

---

## 2026-12-18 | User-facing quality comes first

Decision: less important screens and work are deprioritized in favor of user-facing quality. The admin screen rebuild and the legal pages (privacy policy and terms rewrites, their approval, the published pages and the sign-up consent) run last, together, after Release 5. The admin screens need no fancy redesign. The five current admin rail links stay reachable until the admin rebuild.

Why: the owner needs the user-facing screens to be good, and an admin UI that only works is enough.

---

## 2026-12-18 | Guest play by join code

Decision: guests join in-room (party) games only. A guest joins by the 4-letter code with no account, chooses a name and a ready-made picture with no upload, and gets a temporary token bound to that one lobby. A page refresh restores the guest, and the guest record is deleted shortly after the game ends. Code guessing is rate limited per address, a code works only while its lobby is open, a lobby holds 8 players at most, the host can remove anyone, and names are filtered. Guests cannot use playlists, history or uploads, and can use chat. The server stores only the name and the picture choice. The privacy policy needs a guest line, and the owner approves its wording. The task breakdown in `TASKS.md` under story 59 is a draft that the owner checks before any build.

Why: a visitor should be able to play at a party without an account, with the smallest amount of stored data.

## 2026-12-18 | The DJ can skip the song

Decision: the DJ can skip the current song during a turn, before the reveal, when the song is broken, unsuitable or leaked. The same player keeps the turn and guesses a new song. A skipped song never returns in that game. Each game allows 3 skips, a cap the owner can still change. Each skip reports the song to the admin queue with the reason the DJ picks: Broken link, Not suitable or Song was leaked. Only the DJ can skip. The timer restarts for the new song, bets placed on the old song are cancelled, and the tokens return. Other players see a short Song skipped notice with no title and no year. The DJ still never places a card, guesses or bets, and the DJ screen never embeds a YouTube player. The mockups are `RebuildDjSkip*` in `docs/design/source`, and the task breakdown is in `TASKS.md`.

Why: a broken or unsuitable song, or a song that leaked its answer, should not end the turn or force a bad round. The report sends broken songs to the admin queue so they get fixed.

---

## 2026-12-17 | Results rows carry the avatar and turn order of the game

Decision: the results ranking and leaderboards store each player's avatar URL and turn order. The client takes the player color from the turn order, the same color the game screen uses. Below 1024px the three leaderboards share one column with tabs.

Why: session rows are purged when a game ends, so the results must hold what the screen draws. Three columns do not fit a tablet beside the voice rail.

---

## 2026-12-18 | Unused game start and presence routes are removed

Decision: the core service drops `POST /api/groups/{groupId}/session/generate`, `session/start-with-songs`, `session/start-custom`, `disconnect`, and `reconnect`, with their request DTOs, staged song pools, and the second difficulty-selector path. `V68__drop_group_staged_songs.sql` drops `group_staged_songs`. Group settings choose the difficulty tier or playlists, and `start-session` with `audio-check/start` remains the only start flow.

Why: no client calls these routes. The 2026-12-16 room mode rules chose removal. The group playlist and difficulty tier settings now cover every start.

---

## 2026-12-18 | Group and session store the room or remote play mode

Decision: `Group` and `GameSession` store `PlayMode` (`ROOM` or `REMOTE`, default `REMOTE`) in `V69__add_play_mode.sql`. `GroupDetailDTO`, `GameSessionDTO`, and `UpdateGroupSettingsRequest` expose `playMode`. A room group starts through `start-session` without `AUDIO_CHECK`: the group locks and broadcasts `GAME_SESSION_STARTED`, and `SessionStartService` creates a `ROOM` session with `DjMode.ROTATING`, every player `canDj = false`, and no audio status or capture ID. `AudioCheckRules` requires no members and reports no blocker beyond the 2 connected players and song pool. `SessionAudioRules` returns no required or blocking sharers for `ROOM`, so no audio status or disconnect grace period pauses the game. The lobby hides the phone notice and audio share warning, the session page hides the DJ role, audio share warning, pause overlay, and audio capture mesh in room mode. Remote mode keeps the existing audio check, share rules, and pauses.

Why: room mode plays the song on a separate DJ device, not through a player's browser share. Existing groups and session tests keep remote mode by default.

Note, 2026-12-30: partly replaced. Now room mode is the default and has a DJ, rotating or fixed.

## 2026-12-18 | Remote play mode sits behind a server-side account allowlist

Decision: `RemotePlayModeAllowlist` gates remote play by account email. The `play-mode.remote-allowlist` property holds a comma list of emails, `*` opens remote mode to every account, and an empty list closes it. Production reads the list from `REMOTE_MODE_ALLOWLIST` and defaults to empty. Development defaults to `*` in `application-dev.properties`. `GroupService` and `SessionStartService` call `requireAllowed` before a remote group creation, a remote settings change, an audio check, and a session start. A null play mode resolves to `ROOM` before the gate runs, so only an explicit `REMOTE` choice needs an allowlisted account. `UserDetailDTO.remotePlayModeAllowed` carries the result to the client, and the lobby settings panel hides the Remote option and defaults to Room for an account that is not allowed.

Why: remote mode reaches external audio sharing and is for the public launch, not the family in-room game. The server stays the source of truth, and the lobby matches it so an unallowed account never offers remote play.

## 2026-12-18 | Room mode shows a rotating DJ player who runs the song and never bets

Decision: room mode keeps the per-round DJ player that core already assigns. `buildSessionBoardModel` marks the round DJ `isDj` in room mode, not only in remote mode, so the DJ phone shows the DJ screen with the `"Open on YouTube to play"` link-out. The DJ screen has no place, guess, bet, or Lock in controls. Room mode has no audio share, so the DJ screen shows `"Play it out loud for the room."` instead of a sharing chip, and no audio share warning. `GameSessionRoundEngine.eligibleBettors` already excludes the round DJ, so the UI now matches the server and the DJ keeps the starting tokens unused.

Why: the earlier room mode hid the DJ role and no device ran the song, although core still picked a DJ each round and the link-out route answered 200. The owner rule is that the DJ is a rotating or fixed player who runs the song and never bets, the same as remote mode, with no separate DJ device and no screen share.

## 2026-12-18 | Room is the default play mode for new groups

Decision: a new group starts in `ROOM`. `GroupService` sets the default, the `Group` entity field defaults to `ROOM`, and `V70` sets the `groups.play_mode` column default to `ROOM`. The lobby and the invite join page show no desktop-only notice for a room group: `GroupInvitePreviewDTO` now carries `playMode`, and the join page reads it. The lobby settings panel shows the DJ mode setting, rotating or fixed, in room mode as well, and defaults a group with no stored play mode to Room. Remote mode stays a deliberate choice behind the allowlist.

Why: the family in-room game is the launch target, so the common case is room play on each person's own phone. Room mode never shares audio, so the desktop-only warning does not apply to it. Room mode has a rotating or fixed DJ, so the DJ mode setting belongs in room mode too.

## 2026-12-18 | Room mode hides the voice rail

Decision: the voice sidebar returns null for a room-mode group, so the 76px voice rail never shows in a room lobby or game. Players in one room talk in person. Remote mode keeps the voice rail.

Why: room mode has no in-app audio, and the rail took width that the phone game layout needs.

## 2026-12-18 | The room TV is a display-only route, not a paired device

Decision: the room TV is a display-only frontend route at `/sessions/{sessionId}/tv`, not a separate paired device. The device that starts the lobby opens this route to act as the TV. It reads the live session like any player screen and shows the round, the active player's turn and timer, the DJ name, the active player's placed timeline, the betting countdown, and the reveal, with no controls, no guess fields, no link-out, and never the hidden song of the current turn. The TV is not a member and not a player. The person running the TV joins to play with the 4-letter code from their own phone. The earlier paired presenter and DJ device model with a pairing code is dropped (its 2026-12-16 decision is in ARCHIVE.md).

Why: the family game needs no extra device or pairing. One screen opens a URL and shows the board; everyone plays on their own phone. Keeping the host-can-also-join behavior means nothing that already works breaks.

Note, 2026-12-30: partly replaced. Now the TV is a lobby member that does not play, chosen by the host.

## 2026-12-18 | Guests join an in-room game by code as a lightweight guest user

Decision: a person can play one in-room game with no account, by the group's 4-letter join code. A guest joins as a lightweight guest user (`AuthProvider.GUEST`, no email or password) that fills a normal member and player slot, so the 8 player limit and host removal work unchanged. `POST /api/guest/join` takes the code, a name and a ready-made picture id; it rate limits code guesses per caller address, accepts a code only while the lobby is `OPEN` and not full, filters the name with the member display-name rules, checks the picture id against a fixed set of eight, and returns the access token as a cookie plus a durable restore token. `POST /api/guest/restore` swaps the restore token for a fresh access token while the guest record exists, so a page refresh keeps the guest in the game. A guest carries `ROLE_GUEST`, which the security config denies the account, playlist, saved playlist, upload, import and export routes; a guest still reads its own identity and plays. The game ending removes every guest, its member slot and its guest user, and the guests foreign key cascades on group delete. Guests cannot upload a picture and the server stores only the chosen name and picture id.

Why: the family game lets relatives join on their own phones with no sign-up. A lightweight guest user reuses the existing member, player, chat and session machinery instead of a parallel identity, so guests take real slots and the host can remove them like any player.

Note, 2026-12-30: partly replaced. Now a room holds 16 players.

---

## 2026-12-18 | Phones use a bottom bar, sheets and one labeled icon set

Decision: below 768px the app shell replaces both 76px side rails with a fixed bottom bar of five items: Play, Playlists, Explore, History and Account. Play opens a bottom sheet with New lobby and a join code. Account opens a bottom sheet with the user card, games, wins, win rate, Profile settings, How to play, theme switch, Admin when allowed, and Log out. How to play opens a bottom sheet on phones and a right drawer on wider screens, and the desktop left rail keeps visible labels under each icon with How to play, theme and Profile at the bottom. Remote voice on a phone becomes a top-right headphones pill that opens a Voice sheet with the member list, Mute, Deafen, Voice settings and Leave voice; voice settings open in a second sheet. The away game bar is slim above the bottom bar on phones. Full-screen lobby and game routes keep their menu drawer and the shell uses `h-dvh`.

---

## 2026-12-19 | Guest removal, voluntary leave and results snapshot

Decision: a guest leaves or is removed with immediate revocation. A voluntary leave in an open lobby deletes the guest row and guest user at once. Host removal during an active game sets `guests.removed_at` and increments the guest user's token version, so the issued access token is refused on the next request and restore is refused; `GuestMemberRemovalListener` marks the player `LEFT` and keeps the rows for game-end cleanup. Open-lobby removal deletes the guest row and user at once, and a voluntary leave during an active game keeps the row for game-end cleanup. Game end and group expiry call `removeGuestsOfGroup`, which removes the member slot, the guest rows and the guest users, and deleting a group cascades to its guest rows.

The guest results snapshot saves the `SESSION_ENDED` payload into `sessionStorage` under `hittiguess-guest-results-<sessionId>` before the guest is deleted. The results page renders that snapshot with no API call and shows a `Join another game` link, and the 401 handler keeps a guest on a saved results path instead of redirecting to login. The security reviewer checklist for denied routes, lobby-bound tokens, removal revocation and deletion is in `TASKS.md` under story 59.

Why: a removed or departed guest must not keep access, and a guest has no account to reload results after game-end cleanup deletes the rows.

---

## 2026-12-19 | Playlist create takes two requests and the palette has eight presets

Decision: the library Create playlist dialog asks for a name and one of eight preset colors: mauve, peach, pink, green, blue, yellow, teal and red. `POST /api/users/me/playlists` stays bodyless and creates the default `New playlist` with the default color, and the dialog follows it with `PATCH /api/playlists/{playlistId}` with the chosen name and color before it opens the playlist. If the create request fails the dialog shows `Couldn't create the playlist. Try again.`; if the update fails it shows `Couldn't save the playlist name. Try again.` and stays open. `UpdatePlaylistRequest` accepts the eight preset colors, and the frontend preset list uses the same order.

The playlist, playlist detail and Explore screens share the `.lib-*` styles in `frontend/app/globals.css` and one `ModalSurface` that renders a dialog on desktop and a sheet on a phone. The cards use the existing `components/shadcn/*` wrappers and hooks until the design tokens and shared components tasks are built.

Why: the mockups show eight color swatches in one create dialog, while the existing create endpoint keeps its bodyless contract.

---

## 2026-12-22 | CodeQL findings are fixed in code, test security chains included

Decision: the findings of the first CodeQL run are fixed in code, and no alert is dismissed or excluded. The security filter chains in the backend integration tests keep CSRF protection on, and each MockMvc POST sends a token with `csrf()`. Operator scripts print no database host, no part of a credential, and only the type name of an error raised while a credential is in use.

Why: a test chain with CSRF on stays closer to `SecurityConfig`. An error message from an HTTP client can repeat a request header, and a masked secret still shows part of the value.

---

## 2026-12-22 | Tomcat version is set above the Spring Boot managed version

Decision: `backend/pom.xml` sets `tomcat.version` to 11.0.30. The override goes away when the Spring Boot parent manages 11.0.29 or later.

Why: the dependency scan blocks on a critical advisory against Tomcat 11.0.27, and 11.0.29 is the first fixed release.

---

## 2026-12-22 | The song skip is approved and replaces the round

Decision: the owner approved the `RebuildDjSkip*` mockups on 2026-12-19 and the build on 2026-12-22. The DJ can skip at any time before the reveal, including the countdown and betting. A skip cancels bets and returns their tokens, and clears the guesses on the skipped song with the token and the tallies they earned. The cap is 3 skips per game. A skip deletes the round row and creates a new one for the same turn.

Why: a new round id makes every piece of state tied to the old song obsolete on the server and on each client, so no song version field is needed.

---

## 2026-12-22 | Content report targets and limits

Decision: content reports cover public or shared playlists, accounts and chat messages. A group has no name of its own, so the account report covers the display names used in groups and playlists. Guests cannot report. A playlist hidden by an admin stays hidden when its owner publishes it again, stays readable by its address and in the libraries that already saved it, and accepts no new saves. A report keeps a copy of the reported text so that a rename does not hide it.

Why: a report must reach only content the reporter can see, and a guest is limited to one game. The queue needs the wording that was reported.

---

## 2026-12-22 | Account suspension

Decision: an admin suspends one account at a time, guest accounts included, and cannot suspend their own. Suspension ends every session and blocks every sign-in method until an admin lifts it. Lifting it restores sign-in only. The account keeps its content, its email address and its username. Suspending closes the open reports on the account as upheld. The content report queue is where admins suspend, and it lists suspended accounts to lift.

Why: suspension has to stop access at once and stay reversible. Removing content is a separate admin action, and no other admin screen manages users.

---

## 2026-12-22 | Chat mute has a player form and an admin form

Decision: a player's mute of another player is a browser setting. It hides that player's messages and unread counts for that browser only, guests can use it, and the muted player is not told. An admin mute is stored on the account and refuses its chat sends in every group until an admin lifts it. It leaves reading, voice and play unchanged, is set from the content report queue, and leaves the open reports as they are.

Why: a player needs relief at once without a review or a server record. The moderation policy lists muting a player's chat among admin actions, and a muted account should not need a suspension. The report stays open so the admin can still delete the message.

---

## 2026-12-22 | Content report limits and retention

Decision: a report outlives the account it names. A closed report is purged 90 days after it was closed, and an open one stays until an admin reviews it. An account files at most 20 content reports in 24 hours and waits 7 days to report a target again after a dismissal. Admin accounts cannot be suspended.

Why: deleting an account must not clear it from the review queue. The limits bound what one account can put in front of admins.

---

## 2026-12-22 | Suspended accounts can export and delete their data

Decision: the owner decided that a suspended account can still export and delete its own data. It proves its identity with its password and second factor, or with Google, and receives a 10 minute token that only the export and deletion routes read. Every other suspension block stays. Deletion keeps the reports about the account and frees its email address for a new registration.

Why: access to and erasure of personal data do not depend on the account's standing. A separate token and separate routes keep a suspended account out of everything else.

---

## 2026-12-22 | Copyright takedowns are permanent and recorded in the audit log

Decision: a takedown deletes a playlist, an account's profile pictures or a catalog song. The admin audit log is the takedown record and holds the removed name or title and the reason. A removed Google picture stays removed on later Google sign-ins. A guest has ready-made pictures only, so pictures are taken down by account. The `/copyright` page sends notices to `contact@hittiguess.com` and states the 7 day review time of the moderation decision.

Why: hiding a playlist leaves it readable by its address, which does not remove infringing content. The audit log is already append-only and names the admin and the time, so no second record is needed.

---

## 2026-12-22 | The first-run How to play panel is recorded on the account

Decision: a new account sees the How to play panel once. The account stores that it was closed, and accounts created before the change count as having seen it. Guests never get it. The panel reuses the approved How to play sheet, with rule topics added under the five steps.

Why: a browser flag would show the panel again on every device and after a storage reset.

---

## 2026-12-22 | Browser notes follow the features a player can use

Decision: no browser note appears for a room game. A phone gets no song sharing note at sign-up. Voice support is detected from the browser's features and song sharing from the supported list in `GAME_DESIGN.md`.

Why: room mode is the default and works on phones. Current Safari and Firefox run voice chat and only lack song sharing.

---

## 2026-12-22 | Accessibility fixes keep the approved look

Decision: light theme text in warning, peach, pink and destructive colors uses darker "ink" tokens, and fills keep their colors. The light primary and green tokens are one step darker. A timeline that waits for another player is desaturated and no longer faded.

Why: these pairs failed WCAG AA contrast. The fade made card text unreadable for the DJ and for spectators.

---

## 2026-12-22 | JavaScript budgets are checked per route in CI

Decision: CI fails when the gzipped first-load JavaScript of a route is over its budget, or when on-demand code is part of it. The budgets sit a few percent above the measured sizes.

Why: the check needs no browser or server, and it catches a large import as soon as it is added.

---

## 2026-12-22 | Join codes stay 4 letters behind guess limits

Decision: join codes keep 4 letters. Account and guest joins share a limit of 10 missed codes per address and 300 overall in 10 minutes.

Why: the 4-letter code is an approved part of the screens. The limits slow a search from one address or many. A longer code is a later owner choice.

---

## 2026-12-22 | A taken-down video cannot be added again

Decision: a song takedown blocks the video ids of the song. Adding or importing one answers 409.

Why: a removed song could come back with the next import.

---

## 2026-12-22 | Alerts run without shipped metrics

Decision: the alert specifications use Azure Monitor metrics, Grafana log and trace queries, and external checks.

Why: no collector sends Prometheus metrics from Azure, and adding one costs a running container.

---

## 2026-12-22 | The landing page adds screenshots and a FAQ

Decision: the landing page keeps its approved look. It adds Play in three steps, with one screenshot per step in both themes, and a FAQ made of native `details` elements. The screenshots come from a local room game with made-up names.

Why: the launch tasks ask for screenshots and answers about price, ads, accounts, browsers and where the music plays.

---

## 2026-12-23 | Legal terms, privacy choices, and launch defaults confirmed

Decision: the privacy policy and terms of service are published from `docs/legal/` using Darius Turcu and `contact@hittiguess.com` with no personal address or phone number. Users grant a non-exclusive licence to run the service that ends on deletion (catalog songs stay without attribution). Contract performance and legitimate interest serve as the GDPR legal bases, with ANSPDCP listed as the supervisory authority. US providers rely on Standard Contractual Clauses or the EU-US Data Privacy Framework where applicable. Takedowns notify the uploader, suspend repeat infringers, accept email disputes, and keep mailbox notices for 3 years. Admin audit logs and song reports carry a 2-year retention target, and catalog songs stay indefinitely. Warranty and liability exclusions apply to the extent allowed by consumer law, Romanian law and courts govern subject to mandatory consumer rights, and material changes re-prompt signed-in accounts. Guest display names remain in other players' game history.

Product and security defaults confirmed alongside the legal choices: skip a global password failure cap across all addresses (S-L3), keep the `JoinCodeGuard` 300-miss global cap for launch, hide the remote-mode `checksSongShare` warning on public `/register`, keep automatic DJ handoff when a DJ leaves mid-game, and target 300 verified songs per difficulty tier for launch.

Why: these choices complete the legal drafts so `/privacy`, `/terms`, `/legal`, and sign-up consent can ship without blocking on further wording changes.

## 2026-12-23 | Song reports and admin action records are deleted after 2 years

Decision: two daily jobs in core delete song reports and `admin_audit_log` rows created more than 2 calendar years ago. Song reports of every status are deleted, open ones included. The period is a code constant. Song confirmations and `blocked_videos` rows are never removed by these jobs. The audit log is no longer strictly append-only: rows are never changed, and only the retention job deletes them.

Why: the published privacy policy promises both periods, and takedown enforcement does not read the audit log.

## 2026-12-24 | GHSA-j78m-9g88-c867 is ignored until 2027-02-01

Decision: `backend/osv-scanner.toml` ignores this `jjwt-impl` advisory. The entry expires on 2027-02-01. A test holds that the token parser rejects a compressed encrypted token. The exception is removed when a fixed `jjwt` release exists, and it is removed or reviewed before core gains any decryption key.

Why: the finding affects encrypted tokens only. Core parses signed tokens only and configures no decryption key. No fixed release exists, so the security check would otherwise fail on every pull request.

## 2026-12-25 | Core keeps itself awake while it processes songs

Decision: core runs with a minimum of 0 replicas to hold down the hosting and database bills. While pipeline jobs are processed, core requests its own public liveness address every 60 seconds, so that the request-based scale rule does not stop a queue run. The requests end 35 minutes after the last job, which covers the longest retry delay. This supersedes the one always-on replica of 2026-10-17 for core.

Why: an always-on replica costs too much and keeps the database busy. A scale rule that reads the queue from the database would also keep the database awake.

## 2026-12-25 | `gpt-6-luna` reconciles the sources

Decision: the default reconciliation model is `gpt-6-luna`. It replaces `gpt-5-nano`. `DeepSeek-V4-Flash` still reads Wikipedia.

Why: OpenAI shut down `gpt-5-nano` on 2026-12-11 and names `gpt-6-luna` as its replacement. On the 70-song test with `gpt-6-luna`, the new model scored 66 of 70 when it reconciled every song, and so did the production rules. Two misses had no usable source data or two sources on the same wrong year. In the other two, the model chose between sources that disagreed. The sources were fetched again, so the figure is not a like-for-like comparison with the 69 of 70 measured with `gpt-5-nano`.

## 2026-12-25 | A busy MusicBrainz server does not slow the pace

Decision: a refusal that MusicBrainz marks as server-wide (`x-ratelimit-zone: global`) is retried at the normal pace, up to 8 attempts per request. Any other refusal slows the pace as before. The AI service keeps successful responses in memory for one hour, at most 256, so a retried song repeats only the failed searches. The baseline pace rises from 67% to 100% of the documented limit of 1 request per second.

Why: MusicBrainz refused most requests during a large import because its server was busy. Slowing down did not reduce the refusals and stretched the import past a day.

## 2026-12-25 | Search load shedding counts as server load

Decision: the pace is kept when `x-ratelimit-who` is `global` or `search-shed`. This replaces the check on the `global` zone alone.

Why: production refusals are split between the two, and both describe the load on the MusicBrainz servers, not the pace of this caller.

## 2026-12-25 | A busy MusicBrainz server does not use up attempts

Decision: when every attempt at a MusicBrainz request is refused because of server load, the stage answers 429 with a retry delay of 60 seconds. Core reschedules the song and counts no failed attempt.

Why: MusicBrainz can refuse every request for minutes. Songs must not fail for good because of it.

## 2026-12-25 | The betting window lasts 30 seconds

Decision: the betting window lasts 30 seconds. This replaces the 15 seconds in the earlier round timer and betting decisions. A bet stays final, and a player cannot withdraw it.

Why: a playtest showed that 15 seconds is too short to choose a spot.

## 2026-12-25 | Phone players drag their card

Decision: a phone player places a card by drag and drop, the same way as on a desktop. This replaces arrow buttons on the phone.

Why: a playtest showed that drag and drop works well on a phone.

## 2026-12-25 | TV mode is an optional setting, built later

Decision: room play works with no TV by default, and the lobby creator plays. A later settings toggle turns on TV mode. The host picks which joined player is the TV. That screen does not play. It shows what players see, with more information. It needs a mockup first.

Why: a playtest showed that a game on phones alone is playable.

## 2026-12-25 | A guest picture is stored in the avatar field

Decision: a guest's ready-made picture is stored as `guest-picture:<id>` in the member's avatar field. Players, results and chat messages copy that value, and the client draws the picture for it.

Why: every place that shows an avatar already receives this field, so no schema change is needed. A user request cannot set it, because a request accepts only a Google image address.

## 2026-12-25 | Touch screens use 16px text fields

Decision: on a coarse pointer, inputs, text areas and selects use at least 16px text. Page zoom stays enabled.

Why: a phone browser zooms the page into a focused field with smaller text.

## 2026-12-25 | A fixed DJ is not a competitor

Decision: results, rankings, the winner, game history, statistics and in-game player counts leave out a fixed DJ. A rotating DJ is a normal player. When a fixed DJ leaves and the role passes on, the new DJ stays in the results only with turns of their own before the handover.

Why: a fixed DJ never plays, but showed up in the final results of a playtest.

## 2026-12-25 | A returning browser keeps its seat

Decision: the guest join request carries the restore token that the browser holds. When the token belongs to a seat in the same group, core returns that seat and creates no new one, also after the start. The client drops the token only when core answers that the seat is gone. A player who left by accident gets a Rejoin prompt.

Why: in a playtest, people who came back joined again as new players and filled the room.

## 2026-12-25 | The admin can remove any player during a game

Decision: the admin can remove an account or guest player while a game runs. The player leaves the game as `Left`, and turns, the DJ role and the two-player minimum follow the rules for leaving. A `Left` player can no longer read the game or subscribe to it.

Why: a stuck or missing player blocked the others in a playtest.

## 2026-12-25 | A phone shows the viewer's own cards in a strip

Decision: below 768px, a player who is neither placing nor the DJ sees their own timeline as a strip of small cards under the active player's timeline. The large timeline keeps its size and behaviour.

Why: a player needs their own years to judge a bet and to follow the race, and the owner approved the strip as a mockup.

## 2026-12-25 | Browser translation is turned off

Decision: every page asks the browser not to translate it.

Why: automatic translation rewrites text on the page, and the app then crashes to the error page on its next update. Players saw this on phones with translation on.

## 2026-12-25 | Room mode holds 16 members

Decision: a room group holds 16 members, the DJ included, and the TV is not a member. A remote group stays at 8, and a group with more than 8 members cannot switch to remote. This replaces the room mode limit of 2 to 8 players. A game starts with the saved card target lowered to the maximum for its player count. The WebSocket send buffer limit rises from 1 MiB to 2 MiB per socket, which holds three of the largest session snapshots. Request rate limits do not change.

Why: a party has more than 8 players, and room mode has no peer voice mesh. Members can join after the admin saves a target of up to 20 cards. A snapshot of 16 full timelines is about 1.5 times the largest one for 8 players.

Note, 2026-12-30: partly replaced. Now a TV is one more member, outside the limit of 16.

## 2026-12-25 | One link preview image for every link

Decision: site links and invite links share one preview image. It shows the logo, a row of song cards and a timeline in the app's colours. `app/fonts` holds TTF copies of Baloo 2, Bungee and Space Grotesk for it.

Why: the old image did not match the app. The image renderer cannot read WOFF2 fonts.

## Game screen on phone and desktop (2026-12-26)

The DJ screen never shows the song's card. Desktop shows the turn text with the timer under it, the timeline owner label and the viewer's own timeline strip, as the phone does. Guess results stack in a fixed slot inside the game screen, two at most, instead of floating toasts that cover other elements.

## 2026-12-26 | Bracketed title parts are optional in guesses

Decision: a title guess is correct when it matches the full title or the title without its bracketed parts. Artist guesses are unchanged.

Why: players know the song by its short title.

## 2026-12-29 | Ease of use for new players comes first

Decision: the playtest list at the top of `TASKS.md` comes before other work. The comparison of every built screen with its mockup is dropped, except for the enter code screen, which follows its mockup. After sign in, players land on a full Play page. Every account has one of 16 ready-made artworks by default, and the Google picture and an uploaded photo are optional. Removing a picture returns to the artwork.

Why: playtests with family and friends showed that new players get lost before the game starts. The phone game screen works well and stays as it is.

## 2026-12-29 | Guests stay in the lobby after a game

Decision: a guest keeps its record, member slot, name, picture and restore token when a game ends, and can play the next game in the same lobby. The guest is deleted at once when it leaves an open lobby or the host removes it, and with the lobby when that closes. A lobby expires 30 minutes after its last game ends when no new game starts. A guest who leaves or is removed during a game is still deleted when that game ends. The results page shows Play again to guests, and the browser keeps the restore token. This replaces the deletion of every guest at game end in the 2026-12-18 and 2026-12-19 guest decisions, and the `Join another game` link. Game history stores a guest's name with no account link, so a game is still deleted with its last account.

The privacy policy and the terms describe the same rules. The owner approved the wording on 2026-12-29.

Why: at a party the same people play several games in a row, and guests had to join again after each one.

## 2026-12-29 | Profile pictures are sharp squares with a versioned address

Decision: an upload is stored as a square JPEG of at most 512px. The browser crops and turns the picture upright, and the server crops and encodes it again, which removes the metadata of the file. Playlist covers stay pixel art. Every screen shows the upload, then the Google picture, then the first letter. The picture address ends with the md5 of the picture, computed by the database, so no migration is needed. A browser keeps a picture for one day.

Why: the pixel effect made a photo hard to recognise. A versioned address shows a new upload at once and lets the browser keep an unchanged one. The address contains the numeric account id, and a public invite preview can show it. The id gives access to nothing but the picture. Pictures from before this change are 32px and stay soft until their owner uploads again.

## 2026-12-29 | The game reconnects when the player returns

Decision: a return to the page or to the network connects a dropped socket at once and checks a socket that looks open. The check is a subscription to `/app/connection-check` with a 2 second limit. The first retry waits less than half a second, and longer waits stay for repeated failures. The word Reconnecting shows only after 2 seconds.

Why: a phone closes the socket while the player is in the YouTube app, and the old fixed 3 second wait started only after the return. The message broker sends no receipts, so the check needs its own destination. Random delays keep all players from connecting at the same moment after a server restart. The core service must be live before the web app, because an older core service refuses the check.

## 2026-12-29 | New account menu and settings page

Decision: the owner approved a new account menu and settings page. Both use one picture with a camera button, one statistics strip, and plain rows. On a computer the menu is a pop-up of the dialog type and no longer a menu of the `menu` type, because it holds links, buttons and a file picker. Text sizes use `rem`, and rows wrap when the text is large. Sheets take up to 280 ms and pop-ups 200 ms, with only opacity and transform, and no motion when the system asks for less.

Why: the old proportions felt childish, and older players use large text. Light theme colours map from the dark design one by one.

---

## 2026-12-29 | Play is a page and phones have one menu

Decision: `/play` is the first page after every sign-in and holds both ways into a game: a code and a new lobby. The Play popup and the Play sheet are gone. Phones use one bottom bar on every app page. The game and results screens open it from a button. The four code boxes are one text field with four drawn boxes.

Why: new players typed the game code into the playlist field, because the popup was hard to find. The phone lobby showed the computer rail, where entries were cut off or doubled. One real field keeps pasting, deleting, code suggestions and screen readers working without extra code.

---

## 2026-12-29 | Landing answers open with grid rows

Decision: the landing questions are buttons whose answers grow with `grid-template-rows`. They replace `details` elements. A `scripting: none` rule shows all answers when scripts are off.

Why: Safari does not animate the height of `details`, and the answers must stay in the HTML for search engines.

## 2026-12-29 | A year read from the video is only a proposal

Decision: when no music source has a year, the song gets the original release year that the video's description states. When the description states none, it gets the upload year. Both are low confidence and `NEEDS_REVIEW`. The precheck reads the stated year, and code accepts it only when the description contains it and it is not after the upload. A year from the video never replaces a year the song already has: it is stored as the proposed year. A stored year of 0 means no known year. The app shows `No year` for it, and the song never enters a game, a catalog search or a printed card. No migration changes stored rows.

Why: a failed lookup stored 0 as the year, and an old song on a new upload got the upload year. Stored rows do not record where their year came from, so a wrong upload year cannot be told apart from a right one.

## 2026-12-29 | The server counts the songs of a choice before it is saved

Decision: the song choice pop-ups ask `song-check` for the count of the unsaved choice, 250 ms after the last tap. The answer uses the same rule as the start. The playlist rows keep their order while the pop-up is open, and the chosen ones move to the top at the next opening.

Why: a sum of playlist sizes counts a shared song twice and counts songs that cannot be played. The short wait turns a row of quick taps into one request. A row that moves on a tap makes the next tap land on the wrong playlist.

## 2026-12-29 | Shared places on the results

Decision: places use competition ranking for cards, artists and songs, so the places after a tie are skipped (1, 1, 3). The podium has one step for each place and holds every player of that place. `Everybody wins` appears when all players share first place. A board with only zeros has no leader, and history shows no guess rank for a player without correct guesses. The results page, the TV and the downloads follow the same rules.

Why: a game ends at the end of the round, so several players often share first place, and the podium left some of them out.

## 2026-12-29 | A fixed DJ is always a named player

Decision: the lobby settings no longer offer "First to join" as a fixed DJ. The admin picks a player, and `Save` waits for that choice. The server still accepts a fixed DJ mode without a player, for a chosen player who leaves before the start, and then uses the player who joined first. Cards to win is typed or stepped by one, and the box shows the range for the current number of players.

Why: the drop-down lists hid what the two DJ choices mean, and an automatic DJ surprised the group at the start.

## 2026-12-29 | The TV is a lobby member that does not play

Decision: the host turns on the TV in the lobby settings and chooses a joined member, an account or a guest. The group stores that member, and a game creates no player for it. The TV does not count for the 2 to 16 players, the range of cards to win or the songs that a game needs, so a lobby with a TV holds up to 17 members. The host and the fixed DJ cannot be the TV, and the host role never moves to it. Remote play turns the TV off. The choice changes between games only. A TV that leaves or loses its connection never stops a game.

This replaces the parts of the 2026-12-18 decisions that made the device that starts the lobby the TV, and the part of the room size decision that said the TV is not a member. It completes "TV mode is an optional setting, built later" of 2026-12-25.

Why: the TV needs the lobby code and the live connection that a member already has. The host starts the game and changes the settings, and a screen without controls cannot do that.

---

## 2026-12-29 | Three game screen layouts, picked by window and text size

Decision: the game screen has a phone, a wide and a compact layout. The window size divided by the browser's text size picks one. The phone layout keeps its look and `song-card.tsx` is unchanged. Guess results use their own stack in the game and not the app's toasts. Cards opt out of the browser's text enlargement, because they already grow with it. One component draws the waveform everywhere. This replaces "the game screen uses the layout it had before the 2026-12-26 game screen change" for screens other than the normal phone.

Why: guests with large text could hardly place a card. Page zoom and large text both leave less room for the same content, so one rule covers both. A toast takes the touch that starts under it and hides older results behind newer ones, and that blocks a drag. Text that the browser enlarges on a card runs out of the card.

## 2026-12-29 | The guest code is checked before the name and picture

Decision: `POST /api/guest/check-code` tells a guest at the code step whether the code opens a game. It changes nothing and shares the miss limit of the guest join, so it gives a guesser no extra tries. The join checks the code again.

Why: guests typed a name and picked a picture before they learned that the code was wrong.

## 2026-12-29 | The host decides about songs with an unconfirmed year

Decision: a playlist game plays every song that has a year unless the host leaves out the songs whose year is not confirmed. The question appears in the playlist pop-up only when the choice has such songs. A song counts as confirmed under the same rule as the "Year not confirmed" label. A difficulty game asks nothing, and a song with no year never enters a game.

Why: a wrong year makes a correct guess lose, but a small playlist can become too short without those songs. The host knows which matters more.

## 2026-12-29 | The number of players is estimated from accounts and a random browser ID

Decision: `hittiguess-player-id` in the browser's storage holds a random ID. The page sends it once per game, and the server stores only its SHA-256 hash. The hash enters the history when a game finishes and is deleted with the account. Accounts and guests that share a browser count as one person, and an account on two browsers links both. An account marked as a test account is left out together with its browsers. The dashboard shows the estimate, the accounts and the guest devices.

Why: guest records are deleted after a game, so names cannot be counted. Joining accounts and browsers avoids counting the same person twice. The number stays an estimate, because one person can use two browsers as a guest and several people can share one computer.

## 2026-12-29 | Clocks tolerate a quarter of a second

Decision: a clock that shows whole seconds treats a rest of up to 250 ms as zero, on every screen. The round screen starts its ring once and does not change its delay while it runs. It does not appear when less than one second is left.

Why: the page and the server differ by a fraction of a second, so a clock of 5 seconds started at 6 and the ring jumped at each tick.

## 2026-12-29 | Every account has one of 20 ready-made characters

Decision: the ready-made pictures are 20 animals with music accessories in one close-up style. Guests and accounts choose from the same set. A new account starts with a random one, also after a Google sign-up. The account chooses between its character, its upload and its Google picture at any time, and every place shows that choice. Deleting the upload, or a takedown, returns to the character. The characters have no names, and a screen reader announces the kind of animal. An account from before this change keeps the picture it showed. This replaces the fixed order of upload, Google picture and first letter.

Why: an account without a photo showed only a letter, and an account could not go back from an upload to another picture. The stored value stays `guest-picture:<id>`, so games, results and chat messages from before the change still work.

## 2026-12-29 | A playlist remembers who added each song

Decision: `song_playlists.added_by` names the account that put a song into a playlist, and playlist pages show that account. `songs.added_by` stays the account that first brought the song into the catalog, and only the admin catalog shows it, with `Admin seed` for seeded songs. A copy from another playlist or an import names the account that ran it. The app does not show who edited a song. An unknown account hides the line.

Why: one catalog song can be in many playlists, so one account per song cannot answer who added it to this playlist. Seeded songs had no account and read as added by a deleted account.

## 2026-12-29 | Results come from the database, and a guest session needs a seat

Decision: `SessionResultsStore` reads the last results of a group from `session_results` on each request and keeps no copy in memory. `POST /api/guest/restore` answers only while the guest holds a seat in the group. A chosen difficulty clears the chosen playlists. `RoundLinkOutDTO` carries only the round and the link.

Why: the copy in memory grew with every group and was never removed. The record of a guest who leaves during a game stays until the game ends, so the record alone does not prove a seat. Difficulty and playlists exclude each other. The DJ screen uses only the link.

## 2026-12-29 | Guests on one network have their own request limit

Decision: `/api/guest/check-code`, `/api/guest/join` and `/api/guest/restore` share a limit of 160 requests a minute for each address, which is 10 for each of the 16 members of a room. They no longer count towards the general limit of 60. `JoinCodeGuard` still limits wrong codes for each address and overall. The join page asks for the current user only when the request carries the `session_hint` cookie. The home page never asks, because the proxy already sends a visitor with that cookie to Play.

Why: players at one party share one address. The login checks and joins of a full room passed 60 requests a minute, so some guests were refused. Code guessing stays limited by its own rule, and a restore token is too long to guess.

## 2026-12-29 | Lobby and game pages open without a login cookie

Decision: `frontend/proxy.ts` no longer sends a request for `/groups/{id}` or `/sessions/{id}` without the `session_hint` cookie to `/login`. The page restores a guest from the token in browser storage, and sends a visitor without a seat to `/login`. All other signed-in pages keep the redirect in the proxy.

Why: Chrome on Android closed during a game and lost its cookies. The proxy cannot read browser storage, so the guest landed on the login page and could not return to the seat. The API still checks every request.

## 2026-12-29 | An old refresh token ends when the new one is used

Decision: a renewal no longer ends the refresh token that it uses. The old token gets its 10-second grace window only after the browser uses a newer token of the same device. Migration `V89` adds `refresh_tokens.device_id`, which every renewal of one login shares. Logout deletes every token of the device. A device keeps at most 5 unused renewals, and the limit of 10 per user now counts devices. This replaces the rotation rule in the 2026-12-16 entry on refresh tokens per device.

Why: the answer to a renewal can get lost when the server restarts, the page reloads or the phone sleeps. The browser then held a token that stopped working after 10 seconds, and the player had to log in again. The cost is that an old token stays valid until the next renewal, which is normally 15 minutes later.

## 2026-12-29 | A chosen username stays and shows everywhere at once

Decision: a new username replaces every name of the user in playlists, the lobby and running games, also a name typed for one lobby or playlist. An old copy that differs from the last username would otherwise stay wrong forever. The user's open sockets close and reconnect, because private messages are addressed by username. A Google login sets the username only when it creates the account.

Why: each place keeps its own copy of the name, so a change on the account page did not show there. Each Google login put the Google name back and removed the player's choice.

## 2026-12-29 | Phone messages in the game use only the top row

Decision: on a phone, guess messages and the skipped song notice show in the row between the menu and the Leave button, one at a time. Two guesses of one player show as one message. The bar "Your turn: get ready" is removed from the screen and stays in the status region for screen readers. Wide screens keep their stack. This replaces "guess results use their own stack" of the 2026-12-27 layout decision for phones.

Why: every other place on a phone holds a card, the clock, a field or a button. The title under the row already says whose turn it is.

## 2026-12-29 | Every frontend change is checked in a full game on many browsers

Decision: a change to a screen, an animation or the game flow needs a full game in Chrome, Firefox and the engine of Safari on computer and phone sizes, with the pictures looked at, before it is called done. The local skill `verify-hittiguess` holds the script and the steps. Changes for phones also need the iPhone simulator and the Android emulator.

Why: unit tests passed while controls covered each other and cards jumped on real screens.

## 2026-12-29 | One song card design for the whole app

Decision: the card of the game is the only card design. Its measures live in `frontend/lib/song-card-design.ts`. The public pages, the login pages, the error pages, the song pages, the TV and the share pictures use it, and mockups copy its measures. A lint rule and `one-card-design.test.ts` stop new copies. `ExampleTimeline` shows the example cards of the public pages.

Why: each page had drawn its own copy. The same card had five looks, with different borders, shadows, text sizes and colors, and new pages kept adding more.

## 2026-12-29 | One logo that leads home

Decision: `LogoLink` in `frontend/components/logo.tsx` is the only logo. Its bars always move, except when the device asks for less motion. It links to `/`. The proxy sends a signed-in visitor on to the Play page.

Why: the logo stood still in the sidebar, was plain text in the footer and had no bars on the error page.

## 2026-12-29 | Waveform bars follow the beat

Decision: each band moves between its own recent low and high, with a 15 ms rise and a 110 ms fall that do not depend on the screen rate. A tap, a key or a return to the page wakes a paused audio context. Room mode has no audio stream, so its bars keep the gentle motion.

Why: the fixed 80 dB scale hid the beat. On the same test beat the bars now swing 49 to 90 percent of their height.

## 2026-12-29 | Tokens are only for bets and show as a number

Decision: a player can collect any number of tokens, and a bet is their only use. Every screen shows one coin with the number. A bet on the timeline shows the picture of the player.

Why: the owner dropped the rule of the original game that trades three tokens for a card. It was never built. The coin pile on phones stopped at four coins and hid larger counts.

## 2026-12-29 | Deploys wait until nobody plays

Decision: the deploy workflow asks core if a game is in progress and restarts it only when none is. The question goes to a public address that answers yes or no, without a count. The wait ends after five hours with a failed run and no deploy. A manual run can skip the wait.

Why: a restart interrupts every running game. The older drain switch needs an admin before each merge, so it was easy to forget. The workflow still holds no admin credentials. The website goes live on Vercel before core when a deploy waits, so a website change that needs a new core must not depend on it at once.

## 2026-12-29 | A waiting screen with a small game covers a sleeping server

Decision: the website shows a full-screen waiting screen when no request gets an answer for 2 seconds. It says that the server starts, shows the step, the progress and the usual time of 35 seconds, and offers a Before or after game that runs in the browser. After 45 seconds it says that the start is slower than usual. After 2 minutes it promises no time. The screen closes by itself when the server answers, and the page then loads what failed. The steps and the time are estimates from a measured start, because the server cannot report while it is down.

The screen appears only when the public health address of core is silent too and the website itself still answers. One slow request or a lost internet connection does not show it. A running game keeps its board and its own reconnect banner. Pages that need no server are never covered at load.

Why: core sleeps after a few minutes without visits, so the next visitor saw only a spinner for about 35 seconds. An always-on replica costs too much.

## 2026-12-30 | The task list is sorted by who can act

Decision: `TASKS.md` groups open work by what it waits for: ready now, an answer from the owner, an account or console, production data, a real device, another task, or a later moment. The archive script moves every finished item out, also when its section still has open items.

Why: finished items stayed in the list until their whole section was done. The list had 244 finished and 70 open items, so nobody could see what was left.

## 2026-12-30 | The Back button of Android acts like Escape in a pop-up

Decision: a pop-up listens to the close request of the browser (`CloseWatcher`) and sends an Escape key press, which every pop-up already handles. The browser history gets no extra entries. Browsers without this feature, such as Safari, keep their behavior.

Why: Back left the lobby or the game while a pop-up stayed open. Extra history entries can collide with a link inside a pop-up and with the page changes of the game.

## 2026-12-30 | Native apps, personalized difficulty, source-match tuning and the Hetzner move are dropped

Decision: the project goes into maintenance mode after the last fixes, with no new features. Four plans end:

- Native mobile apps (story 60). The website serves phones. The Flutter app in `mobile/` is still removed, because it embeds a YouTube player.
- Personalized difficulty (story 30). The shared difficulty levels that are live stay.
- Tuning of the source-match confidence (story 41). The checks that are live stay.
- The move of the backend to a Hetzner server. The backend stays on Azure Container Apps. The deployment files in `scripts/hetzner` are removed.

Why: the owner is content with the game as it is, and each plan adds work and upkeep.

## 2026-12-30 | Players with an expired login on one network share a larger limit

Decision: `/auth/refresh` has its own limit of 160 requests a minute for each address. A request without a valid login has a limit of 960 a minute for each address when the path needs a login or returns a profile picture. That is the general limit of 60 for each of the 16 members of a room. The liveness check has no limit. Other public paths, such as invite previews, keep the limit of 60, and the limits for login and registration do not change.

Why: the server knows a player with an expired login only by the address, and everybody at a party has the same one. After a restart or a pause all phones renew at once and passed 60 requests together, so some were refused for up to a minute. These requests get a refusal or a picture, so a larger limit does not help anyone who guesses.

## 2026-12-30 | Chat keeps the messages of players who left

Decision: the chat history shows the messages of a sender who left the group with the account name and picture.

Why: the history looked up every sender among the current members and refused the whole answer when one was gone, so nobody could read the chat.

## 2026-12-30 | One network may enter 30 wrong lobby codes in 10 minutes

Decision: `JoinCodeGuard` allows 30 wrong codes for each address in 10 minutes. The limit was 10. The overall limit of 300 for all addresses stays.

Why: players at a party share one address. A few typing errors from each of 16 players could stop everyone there from joining by code. The overall limit still caps how fast codes can be searched.

## 2026-12-30 | The owner of a lobby is the host

Decision: every text a player reads calls the owner of a lobby the `host` and a session a `game`. `Admin` means a site administrator, or the owner of a playlist in its member list. Code, API paths and database names keep `admin`, `group` and `session`. The name field of the sign-up form uses `autocomplete="nickname"`, because people sign in with their email and a password manager must not save the name as the login.

Why: the same person was called host on one screen and admin on the next.

## 2026-12-30 | Bet lines stand on the card edges

Decision: the timeline keeps its normal space between cards during the countdown and betting on every screen. A bet line stands in the middle of that space. The first and last lines stand at the outer edge of the row. The round spot or the picture of a bettor lies over the card edges. Both grow with the card: the spot is a quarter of the card, and at least 44px. The picture carries no token. This replaces the 64px column for each open gap on wide screens.

Decision: in a game, `Connection lost. Reconnecting.` is a small line under the round title. Other pages keep the message at the top. On phones a name in the status pill uses the room of the pill before it is cut.

Why: the columns pulled the cards apart and looked like missing cards. The message covered the round title on phones.

## 2026-12-30 | The last plans of the owner

Decision: the game is finished, and only the items in `TASKS.md` stay open. `ROADMAP.md` is gone, because the open list is short enough to need no order. The Flutter app is removed.

Kept: How to play with a video and pictures, the menu button at the bottom center on phones, new text for the landing page, and sound bars that listen through the microphone. The LinkedIn post waits until after New Year.

Dropped:

- Calmer proportions. The present ones are calm enough.
- Shorter text on the game screens. The text is fine.
- Help lines on the game screens about placing and betting. The video explains this, and constant tips disturb the players.
- A time limit for each song source. Each request already has one: 10 seconds, and 5 seconds for YouTube.

Lock in does not send an artist or a title that a player typed and did not send. Guests see no rules by themselves, as decided on 2026-12-22.

## 2026-12-30 | Help inside a pop-up is a tooltip, and reduced motion stops every pop-up

Decision: the help text in the lobby settings is a tooltip. A popover inside a dialog switches off the focus trap of the dialog, and Tab then leaves it. With reduced motion, no pop-up slides or fades, whatever class starts the animation.

Why: a full game played with only the keyboard left the settings box and reached the page behind it.

## 2026-12-30 | Page size limits after the package updates

Decision: the limits for the first JavaScript of a page are 340 KB for the landing page, 390 KB for login, 370 KB for register, 475 KB for the lobby and the game, and 440 KB for every other page.

Why: the package updates of this day add 10 to 21 KB to each page. The growth is spread over many packages, so no single package can be removed. The check stays on and still stops a large jump.

## 2026-12-30 | Four approved pictures and three findings from a game

Decision:

- On a phone the menu button of a game stands in the middle of the bottom row. It keeps its old place at 200% zoom and on results with a voice button, where the row has no room.
- The sound bars can listen to the room through the microphone. Each player turns this on for one game. The sound stays in the browser. The DJ has no such button, because an open microphone can disturb the song on the same phone.
- A song without a chosen color has the card color `#A78BFA`. Songs saved with the old `#8B5CF6` show the new color too, so no stored song changes.
- A held card follows the finger everywhere on a phone. This replaces the rule of 2026-12-25 that kept it above the timeline.
- Text on the game screen cannot be selected.
- A copied lobby link turns its button green, with a check mark.

Why: the owner approved the pictures, and a game showed that the card felt tied to a line on phones, that a drag on a computer marked text, and that a copied link was hard to notice.

## 2026-12-30 | How to play has a tutorial video and live pictures

Decision: How to play is a pop-up with a 2-minute tutorial video, five steps with a picture each, and all rules behind one button. The video is a recording of a real game and is part of the website, not a YouTube video. It loads after a press. The pictures are the real components of the game, scaled down, and not image files. The music is in the public domain (CC0 1.0).

Why: the owner approved the mockup and the video. Live parts cannot fall behind the game design. A file on the own site needs no other service and sends no data to one.

## 2026-12-30 | The landing page starts with a dare

Decision: the landing page opens with "Think you know music? Prove it." and closes with "Ready to prove it?". Every section has one short line. Play in three steps becomes Start in a minute, which shows how to start instead of explaining the round again. The playlists look like the playlist card of the app, with invented covers made of twelve CC0 photos from StockSnap. The credits page names the photographers. The bet shows the coin of the game, and 16 player pictures replace the chat bubbles.

Why: the old text was long and explained the round twice. Real album covers belong to the artists and labels, so they cannot stand on a public page. The owner rejected drawn covers as childish.

## 2026-12-30 | A playlist game needs three times the cards to win

Decision: a playlist game starts only with players × cards to win × 3 songs, the same number that a difficulty prepares. The lobby warns the host with "You could run out of songs." and both numbers. A difficulty game still starts when duplicates leave its prepared pool.

Why: wrong guesses use up songs too. A game with only one song for each card to win could end before a player won.

## 2026-12-30 | Usage statistics count events and name nobody

Decision: the admin pages show how many games, sign-ins, failed sign-ins and new playlists each of the last 30 days had. The events hold no account, guest or game identifier. They are written after the fact on their own thread.

Why: the owner wants to see if people play. Events with an account disappear when the account is deleted, so the counts would change later. A slow statistics database must never delay a game.

## 2026-12-30 | The website goes live after the server

Decision: Vercel no longer publishes `main` by itself. The server deploy calls a Vercel deploy hook as its last step. A change without server code calls the hook at once. This replaces the part of "Deploys wait until nobody plays" that says the website goes live first.

Why: a new website could talk to an old server for hours when a deploy waited for running games.

## 2026-12-30 | Two small plans are dropped

Decision: the answers of the song sources are not kept longer than 30 days, and no script stops Azure at a cost limit.

Why: the owner does not need them. The budget emails stay.

## 2026-12-30 | A removed song fades and its row closes

Decision: a song that leaves a playlist or the To add list fades, and the rows under it move up. Reduced motion removes it at once.

Why: the row disappeared with a jump, so it was hard to see which song had left.

## 2026-12-31 | Alerts come from Sentry, and nothing calls the server on a schedule

Decision: Sentry sends an email for a new or returning live error, for more than 20 events of one error in an hour, and when the website is down. The website reports a server that stays silent for 3 minutes. The planned rules in Azure Monitor and Grafana and the checks of the API and the WebSocket every few minutes are dropped.

Why: a check every minute keeps the server and the databases awake all day, and they cost money only while they are awake. One place for alerts is enough for a project of this size.
