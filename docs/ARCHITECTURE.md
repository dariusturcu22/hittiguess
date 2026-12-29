# ARCHITECTURE.md: Technical Blueprint

## Stack

| Layer | Technology | Notes |
|---|---|---|
| Backend, core | Spring Boot (Java) | Auth, playlist/song CRUD, game session, WebSocket/STOMP. Owns the DB schema. |
| Backend, AI microservice | Python + FastAPI | Metadata pipeline, LLM synthesis, embeddings. Calls OpenAI directly. |
| Frontend | Next.js (TypeScript) | Dashboard, playlist/song management, game UI. Deployed on Vercel. |
| Mobile | Flutter | Deprioritized. |
| Database | PostgreSQL + pgvector | Development host: Supabase. Production host: Neon, see [DECISIONS.md](DECISIONS.md). |
| Auth | OAuth2 + JWT | Refresh tokens, owned by the core service. |
| Realtime | Spring STOMP/WebSocket | Game session sync, voice signaling, and text chat, core service. |
| AI/LLM | DeepInfra and OpenAI APIs | DeepInfra handles precheck/extraction; OpenAI handles reconciliation and embeddings. LLM output uses Pydantic schemas. |
| Embeddings | text-embedding-3-small | Deduplication and RAG, generated in the AI microservice. |
| Hosting, backend | Azure Container Apps | Core and AI production apps are provisioned. Remaining cost, capacity, media, and deployment checks are in [TASKS.md](TASKS.md). |
| Hosting, frontend | Vercel | Production web host. |
| Voice | WebRTC, mesh topology | Cloudflare TURN as fallback. See Voice and text chat below. |

## Two-service architecture

### Core service (Spring Boot)

The core service handles authentication, playlist and song CRUD, game sessions, round logic, WebSocket/STOMP real-time sync, voice signaling, and text chat. It owns the `Song` table and all database migrations. It calls the AI microservice internally when a song needs metadata processing. The shared AI client (`aiServiceRestClient`) has a 5-second connect timeout and a 120-second read timeout (`ai.service.connect-timeout`, `ai.service.read-timeout`), so a hung AI service ends the call with a handled error instead of holding a request, import, or timer thread.

### AI microservice (FastAPI)

The AI microservice fetches metadata from YouTube, MusicBrainz, Discogs, Wikidata, and Wikipedia. It runs LLM synthesis with structured output, generates embeddings, and runs pgvector similarity searches. It exposes an internal API (for example `POST /metadata/resolve`) that only the core service calls.

Both services run in the same hosting environment and communicate over internal networking. See the Deployment section for hosting details. The AI microservice reads and writes rows, but it never alters the database schema.

## System components

### Database domain boundary

The core Postgres+pgvector database stores product data: accounts, groups, temporary gameplay, playlists, songs, embeddings, participant history, and prepared difficulty. A separate analytics database stores internal usage events, research observations, and anonymous song aggregates. Core owns both migration histories. A durable core queue delivers research observations to analytics, so gameplay does not depend on analytics availability. Core also starts while the analytics database is down, and migrates its schema when the database returns.

### Song and playlist database

Songs store a primary `youtubeId`, title, release year, verification status, confidence, color, nullable Wikidata sitelink count, and official upload duration and fetch timestamp. Artists are ordered `SongArtist` rows with `MAIN` or `FEATURED` roles. The pipeline extracts both lists and stores main artists before featured artists. Naming any credited artist satisfies the artist guess. Manual text entry maps its artist field to one `MAIN` row. Ordinary user edits cannot change a verified year. Song reports and admin tools handle corrections through separate paths.

Every new `VERIFIED` pipeline result enters the shared catalog immediately, including a single-song preview abandoned before adding to a playlist. Previews never create playlist membership. Unverified preview results wait for explicit submission; imports and admin runs follow their normal persistence rules. A duplicate match returns the existing song ID and links the submitted upload as an alternate YouTube ID, keeping the existing song's primary upload, duration, and metadata.

The nullable `genre` and `metadataRaw` columns remain in the schema for compatibility, and the pipeline leaves them empty. Genre enrichment and genre game modes are not implemented. Any future field storing external API output must retain only curated, used evidence instead of full source payloads.

### Metadata pipeline (AI microservice)

```
YouTube URL
    ↓
YouTube Data API, title, channel, description, category, duration
    ↓
Deterministic category/duration filter
    ↓ obvious non-music: REJECTED, stop
    ↓
pgvector similarity check against existing verified songs
    ↓ high-confidence match: return verified metadata and canonical song ID,
      link alternate upload in core, skip everything below
Combined structured LLM precheck: title, MAIN/FEATURED artists, color,
    injection flag, song/compilation classification
    ↓ safety evaluation rejects flagged submissions before source gathering
Query MusicBrainz, Discogs, and Wikidata
    ↓
All three agree exactly?
    yes → lock the year, skip Wikipedia and reconciliation, VERIFIED
    no  → fetch and extract Wikipedia; the earliest year two sources report locks VERIFIED
          otherwise reconcile available evidence, verificationStatus NEEDS_REVIEW
    none of the four has any data at all → the original year stated in the video's
          description, or else the upload year, as a low-confidence NEEDS_REVIEW proposal that
          never replaces a stored year; MANUAL_ENTRY only when there is neither
    ↓
Confidence and status surfaced in the UI
    ↓
Core immediately saves new VERIFIED results without playlist membership
Other previews wait for explicit submission; imports persist their outcomes
```

Quota note: YouTube `search.list` costs 100 units per call against a 100-call default daily budget. `videos.list` costs 1 unit and batches up to 50 IDs per call. Resolving `(artist, title) → youtubeId` from a known ID avoids `search.list` completely.

The combined precheck runs before source agreement checks. Exact source agreement skips year reconciliation, while the precheck LLM call still runs unless a verified duplicate matches first. No separate injection detector runs before each LLM call.

Internal `/stages` endpoints expose the same identification, source lookup, and reconciliation functions as `/metadata/resolve`. Stage calls return provider failures for core to classify and retry. `/metadata/resolve` keeps its best-effort source and LLM fallbacks. Core workers call `/stages` for queued metadata work. YouTube identification can finish with a rejection or verified duplicate before any source jobs are created.

Core owns the `stage_pace` table, which AI processes share for source slot reservations and cooldowns. An atomic update reserves each slot, and the caller sleeps outside the database. A stage call returns 429 with `retryAfterSeconds` when a pace wait exceeds 30 seconds without reserving a slot; `/metadata/resolve` waits without that cap. Database failures log a warning and fall back to in-memory pacing. Response-time averages update in the background, and usage recording stays at existing provider call sites.

The AI service reaches the database through one client, `CoreDbClient` (`ai/app/dedup/database.py`). Duplicate search, embedding indexing, usage recording, and source pacing share its pool. The pool lends at most 5 connections at a time. It pings an idle connection before reuse, and it replaces a connection that does not answer or was idle for 3 minutes. An error while a connection is in use closes that connection. A failed connection attempt makes every caller skip the database for 30 seconds. Pacing statements use a 2 second socket timeout, and other statements use 30 seconds.

Source requests without a bot login share one `httpx` client that keeps no cookies. `wikidata.py` and `wikipedia.py` each hold one `MediaWikiClient`, with its own bot login and pace. Source candidates are Pydantic models (`ai/app/metadata/candidates.py`), and their field names are the wire format that core stores.

Metadata stages run bounded bursts on a shared executor, with cross-process concurrency enforced through the stage control row. The stage worker, HTTP client, completion service, and scheduler are always active. Default concurrency is 4 YouTube identification jobs, 3 reconciliation jobs, and 2 jobs for each other source. Stage completion signals the next stage after commit, and retries schedule wake-ups. One combined due-work poll runs every 5 seconds while active and at the next shared idle boundary while idle, plus an immediate poll on startup. Work missed by an in-process signal, including work from another core process, waits up to one idle interval. The idle-aware jobs, the pipeline dispatcher, and the readiness check share one wake-up boundary (see Idle-aware jobs). A burst processes at most 20 jobs before releasing its slot. The executor has one thread per metadata slot plus 2 spare threads, and a separate 2-thread scheduler handles only polling and wake-up timers. The AI service runs one Uvicorn process with an AnyIO limit of 100 worker threads so paced stage calls can overlap without blocking imports or health checks. Source pacing locks protect slot reservations, not upstream calls or sleeps. The synchronous user fast tier handles immediate imports, and its patient rechecks enter the user lane with their provisional year. A user recheck promotes an existing active backfill run instead of creating a duplicate.

Azure Container Apps scales core by incoming requests only, so `PipelineKeepAwake` requests core's own public liveness address every 60 seconds while this process has started or finished a pipeline job in the last 35 minutes. The address comes from the `CONTAINER_APP_NAME` and `CONTAINER_APP_ENV_DNS_SUFFIX` variables that Azure sets, and nothing is sent elsewhere. The check reads memory only. Jobs held by the YouTube reserve or the LLM cost ceiling are not worked, so core scales down and resumes them after the next start.

Admin enqueue creates a batch and one backfill run per new video ID, with no daily song cap. Backfill YouTube jobs wait when remaining daily quota drops below `pipeline.youtube.reserve-units` (default 1,500); user jobs ignore that reserve. Pace deferrals reschedule without counting an attempt. Ready-run persistence, the patient year on the run (`pipeline_runs.patient_year`), and run completion run in one transaction, so a save failure rolls back stage completion and retries it. A recheck writes only the pipeline run. Runs finish when the song saves; the `song_embedding_queue` trigger queue handles embeddings asynchronously. Catalog status, pipeline fields, and dashboard counts read run data and include embedding queue depth. `PIPELINE_STAGES_ENABLED` is ignored, while historical `pending_imports` rows and patient years remain readable. When a rerun on an existing verified song resolves a different year, core saves it as a proposal (`proposed_release_year` and `proposed_at`) without changing the stored year or verification status. When the rerun resolves the same year, core clears any active proposal. Non-verified songs overwrite on completion. Admin recheck queues low-priority backfill runs for selected songs or the full catalog, skipping songs used by active games. Admins review proposals in the catalog drawer to accept or dismiss them, or bulk accept or dismiss selected rows (`POST /api/admin/songs/proposals/accept` and `/dismiss`), which skips songs without a proposal and, for accept, songs in an active game.

A 10-minute in-memory cache stores successful single-song previews per authenticated user and YouTube ID. Confirmation reuses that result when title, main artists, and year still match. Expired or missing previews trigger a new lookup. This cache does not delay verified catalog insertion and does not share results across users.

### Data retention and background sweepers

Spring `@Scheduled` sweepers enforce retention:

- `AccountRetentionSweeper`: runs daily and deletes unverified accounts (`email_verified = false`) older than `retention.unverified-accounts-days` (default 7 days, minimum 1; smaller values fail startup). Cascades remove verification, password-reset, and refresh tokens.
- `TokenRetentionSweeper`: runs hourly and purges expired refresh tokens (`expires_at < now()`), expired or used password-reset tokens (`expires_at < now() OR used = true`), and expired email verification tokens (`expires_at < now()`).
- `PipelineRetentionSweeper`: runs daily and purges done, failed, or cancelled pipeline runs older than `retention.pipeline-jobs-days` (default 30 days) with cascading stage jobs, finished stage jobs of terminal runs, and done or failed playlist import jobs with their items. In the same transaction it first copies the recheck runs it is about to delete into `pending_imports`, which keeps their provisional and patient years. The unverified-account and pipeline retention settings must be at least 1 day, or startup fails.
- `ContentReportRetentionSweeper`: runs daily and purges upheld and dismissed content reports closed more than `retention.content-reports-days` (default 90 days) ago. Open reports stay. A value below the 7 day re-report cooldown fails startup.
- `SongReportRetentionSweeper`: runs daily and deletes song reports created more than 2 years ago, whatever their status. Song confirmations have no foreign key to reports and stay until their account is deleted.
- `AdminAuditRetentionSweeper`: runs daily and deletes `admin_audit_log` rows created more than 2 years ago. Takedowns stay enforced through `blocked_videos` and the flags on the account.
- `AnalyticsRetentionSweeper`: runs daily and purges analytics events and song play observations older than `analytics.retention.days` (default 365 days).
- `GroupExpirySweeper`: purges groups past their `expires_at` deadline, cascading to chat messages and memberships. `VoicePresenceSweeper` drops voice presence of members who stayed disconnected for more than 2 minutes. Both extend `IdleAwareJob` (see below). While a group exists, the expiry sweep runs every 60 seconds and the voice sweep every 20 seconds. When no group exists, or no disconnected member is still marked in voice, each job stops querying the database.

### Idle-aware jobs

`IdleAwareJob` is the shared base of the jobs that query the database on a timer: `SongEmbeddingScheduler`, `ResearchProcessingScheduler` (research delivery), `GroupExpirySweeper`, and `VoicePresenceSweeper`. A job runs one pass, then waits. A pass that reports remaining work repeats after the active interval. A pass that finds nothing sleeps until the next signal or the next idle boundary. The idle boundary is a multiple of `scheduling.idle-interval-seconds` (default 1800, 30 minutes) on the clock, so every idle job, the pipeline stage dispatcher, and the readiness check wake a suspended database in the same moment. Each job runs one pass on startup. Hikari keeps `max-lifetime` at 0 and `minimum-idle` at 0, so pool maintenance does not replace idle connections between boundaries.

`DeadlineDispatcher` (see Game deadlines) extends the same base but starts after startup recovery, and its retry interval is the active interval. Signals fire in process after the transaction commits:

- Core sets `hibernate.default_batch_fetch_size=100`, so session snapshots and playlist reads load songs and artists in batches instead of one statement per song. Indexes on `song_artists(song_id)` and `song_playlists(playlist_id)` serve those batch loads. Indexes on `players(session_id)`, `player_cards(player_id)`, and `rounds(session_id)` (`V65`) serve session reads. JDBC statement batching is on. Playlist lists take song counts and cover previews from two queries, and the public playlist list is paged.
- The session song queue is written once at game start. Each turn reads one row and advances `next_queue_position`. A release without that column consumes the queue from the front, so a game started by one release must not be played by the other. The drain switch covers this during a deploy.
- Song and song artist writes through JPA wake the embedding job, because database triggers queue the embedding work. Admin song edits and the embedding stage resume also wake it, through `StageWakeUps`. After an empty pass the job also plans a wake at the earliest retry time of a queued row.
- Queueing a research event wakes the delivery within its active interval.
- Group and member writes wake both group sweeps within their active intervals.
- Round, player, and session writes wake the deadline dispatcher at once (`GameActivityWakeListener`).

Writes from another process, such as a second core instance, wait for the next idle boundary. Active intervals: `catalog.embedding.interval-seconds` (10), `research.delivery.interval-seconds` (30), `group.expiry.sweep-interval-seconds` (60), `group.voice.sweep-interval-seconds` (20), `game.deadlines.retry-interval-millis` (2000). The difficulty refresh (every 6 hours), the song duration refresh (every 6 hours), the free tier usage check, and the daily retention sweepers keep their own long timers.

### Song import intake

`SongImportIntake` is the one entry for submitted YouTube IDs and playlist links, both for `POST /api/bulk-import` and for background playlist import jobs. It expands the link, checks the size limit, splits known from new songs, reserves the daily lookup quota, and runs new songs through `FastTierImportRunner`. `PlaylistImportService` links songs into playlists with `INSERT ... ON CONFLICT DO NOTHING` in song ID order, so concurrent imports into one playlist need no lock.

### Game deadlines

`DeadlineDispatcher` runs every timed game transition: placement timeout, turn timeout, countdown end, betting window end, reveal, reveal hold end, DJ disconnect grace, and auto-abandon. The database holds every deadline, so the dispatcher keeps no timer state of its own. `GameDeadlineReader` derives the pending transitions from the stored fields: `placement_ends_at`, `locked_in_at`, `betting_window_ends_at`, and `scored_at` with the status of each running session's current round, `players.disconnected_at`, and `game_sessions.zero_connected_since`. Paused sessions have no round transitions. Each phase length lives in `RoundTiming`.

A pass runs every transition whose deadline has passed through the `GameSessionService` effect methods, one transaction each, and plans the next pass at the earliest deadline still ahead. A transition that throws stays due in the database, so the dispatcher runs it again after `game.deadlines.retry-interval-millis` (default 2000) until it commits. Each effect locks the session row and compares the stored stamp it was read with, so a transition that finds changed state does nothing and is not retried. A disconnected active player's turn times out 90 seconds after the disconnect, or 90 seconds after turn start when already disconnected. The skipped turn discards the placement and leaves the player's status unchanged. The auto-abandon effect compares `zero_connected_since`, so a drop that was followed by a reconnect cannot end the game.

Resume and startup recovery write fresh deadlines instead of scheduling timers. A resume gives the active phase a full deadline from the resume time, including the disconnect mark of a disconnected active player. Recovery marks every player who has not left as disconnected at the recovery time and starts the zero-connected clock. The dispatcher starts only after recovery ends, so its first pass reads recovered state. With no running game, a pass finds nothing and the dispatcher sleeps until the next idle boundary.

The dispatcher plans its passes on its own single-thread scheduler (`gameDeadlineTaskScheduler`). The sweepers and `@Scheduled` jobs run on a separate pool (`taskScheduler`), so a blocked sweep never delays a transition.

### Account deletion and personal data export

Account deletion (`DELETE /api/users/me`) removes personal data across core and history databases. Foreign key cascades remove two-factor backup codes, sent chat messages, saved playlist bookmarks, playlist bans, group memberships, and game player links, and set `added_by` on submitted songs and on playlist songs, `reporter_id` on song reports and content reports, and `target_user_id` on content reports to null. A content report about a deleted account or its chat messages stays reviewable with its copy of the reported text. `UserService` owns only the account. `PlaylistService.departFromAllPlaylists` removes the playlist memberships, and `GroupService.removeMembershipOfDeletedUser` removes the group membership under the group row lock: an admin passes the group to the earliest joined member, and a sole member takes the group with them. When the last member of a playlist leaves or deletes their account, `PlaylistRemovalService` cleans up group links, saved bookmarks, and bans just as when an owner deletes it. Deletion returns a conflict while the user is a player in an active game session, because rounds, bets, and guesses reference the player row until the session ends. The service publishes `AccountHistoryDeleted` to remove participant history rows in the history database and every analytics event naming the account.

Personal data export (`GET /api/users/me/export`) compiles every category listed in the privacy policy: account fields, creation timestamp, custom avatar image bytes, two-factor status, owned and joined playlists with member permissions, songs the account brought into the catalog or added to a playlist, active group membership, sent chat messages, own song reports and confirmations, own content reports, saved playlists, daily import quota usage, started playlist import jobs, completed game history summaries, and song research observations.

### YouTube API Services compliance checklist

hittiguess integrates with YouTube API Services under Google Developer Policies and YouTube Terms of Service:

1. **Privacy Policy notification**: The privacy policy states that hittiguess uses YouTube API Services and links to the Google Privacy Policy (https://www.google.com/policies/privacy). Implemented in `docs/legal/privacy-policy.md`.
2. **Terms of Service binding**: The terms of service state that users agree to be bound by the YouTube Terms of Service (https://www.youtube.com/t/terms). Implemented in `docs/legal/terms-of-service.md`.
3. **Player and playback rules**: No embedded or hidden iframe player is used. Playback happens on the official YouTube site or official YouTube mobile app via direct link-out. Implemented in `frontend/lib/youtube-link-out.ts`, `frontend/app/(app)/sessions/[sessionId]/page.tsx`, and `backend/src/main/java/org/dariusturcu/backend/controller/GameSessionController.java`. The room TV is a display-only route at `frontend/app/(app)/sessions/[sessionId]/tv/page.tsx`, with its screens in `frontend/components/tv`. The group stores the chosen member in `tv_member_id`. That member has no `Player` row, so no turn, DJ, bet or result rule needs a TV exception. The server lets it read the session, the results and the session topics, which leave out the hidden song.
4. **Data storage and refresh limits**:
   - **Song durations**: Stored durations follow a 29-day refresh cycle and clear if not refreshed within 29 days. Implemented in `backend/src/main/java/org/dariusturcu/backend/service/SongDurationRefreshService.java` (`RETENTION = Duration.ofDays(29)`) and `backend/src/main/java/org/dariusturcu/backend/repository/SongRepository.java`.
   - **Video thumbnails**: Thumbnails are never stored or cached in the database. Clients build URLs against YouTube's public image CDN (`https://i.ytimg.com/vi/{id}/hqdefault.jpg`). Implemented in `frontend/components/playlist-cover-mosaic.tsx`.
   - **Video titles and channel names**: Raw video titles and channel names from playlist imports sit temporarily in `playlist_import_job_items` and are purged after 30 days. Catalog songs store clean metadata synthesized from music sources instead of raw YouTube snippets. Implemented in `backend/src/main/java/org/dariusturcu/backend/pipeline/PipelineRetentionService.java` and `backend/src/main/java/org/dariusturcu/backend/pipeline/PipelineJobRepository.java`.
5. **Branding and attribution**: Displays of YouTube content provide direct link-outs with clear attribution ("Open on YouTube to play", "Open YouTube"). Implemented in `frontend/app/(app)/sessions/[sessionId]/page.tsx` and `frontend/components/audio-check/audio-check-parts.tsx`.
6. **Quota headroom and daily monitoring**: The app calls only single-unit endpoints (`videos.list` for metadata and durations, `playlistItems.list` for playlist expansion) and never uses high-cost search endpoints. The standard 10,000-unit daily quota covers 10,000 video imports or up to 500,000 batched duration checks per day. Quota usage is tracked in Pacific time in `api_usage_daily`. Implemented in `ai/app/usage/recorder.py`, `ai/app/metadata/sources/youtube.py`, and `backend/src/main/java/org/dariusturcu/backend/controller/AdminUsageController.java`.

### Group (core service)

A group is the persistent wrapper around game sessions. Any user can create a group and become its admin. Membership uses invite links or join codes, caps at 16 members in room mode and 8 in remote mode, and allows at most one active group per user.

The admin sets game options (play mode, playlists, DJ mode, win-condition card count), which update live as read-only for other members. Chat and voice work as soon as the group exists. Only the admin can start a game session. In remote mode, starting opens an audio check first, where members can still join and required DJs share and test their audio. In room mode, starting locks the group and creates the session directly with no audio check. Once the session starts, the group locks to new members.

Group lifecycle uses fixed timers rather than activity tracking:

- 30 minutes from group creation to starting a game session, or the group is deleted.
- 30 minutes from a game session ending to starting another, or the group is deleted and all members removed.
- A group can run any number of game sessions during its lifetime.

Disconnects, closed tabs, and network drops never end membership; only an explicit leave does. When the admin leaves explicitly, the earliest-joined remaining member becomes admin; if no members remain, the group is deleted. Reconnecting uses the user's account, not the invite link. On app load, any logged-in member of an active group gets prompted to return to it or leave it.

```
Group
  ├── id, adminUserId, inviteLink, status, settings (playlist(s), playMode, djMode, winConditionCards)
  ├── members[] → Member (userId, isConnected)
  └── gameSessions[] → GameSession (see below)
```

### Game session (core service)

A game session holds round-by-round gameplay, started by the group admin. Temporary gameplay rows are purged when the session ends. Compact participant-only history saves first, and the latest normal result per group stays available for export. `game.session.max-active-games` (default 50) limits concurrent sessions in the single-replica container; starting above that limit returns HTTP 503 Service Unavailable.

`GameSessionService` is the session facade for controllers and the deadline dispatcher. It delegates to focused services: `SessionStartService` for audio check, pool selection, and round one; `GameSessionRoundEngine` for round creation, placement, betting, reveal, scoring, and rotation; `SessionLifecycleService` for completion, abandonment, and recovery; `SessionPresenceService` for socket presence and leave; `SessionAudioPauseService` for audio shares and pause state; `SessionGuessService` for title and artist guesses; `GameSessionQueryService` for reads and link-out; and `PlacementPreviewService` for live drag previews. `GameSessionStore` owns shared session row locking, lookups, and broadcast publication. `PlayModePolicy`, implemented by `RemotePlayModePolicy`, decides which audio shares matter and when audio state pauses play. `SessionAudioRules` returns no required or blocking sharers for room sessions, so room mode never requires a share or pauses. `GroupService` calls `SessionStartService` to start the session and delegates group audio-check state changes to `GroupSessionStateService`, which removes the listener cycle.

```
GameSession
  ├── id, groupId, status, playMode, difficultyTier, currentRoundNumber, currentGameRoundNumber
  ├── players[] → Player (userId, timeline[], tokenCount, isConnected)
  ├── currentRound → Round
  │     ├── activePlayerId (rotates each turn)
  │     ├── djPlayerId (fixed or rotating, per group setting)
  │     ├── currentSong
  │     ├── status
  │     ├── placedPosition, placementCorrect (reveal only), timelineCardCount, validInsertionSlotCount
  │     ├── phase deadlines, guesses[], bets[], betting skip voters
  │     └── guesses[] → Guess (playerId, guessedTitle, guessedArtist, titleCorrect, artistCorrect)
  └── songQueue[] (fixed rows, read at nextQueuePosition)
```

If all players disconnect and none reconnect within 10 minutes of the last drop, the session ends as abandoned with no results export. A single player's disconnect never ends the session while others remain connected.

Group and game session state sync over WebSocket/STOMP. Group and session creation and joining use REST; real-time state updates use WebSocket.

The STOMP inbound channel (`clientInboundChannel`) runs on an explicit executor: a fixed pool of `websocket.inbound.pool-size` threads (default 16) and a bounded queue of `websocket.inbound.queue-capacity` messages (default 500). Game actions wait on the database, so the pool is larger than the CPU count of the 1 vCPU core container. When the pool and the queue are full, the rejection policy is `CallerRunsPolicy`: the thread that received the frame runs the action itself. That slows only the sending socket, never drops an action, and keeps the memory use of waiting messages bounded. The outbound channel keeps the Spring default executor.

The STOMP transport has explicit limits. One inbound message holds at most 16 KiB (`websocket.transport.message-size-limit-bytes`), and a larger message closes the socket. The largest real inbound message is a WebRTC offer of about 1.5 KiB. A socket buffers at most 2 MiB of outbound data (`websocket.transport.send-buffer-size-limit-bytes`) and one send takes at most 15 seconds (`websocket.transport.send-time-limit`). A session snapshot with 16 players, 15 cards each and 255 three-byte characters in every text field is about 416 KiB. A test sends that snapshot and fails when the send buffer holds less than three of them.

Events carry full snapshots: group events carry the whole `GroupDetailDTO`, and session events carry the whole `GameSessionDTO` next to the changed `RoundDTO`. The frontend writes each snapshot into its query cache and sends no request per event. REST serves the first load and the refetch after a socket connects or reconnects. The frontend keeps one shared group socket per group. This keeps a game start with many players below the general limit of 60 requests a minute for each user, because the request count for each player no longer grows with the number of players.

Every frontend socket comes from one `RealtimeTransport` module (`frontend/lib/realtime-transport.ts`). It owns the WebSocket URL, the STOMP client, and the reconnect rules. The handshake reads the 15-minute access token cookie, and an expired token would fail every retry. So a reconnect refreshes the login through one shared request (`refreshLoginOnce`), unless the login was renewed in the last 10 minutes and the attempt before did not fail. The first retry waits 300 to 500 ms, and later delays grow to at most 30 seconds. When the player returns to the page or the network comes back, a dropped socket connects at once. A socket that still looks open is checked with one message and replaced when no answer comes within 2 seconds.

The transport restores its subscriptions on every connect. Every message is checked against a schema in `frontend/lib/realtime-payloads.ts` before the app uses it. Hooks refetch server state on every connect, when the page becomes visible again, and when a round deadline passes with no event (`watchRoundDeadline`). A reconnect banner shows while any socket stays down. The group, session, bulk import, voice, and song hooks each open their own transport, because group presence counts the sockets that subscribe to the membership topic. Voice and song audio share one `PeerAudioMesh` module (`frontend/lib/peer-audio-mesh.ts`) that closes every peer and its socket on cleanup and sends no offer or answer until the relay credentials have loaded.

### DJ playback

The DJ never sees an embedded YouTube player.

- Remote sessions: Each DJ shares their entire screen with system audio once during the pre-game audio check, where an analyser confirms the track carries sound. On their turn, the DJ opens the real YouTube page in a new browser tab. Captured audio travels on dedicated session-scoped peer connections, one per listener, separate from the voice mesh so players hear songs without joining voice. The capture module persists across the match and swaps its track into song senders with `replaceTrack` only from a DJ's turn start until reveal, keeping peer connections open across DJ changes without renegotiation. If a share stops, the client notifies the server, which pauses the session until a new share passes the check. Capture requests `restrictOwnAudio` so other players' voices from the game tab stay out of the song stream. Player card bars animate from a song-stream analyser that never reads the microphone. Only Chromium browsers on Windows, ChromeOS, and macOS from Chrome 141 offer audio sharing (`canShareSongAudio` in `frontend/lib/youtube-link-out.ts`; support matrix in [GAME_DESIGN.md](GAME_DESIGN.md)). Browsers report this capability on group join (`POST /api/groups/{groupId}/audio-capability`), and DJ rotation skips players who cannot share whenever another player can. A dismissible `AudioShareWarning` banner notifies unsupported browsers and notifies listeners when the active DJ cannot share.
- Room sessions: No player shares audio through the app and the session never pauses for audio. The lobby and session page hide audio capture and share warnings. Each round still has a rotating DJ player who opens the song on YouTube and plays it out loud for the room. The DJ phone shows the link-out and no place, guess, bet, or Lock in controls, and the DJ never bets.
- In-person sessions: The DJ opens the real YouTube app via deep link (Android intent, iOS universal link, or plain browser fallback) and plays audio through the device speaker.
- Physical cards: Each QR code encodes a YouTube video ID directly. Scanning opens the real YouTube app or site.
- Manual control: Playback stays manual on the DJ's device, with no remote play or pause. "Open YouTube Link" is the DJ's only in-app playback action.
- Cutoff on lock: The active player's audio stream cuts off as soon as they lock in their guess, regardless of YouTube playback on the DJ's device.
- Automatic reveal: Round reveal fires automatically when the betting window closes, broadcasting artist, title, and year with no DJ or player action. The active player advances automatically once scoring finishes.
- Ads: Ads play unmodified in every mode.

### Voice and text chat

Voice and text chat belong to the group's lifetime, from group creation until deletion, across any number of game sessions.

Voice uses a peer-to-peer mesh with no media server, acting as a standing room members can join or leave anytime. Signaling runs over the existing WebSocket connection. Remote groups cap at 8 participants. Cloudflare TURN (pay-as-you-go) acts as fallback only when direct peer connections fail. Video is out of scope because mesh video bandwidth and CPU do not scale and a media server adds operational cost.

Text chat sends plain messages over the same WebSocket connection. Messages stay stored for the group's lifetime and are deleted with the group.

### Audio quality

Song audio uses dedicated WebRTC connections separate from voice so voice compression does not degrade music and players outside the voice call still hear songs. Because each listener uses a separate connection from the DJ, song bitrate multiplies by listener count. A single named constant caps song audio at 128 kbps stereo Opus with in-band FEC, marked as music, with echo cancellation, noise suppression, and auto gain turned off. Raising the cap to 192 kbps adds 64 kbps per listener per direction.

Voice uses the group mesh with echo cancellation, noise suppression, and auto gain turned on, marked as speech, and capped at 40 kbps. Voice runs through an adjustable noise gate and an optional RNNoise filter in AudioWorklets, falling back to the raw microphone path if a worklet or WebAssembly fails to load.

### Verification

Players can report a wrong song year with a message, a suggested year, and one or more sources. Automatic lock votes come from MusicBrainz, Discogs, Wikidata track date, Wikidata album date (only when it matches MusicBrainz's year), and Wikipedia extraction. A later year never outvotes an earlier release, and a single source reporting an earlier year does not count. Promo and regional pre-releases do not count as the release year. High LLM confidence alone never sets `VERIFIED`. Admin imports follow the same pipeline as user submissions.

### RAG and deduplication (AI microservice)

Before running the precheck for a new submission, the AI service normalizes cleaned artist and title strings, generates a `text-embedding-3-small` embedding, and queries verified songs by pgvector cosine distance. A high-confidence match returns `canonical_song_id` with the reused metadata. Core links the submitted upload in `AlternateYoutubeId` and returns the existing song. Known primary or alternate IDs resolve to the existing song without creating a row. Transaction locks serialize inserts, links, and playlist confirmations for the same submitted ID. Duplicate reuse never overwrites the existing song's metadata or duration. The similarity query excludes the song that already owns the submitted video as a primary or alternate ID, so rerunning a catalog song never matches itself. The query picks the nearest song first, ordered by the cosine distance operator, and then reads the artists of that song only. The HNSW index `songs_embedding_hnsw_idx` serves the query when the catalog is large enough for the planner to prefer it. The query turns on the HNSW iterative scan, so rows that fail the filters do not end the search early. An index search is approximate, so a row beyond the match threshold can differ from the result of an exact search.

Database triggers queue verified inserts, status upgrades, and artist/title edits in `song_embedding_queue` and backfill verified songs without embeddings. A core scheduler (`SongEmbeddingScheduler`, an idle-aware job) wakes when songs change in core and checks the queue at most once per idle interval otherwise. It calls the authenticated AI indexing endpoint only when work is due, running up to 20 successful calls per burst and repeating every 10 seconds while work remains. The AI service leases one job, embeds the normalized main artists and title, and writes the vector only if the metadata generation and lease attempt still match. Failures retry with capped exponential backoff, and expired leases recover stalled jobs. Metadata changes invalidate old embeddings, and indexing never alters playlist membership or song metadata. Similarity matching becomes active once indexing finishes.

### Frontend API client and CSRF

The frontend's shared axios instance copies the `XSRF-TOKEN` cookie into the `X-XSRF-TOKEN` header on every request. When parallel initial requests receive different tokens, a mutation can fail with 403. The response interceptor retries a failed request once if the 403 message names the CSRF token, reading the latest cookie on retry. Other 403 responses do not retry. A 401 response triggers one `/auth/refresh` call and retries the original request.

### Admin tools

Admin backfill runs through persisted stage queues, with a run-now action to prioritize one video over other backfill work. Admin imports receive no special verification status. User imports identify videos concurrently and resolve provisional years through the fast tier; settled songs appear immediately and enter the user lane for patient rechecks. Verified duplicates reuse existing songs without new year lookups. Stage leases prioritize user work over backfill. The report review queue ranks items in a five-tier priority order: converging reports, non-converging reports, confirmed-but-unreported cards, unconfirmed cards, and never `VERIFIED` cards without a report.

Core runs the stage pipeline on a persisted job engine (`import_batches`, `pipeline_runs`, `pipeline_jobs`, `stage_controls`). It supports one run per YouTube ID, one job per stage, leasing with `FOR UPDATE SKIP LOCKED`, lazy lease reclaim, retry backoff, failure classification, per-stage pause, and stage dependencies for admin backfill and patient rechecks. Core also records embedding claim and storage timestamps for queue counts, duration averages, and throughput while running embeddings through the `song_embedding_queue` executor.

### Security and limits

- Rate limiting (`RateLimitingFilter`, Bucket4j, 1-minute windows, keyed by authenticated user or client address, using the `/64` prefix for IPv6, with idle bucket cleanup): login 10, registration 5, resend-verification 3, password-reset request 3, password-reset confirm 10, verify-email 10, 2FA verify 10, suspended-account sign-in 10, suspended-account 2FA, export and deletion 10 each, 2FA confirm and disable 5 in one shared bucket per user, song additions, imports, and single-song metadata lookups 10, song reports, song confirmations and content reports 5, password checks on an account update 5 per 15 minutes, avatar upload 5, playlist PDF export 10 in one shared bucket per user, guest code check, join and restore 160 in one shared bucket per address (10 for each of 16 room members), and all other endpoints 60. STOMP limits per user: chat 5 messages per 10 seconds, placement previews 30 per second, WebRTC signaling 30 per 10 seconds, game actions (place, guess, bet, and skip together) 20 per 10 seconds, and topic subscriptions 60 per 10 seconds. A refused game action reaches the player on the action error queue. Exceeding a limit returns 429 or throws `RateLimitExceededException`. `RateLimitingFilter` and `JwtAuthenticationFilter` match decoded, normalized paths.
- Join code guesses: account joins and guest joins share one limit (`JoinCodeGuard`). One address may miss 10 codes in 10 minutes, and all addresses together 300. A correct code costs nothing. The overall limit caps how fast a 4-letter code can be searched from many addresses. While it is used up, code joins pause and invite links still work.
- Refresh origin: `POST /auth/refresh` answers 403 when the request carries an `Origin` outside the configured frontend origins (`AllowedOriginPolicy`). A request without the header is accepted.
- Taken-down videos: a song takedown stores the video ids of the song in `blocked_videos`, and adding or importing one of them answers 409. Another upload of the same recording has another id and is not blocked. Removing a block needs a manual row delete.
- Two-factor on every sign-in method: a Google sign-in for an account with two-factor on issues no session. The handler redirects to the login page with a short-lived pending token in the URL fragment, and the code step completes the sign-in through `/auth/2fa/verify`.
- Sessions: each device or browser keeps its own refresh tokens under one `device_id`, so a new login leaves the other sessions signed in. A refresh adds a row for the same device. The older rows of the device end only after the browser uses a newer one, so a lost answer never ends a session. Logout deletes every row of the device and leaves other devices signed in. The refresh cookie has the path `/auth`, so refresh and logout both receive it, and the core service deletes the earlier `/auth/refresh` cookie. A replaced token stays valid for `jwt.refresh-reuse-grace-seconds` (default 10) so concurrent refreshes from one device succeed, and is refused after that. A user keeps at most `jwt.max-refresh-tokens-per-user` devices (default 10), and the oldest goes first. A device keeps at most 5 unused renewals, and expired rows are removed on the next token issue. A password reset, a confirmed email change, and account deletion end every session of the user.
- Access tokens: the subject is the user id, and the token carries `users.token_version`. Logout, a password reset, and a confirmed email change raise the version, so every earlier access token and pending two-factor token stops working. Other devices then renew with their refresh token. After the change commits, `UserSocketCloser` closes the user's open sockets, also after account deletion.
- Cookies: production auth and CSRF cookies are `Secure` and `SameSite=Lax`. The site and the API are same-site.
- Email link tokens: verification and password reset links carry the token in the URL fragment. The page reads it and removes it from the address bar, and browser error reports redact token values.
- Two-factor secrets: `users.totp_secret` is encrypted with AES-256-GCM (`TotpSecretCipher`). The key comes from `TOTP_ENCRYPTION_KEY`, or from `jwt.secret` when that is unset. A startup task encrypts rows that are not yet under the current key.
- Failed-attempt lockout: `LoginAttemptService` counts wrong passwords per account and client address, in memory. After 5 failures that pair locks for 15 minutes. Wrong sign-in codes and wrong codes or passwords on 2FA confirm and disable count per account and lock the account for 15 minutes after 5 failures. A locked account returns 429 on confirm and disable.
- PDF export bound: `ExportService` allows `export.max-concurrent-renders` (default 2) renders at once, because each page is a full-size bitmap in memory. A request over the limit returns 429 without waiting. Songs load only after a permit is held, and no database transaction stays open during rendering.
- Request size and input: `RequestBodySizeLimitFilter` rejects bodies over 1 MB with 413, multipart uploads cap at 1 MB per request, constrained request records use validation, catalog search escapes LIKE wildcards and caps at 50 songs, and YouTube link parsing accepts only YouTube hosts over `http` or `https`. See [SYSTEM_REFERENCE.md](SYSTEM_REFERENCE.md) for field limits.
- Client address: `server.forward-headers-strategy=native` makes Tomcat read `X-Forwarded-For` only from trusted proxies. `server.tomcat.remoteip.internal-proxies` lists them and takes the `TRUSTED_PROXY_RANGES` environment variable (comma-separated CIDR ranges, default the private and loopback ranges). In production, `ClientAddressDiagnostics` logs one warning when a forwarded request still resolves to an internal address, which means the ingress range is missing from the list. See [DEV_SETUP.md](DEV_SETUP.md) for the check after a deploy.
- Paid lookup quota: `ImportQuotaService` keeps one per-user count per UTC day. Imports draw from 500 new songs a day. A single-song metadata lookup and the paid recheck queued by a manual song add each draw one, up to `import-quota.daily-song-lookup-limit` (default 100). A manual add past the limit still adds the song and skips the recheck.
- AI service rate limit: only the fast-tier routes carry a per-address limit (1200 per minute), and it counts requests only after the API key check. The `/metadata/resolve`, playlist expansion, and video info routes have none, because core is the only caller and limits per user.
- Management port: Actuator and `/actuator/prometheus` bind only to `management.server.port` (default 8081), which stays internal and open for Alloy scraping. Public port 8080 serves only health and probe endpoints through `PublicHealthController`. `ManagementPortStartupGuard` fails startup if both ports match.
- STOMP: `StompSubscriptionAuthorizationInterceptor` authorizes every `SUBSCRIBE` (group topics require membership, session topics require a player in the session, `/user` resolves to the subscriber) and blocks client `SEND` or forged `MESSAGE` frames outside `/app`. Controllers verify application destinations. The handshake needs a valid login, its origin must be a configured frontend origin, and `UserSocketCloser` closes removed members' sockets. Message sizes are bounded as described under Game session.
- Session-row locking: every state-changing `GameSessionService` entry point (player actions, socket connect/disconnect, dispatcher transitions) locks the `game_sessions` row with `SELECT ... FOR UPDATE` before reading state. Transitions run by the deadline dispatcher carry the stored timestamp they were read with and exit without effect if the stored timestamp changed. When multiple bets cover correct gaps, the earliest accepted bet wins.
- AI service: internal routes including `/metrics` require `X-Internal-Api-Key`, compared in constant time; an empty key fails startup. Upstream calls honor `Retry-After` headers.
- LLM prompts: all third-party text (video title, channel, description, song title and artist, and source data) sits inside delimiter markers that the text itself cannot contain. A returned display color that is not six hex digits is replaced with a default.
- Frontend public files: the proxy serves `robots.txt`, `sitemap.xml`, the web manifest, `icon.svg` and the share images without a session. `X-Powered-By` is off, and the credential forms use `method="post"` so that a submit before the page script loads keeps the fields out of the address.
- Frontend headers: the static headers (`Referrer-Policy`, `X-Content-Type-Options`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and `Strict-Transport-Security` in production) come from `next.config.ts`, built by `frontend/lib/security-headers.ts`. The CSP comes from the proxy (`frontend/proxy.ts`), which adds a fresh per-request `script-src` nonce with `'strict-dynamic'` and no `'unsafe-inline'`, and passes the nonce to the render through the `x-nonce` request header. `frontend/app/layout.tsx` reads the nonce, hands it to `next-themes`, and sets `dynamic = "force-dynamic"` so every page renders per request. `script-src` keeps `'wasm-unsafe-eval'` for the noise filter and adds `'unsafe-eval'` in development only.
- API headers (`SecurityConfig`): every API response carries a strict `Content-Security-Policy` (`default-src 'none'`), `Referrer-Policy: no-referrer`, `Permissions-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, no-store `Cache-Control`, and `Strict-Transport-Security` over HTTPS. Springdoc paths (`/swagger-ui`, `/v3/api-docs`) skip the strict CSP so the docs UI renders outside production.
- Authorization: `SecurityConfig` defines `PUBLIC_ALLOW_LIST` and `CSRF_EXEMPT_ENDPOINTS`, and generated tests verify every handler mapping against both lists.
- Content moderation: `ContentReportService` takes reports on playlists, accounts and chat messages into `content_reports`, keeping a copy of the reported text. A target the reporter cannot see answers 404, the same as a missing one. Guests cannot report. Each account files at most 20 content reports in 24 hours and cannot report a target again for 7 days after its report on it was dismissed. The queue is paged by target. Reports stay when the reported account is deleted. Admins review the queue, hide a playlist from Explore, or delete a chat message. There is no proactive scanning.
- Profile pictures: an account shows one of 20 ready-made pictures, its upload or its Google picture. `users.picture_source` holds the choice, and `users.ready_made_picture` holds the ready-made picture that it returns to when the shown one is gone. A new account starts with a random ready-made picture. The artwork is in `frontend/public/pictures`, and the server knows only the ids (`ReadyMadePictures`). `UserPictureService` stores an upload as a square JPEG of at most 512px and writes the address of each new choice to the group member, the player and the playlist memberships of the account, so every screen shows the same picture. The address carries a version made from the picture content (`User.uploadedPictureVersion`), so a new upload has a new address. `UserPicture` maps the picture bytes apart from `User`, because each signed-in request loads `User`. Playlist covers stay pixel art through `PixelArtImageService`.
- Takedowns: `TakedownService` permanently removes a playlist, an account's profile pictures or a catalog song for a copyright or abuse notice, from the reports page or from an id, link or username in a notice. The removal and its audit row (`PLAYLIST_TAKEDOWN`, `PICTURES_TAKEDOWN`, `SONG_TAKEDOWN`) share one transaction. `users.provider_picture_removed` keeps a Google sign-in from restoring a removed picture. The public `/copyright` page states what a notice contains and what happens next.
- Account suspension: `AccountSuspensionService` sets `users.suspended_at`, raises the token version, deletes the refresh tokens and publishes `UserAccessRevokedEvent`, which closes the open sockets. `JwtUtil.validateToken` refuses every token of a suspended account, so HTTP requests, the WebSocket handshake and STOMP CONNECT all refuse it. Password login, two-factor verification, Google sign-in, refresh, email verification and guest restore refuse it too. `suspended_at` is written only by the `UserRepository` suspension queries. The unverified-account purge keeps suspended accounts, so their address stays taken. The content of a suspended account stays until an admin hides or deletes it. A guest can join again under a new identity. Admin accounts cannot be suspended.
- Suspended account data: a suspended account can still export its data and delete itself. `POST /auth/suspended/sign-in` checks the password under the sign-in lockout, `/auth/suspended/2fa` checks the second factor, and a Google sign-in of a suspended account hands over the same tokens in the login URL fragment. The result is a 10 minute JWT with `tokenType=account_data`. `JwtUtil.validateToken` refuses every typed token, so no other route or socket accepts it. `SuspendedAccountAccessService` reads it from the request body of `/auth/suspended/export` and `/auth/suspended/delete`, and requires that the account is still suspended and the token version is unchanged. No cookie or refresh token is issued. Deletion frees the email address and the Google identity for a new registration.
- Chat mute: a player's own mutes are a list of user ids in the browser's local storage (`lib/muted-chat-players.ts`). The chat overlay hides those messages and the unread count skips them, and the server is not involved. An admin mute sets `users.chat_muted`; `ChatService` refuses every send of a muted account, and `UserDetailDTO.chatMuted` lets the chat overlay disable its input.
- Admin hardening: `AdminAccessGuard.requireAdmin()` gates every admin route on the `ADMIN` role and on two-factor. An admin without two-factor is refused with a dedicated 403 (`AdminTwoFactorRequiredException`) and keeps access to the `/auth/2fa/*` setup routes to enrol, so enabling the enforcement never locks an admin out. The admin layout shows that account a prompt to turn on two-factor in `/settings`. An audit row is written only after the action succeeds. Every admin write action (admission switch, catalog seeding, pipeline and queue controls, run retry/discard/bump, retry-failed, batch cancel, pipeline enqueue and run-now, song recheck/rerun/update/delete/merge, proposal accept/dismiss/delete, song report resolve/dismiss, content report resolve/dismiss, playlist hide, chat message delete, and account suspend/unsuspend, takedowns) records one `admin_audit_log` row through `AdminAuditService`, read back through `GET /api/admin/audit`. Admin pages are not indexed (`app/(app)/layout.tsx` sets `robots: index false`, `robots.ts` disallows `/admin*`) and the admin nav rail renders only for an admin.
- Migrations: the core service owns all database migrations.

## Deployment

Production runs the frontend on Vercel and both backend containers in one Azure Container Apps Consumption environment. Core exposes external HTTPS and WebSocket ingress. The AI service uses internal-only ingress reached through environment service discovery. Both apps scale between 0 and 1 replica, so the first request after an idle period waits about 30 seconds for core to start. Core stays at one replica until the STOMP broker, the presence registry, and session caches move out of process.

- Database: two Neon projects in `eu-central-1` host production data over TLS (`sslmode=require`). Neon suspends idle compute after 5 minutes and wakes within 0.3 seconds; HikariCP's 30-second connection timeout absorbs cold starts. Core and AI share the transactional Postgres instance (`pgvector` 0.8.6 with HNSW indexing). A separate analytics Postgres instance stores append-only event data accessible only to core; AI and the frontend hold no analytics or database credentials.
- Frontend: Next.js on Vercel.
- Deploy flow: a push to `main` that touches `backend/**`, `ai/**`, or the deploy workflow, and a manual dispatch, run `.github/workflows/deploy-backend.yml`. The `tests` job calls `pr-checks.yml` as a reusable workflow (backend, AI, frontend, and workflow-file tests). The `publish` and `deploy` jobs need `tests`, so a failing test blocks the image push and the deploy. The image smoke tests still run beside the tests. Every external action is pinned to a commit and every workflow limits the default token to `contents: read`. `scripts/test_workflows.py` fails the build if the deploy workflow loses the test dependency, or an action or a Dockerfile base image loses its pin. `backend/Dockerfile` and `ai/Dockerfile` pin every base image as `name:tag@sha256:digest` with the multi-architecture index digest. `.github/dependabot.yml` proposes weekly updates for both kinds of pin and for the npm, Maven and uv dependencies.
- Security checks: `.github/workflows/security-checks.yml` runs on every pull request to `main`, on every push to `main` and once a week. It runs `npm audit` on the frontend production dependencies (high and critical fail), OSV-Scanner on `backend/pom.xml` (`scripts/check_osv_report.py` fails on high, critical or unrated findings, and `backend/osv-scanner.toml` lists the dated exceptions), `pip-audit` on the AI service lock file (any finding fails) and CodeQL on Java, TypeScript, Python and the workflow files. Only the CodeQL job holds a write permission (`security-events`). CodeQL also reads test code and operator scripts, so test security chains keep CSRF protection on and scripts print no part of a secret. The workflow is separate from `pr-checks.yml`, so a new advisory does not block a deploy. See [DEV_SETUP.md](DEV_SETUP.md) for the local commands.
- A deploy waits for running games: a restart drops sockets, and the broker, presence, and timers live in one process. After the tests and the image builds, `scripts/wait-for-running-games.sh` asks core once a minute at `GET /api/deployments/readiness`. The public answer is only `{"gamesRunning": true}` or `false`, cached for 10 seconds. Core restarts when no game is in progress. A game that everyone left ends after 10 minutes and stops blocking. After five hours of games the workflow fails and deploys nothing. A server that fails five checks in a row does not block. A manual run with `deploy_during_games` skips the wait. A game that starts in the short time between the last check and the restart is still interrupted. The website deploys on Vercel by itself and does not wait.
- Drain switch: to also stop new games, an admin turns on the drain switch (`PUT /api/admin/admission`). While it is on, `GameSessionAdmissionGuard` refuses every new audio check and game start with 503, and running games continue. The new revision starts with the switch off. The switch lives in memory, so a restart clears it. `GAME_ADMISSION_DRAINING=true` makes a process start with the switch on. The deploy workflow does not set the switch, because the workflow holds no admin credentials and a new environment value would create a new revision.
- Health probes: both apps run HTTP startup, liveness, and readiness probes. Core uses `/actuator/health/readiness` for startup and readiness and `/actuator/health/liveness` for liveness on port 8080 via `PublicHealthController`. Liveness always returns 200 and never touches the database. Readiness checks only the database and never calls AI. A reachable result stays cached until the next idle boundary (`health.readiness.cache-seconds`, default 1800), so the probe period does not keep a suspended database awake. An unreachable result is cached for 5 seconds, so an outage shows after one cache interval and recovery shows within seconds. AI uses `/health` on port 8000. `scripts/azure/apply-health-probes.ps1` configures probes, called by `scripts/azure/create-container-apps.ps1`.
- Telemetry: both apps send errors to Sentry and traces and logs to Grafana Cloud via OpenTelemetry, configured as Container Apps secrets by `scripts/azure/set-observability-secrets.ps1` from local `.env` files. Core also holds the Cloudflare TURN key ID and token. Metrics are not shipped from Azure because no Grafana Alloy container runs there. The AI service sends the YouTube API credential in the `X-Goog-Api-Key` header, never in the URL. Credentials are redacted from log messages, exception text, stack traces, and Sentry events (`ai/app/observability/redaction.py`, `SecretRedactionFilter`, and the `before_send` hooks in `ai/app/observability/sentry.py`).
- Log hygiene: core log statements do not interpolate personal or secret values, and as a safety net both log outputs pass through `LogRedactor`. `JsonLineEncoder` masks every rendered message, MDC value, and exception text on stdout. `RedactingLogRecordExporter` masks the body and every text attribute of each record sent over OTLP. The rules cover email addresses, bearer and JWT-like tokens, `token=` parameter values, cookie header and auth-cookie values, and IPv4 and IPv6 literals. Opaque correlation, trace, and span ids are not masked. The AI service masks credential query parameters the same way.
- Log and trace retention: core and AI stream structured logs and OpenTelemetry traces to Grafana Cloud, where the account's Loki log and Tempo trace retention windows apply (the free tier keeps logs and traces for the standard 30 days). Azure Log Analytics holds any Azure-side logs for 30 days at a 0.25 GB daily cap. No application logs or traces are written to the databases.
- Cost guardrails: Consumption plan only, with no Azure Database for PostgreSQL, virtual network, private endpoint, Container Registry, dedicated workload profile, or Azure log ingestion. A $20 monthly budget triggers email alerts, and Log Analytics caps at 0.25 GB/day with 30-day retention. Automatic shutdown Action Groups are not configured.
- Signup spike safeguards: a registration burst meets three limits. `RateLimitingFilter` already caps registration and verification-mail sends per client address, so one source cannot flood either. Resend sends verification mail under the account's plan send rate; a rejected send surfaces as a failed delivery the user can retry, and it does not block the account row. The HikariCP pool bounds database connections against the Neon plan, and single-replica core bounds CPU, so a burst queues rather than exhausts the database. On top of these, `RegistrationGate` is an in-memory waitlist switch (default `registration.waitlist-enabled`, default off): while on, `POST /auth/register` answers 503 with a waitlist message and creates no account, a first-time Google sign-in returns to the login page with the same message, existing accounts keep logging in, and an admin toggles it without a deploy through `PUT /api/admin/registration` (recorded in the admin audit log). The switch resets to its default on restart.
- LLM spend ceiling: `LlmSpendGuard` compares the recorded DeepInfra and OpenAI cost (the same estimate the admin usage view shows) against configurable daily and monthly USD ceilings (`usage.llm.daily-cost-limit-usd`, `usage.llm.monthly-cost-limit-usd`; `0` or unset means no limit, a negative value fails startup). When either ceiling is reached, `PipelineStageWorker` leases no new job of the paid `LLM_RECONCILIATION` stage. Song embedding calls run in a separate queue outside this ceiling. The free metadata stages keep running, so a run stalls at reconciliation and resumes when the next UTC day or month opens or an admin raises the ceiling. The admin dashboard shows a banner naming the reached ceiling (`AdminUsageDTO.llmSpend`).
- External plan limits and behaviour at each: the YouTube Data API has a daily quota (`usage.youtube.daily-quota-units`, default 10,000 units, resetting at midnight Pacific); backfill YouTube jobs hold once the remaining quota drops below the reserve, while user jobs ignore the reserve. Resend sends transactional mail under the account's plan send limit; a rejected send surfaces as a failed email delivery and the user can retry. Cloudflare TURN relays voice and the song stream only when a direct peer link fails, under the Cloudflare Calls plan. Neon runs the two production projects on their plan's compute and storage; idle compute suspends after 5 minutes and wakes within about 0.3 seconds. The owner sets hard monthly caps in the DeepInfra, OpenAI, Cloudflare and Resend consoles as a backstop to the in-app LLM ceiling.
- Migration path: the Azure subscription is pay-as-you-go. Moving both backend containers and a reverse proxy to one fixed-price Hetzner server is planned below and awaits owner approval (see [TASKS.md](TASKS.md)). Vercel and both Neon projects remain unchanged. Scale-to-zero measured an initial request wait of about 35 seconds (about 19 s for Azure container start, 13 s for Spring, 3 s for probes), so both apps stay at one always-on replica.

### Error tracking

Core, AI, and the frontend each report to their own Sentry project. Reporting is off where no DSN is set.

| Service | Release | Environment | Sampling |
|---|---|---|---|
| Core | `SENTRY_RELEASE`, the commit built into the image | `SENTRY_ENVIRONMENT`, else `APP_ENV` | every error, 10% of traces |
| AI | `SENTRY_RELEASE`, the commit built into the image | `SENTRY_ENVIRONMENT`, else `production` | every error, 10% of traces |
| Frontend | the Vercel commit, set at build time | `NEXT_PUBLIC_SENTRY_ENVIRONMENT` | every error, no traces |

- Core reports unhandled exceptions and every `ERROR` log event, including the handled ones behind a 500 response (`sentry-logback`). `SentryScrubbingConfig` removes the user, cookies, headers, query string, and request body, and masks text with `LogRedactor`.
- AI sends no default personal data, no local variables, and no request body. `before_send` redacts credentials.
- The frontend collects no user, cookie, header, body, query parameter, or stack variable data. It drops click, input, and console breadcrumbs, so typed and chat text stays out, and masks tokens and email addresses (`lib/sentry-options.ts`). `instrumentation-client.ts` covers the browser and `instrumentation.ts` the server.
- Frontend source maps are uploaded and then removed from the output only where the build has `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, and `SENTRY_PROJECT`.
- Tests send real errors from core and AI to a local stand-in for the ingest endpoint (`SentryReportingIntegrationTest`, `test_sentry_delivery.py`).

### Alerts and uptime checks

These are specifications. No rule or check is created yet. Notifications go to the email address on the existing Grafana Cloud and Sentry accounts. Thresholds are starting values for the first weeks.

Azure sends no metrics to Grafana Cloud, so rules use Azure Monitor metrics for the containers, Grafana queries over logs and traces, and external checks. The Azure metric rules have a small monthly cost that needs owner approval. Log selectors use `{service_name="hittiguess-backend"}` for core and `{service_name="ai-service"}` for AI.

| Alert | Source | Condition |
|---|---|---|
| 5xx rate | Azure Monitor, `Requests` split by `statusCodeCategory`, core and AI | 5xx over 5% of requests for 5 minutes, with at least 20 requests |
| p95 latency | Grafana, TraceQL p95 of core server spans; Azure Monitor `ResponseTime` average if Grafana cannot alert on it | over 2 seconds for 10 minutes |
| Container restarts | Azure Monitor, `RestartCount`, core and AI | more than 1 restart in 15 minutes |
| Database connection failures | Grafana Loki, core | 3 lines in 5 minutes matching `Connection is not available\|CannotGetJdbcConnectionException\|JDBCConnectionException` |
| Stalled pipeline stage | Grafana Loki, core | more than 3 `lease expired` lines, or 10 `Pipeline .* postponed` lines, in 30 minutes |
| YouTube quota near the limit | Grafana Loki, core | any `YouTube backfill held` line |
| LLM spend | Grafana Loki, core | any `an LLM cost ceiling is reached` line; the provider consoles hold the hard caps |

A stage that is paused or gets no work writes no line. The admin pipeline page shows its state.

| Sentry rule, one per project | Condition |
|---|---|
| Core, AI, and frontend | email on a new issue, a regressed issue, or more than 20 events of one issue in 1 hour |

| Uptime check (Grafana Synthetic Monitoring, three European probes) | Passes when | Interval |
|---|---|---|
| Site: the home page | HTTPS 200 | 5 minutes |
| API: `/actuator/health` | HTTPS 200 with `"status":"UP"` | 1 minute |
| WebSocket: upgrade request to `/ws` with the site as `Origin` and no login | 401, which shows the endpoint answers and enforces login | 5 minutes |

An alert fires after 3 failed runs in a row. A signed-in STOMP connect needs a short-lived token, so it stays in `scripts/smoke-test-production.sh`.

### Hetzner single-server target deployment

The target host is a Hetzner Cloud virtual server (CPX31: 4 vCPU, 8 GiB RAM, 160 GiB NVMe, €13.60/month in Germany, under the $20 ceiling). Backend services run under Docker Compose (`scripts/hetzner/docker-compose.yml`), managed by systemd and Docker CE.

1. Service topology:
   - `caddy`: Caddy 2.9 reverse proxy listening on ports 80 and 443 (TCP and UDP for HTTP/3). Provisions TLS certificates via Let's Encrypt / ZeroSSL for `api.hittiguess.com`. Proxies API and WebSocket (`/ws`) traffic to core. Blocks external access to `/actuator/prometheus` with HTTP 403. Exposes local `/caddy-health`.
   - `core`: Spring Boot backend on `internal_network` port 8080 (no published host ports), capped at 2.0 vCPU and 2048 MiB RAM. Reaches AI at `http://ai:8000` and connects to both Neon databases over TLS.
   - `ai`: FastAPI microservice on `internal_network` port 8000 (no published host ports), capped at 1.0 vCPU and 1024 MiB RAM. Connects to the Neon transactional database over TLS.
   - `alloy`: Grafana Alloy agent on `internal_network`. Scrapes `core:8081/actuator/prometheus` and `ai:8000/metrics` (using `X-Internal-Api-Key`) and remote-writes to Grafana Cloud Prometheus.
   - Network isolation: `internal_network` connects all four containers; only Caddy binds to host network interfaces.

2. Configuration and secrets:
   - The template lives at `scripts/hetzner/.env.hetzner.example` and copies to `.env.hetzner` on the host with production secrets.
   - Holds both Neon connection strings, JWT secret, internal API key, OAuth2 credentials, Resend key, third-party API keys, TURN credentials, and Grafana Cloud metrics credentials.

3. Isolated rehearsal procedure:
   - Run `python scripts/hetzner/rehearse_isolation.py` to validate Docker Compose structure, Caddyfile routing rules, Alloy targets, and environment variables.
   - Run `ai/.venv/Scripts/pytest scripts/test_hetzner_deployment.py` to verify parser logic and constraint checks.
   - Run an isolated local compose rehearsal with dummy environment values to verify container health states and confirm `/actuator/prometheus` returns 403 through Caddy.

4. DNS cutover runbook:
   - Step 1 (T-24 hours): lower DNS TTL for `api.hittiguess.com` to 60 seconds at Cloudflare / DNS provider.
   - Step 2: provision the Hetzner server with Ubuntu 24.04 LTS, Docker CE, and the Docker Compose plugin. Set UFW to allow only inbound SSH (22), HTTP (80), and HTTPS (443).
   - Step 3: copy the repository and deploy with `scripts/hetzner/deploy.sh` using production `.env.hetzner`.
   - Step 4: check local health via `curl -H "Host: api.hittiguess.com" http://localhost/actuator/health/readiness`.
   - Step 5: point DNS A (IPv4) and AAAA (IPv6) records for `api.hittiguess.com` to the Hetzner public IPs. Caddy provisions Let's Encrypt certificates on the first external HTTPS handshake.
   - Step 6: run `scripts/smoke-test-production.sh` against the production domain to verify health probes, HTTPS API, WebSocket STOMP handshake, and session hint proxy redirect. The script checks that core reaches AI only when `AUTH_TOKEN` holds an admin access token, through `GET /api/admin/dashboard/ai-service`.
   - Step 7 (T+24 hours): restore normal DNS TTL. Keep Azure Container Apps running as an idle hot standby for 48 hours before deprovisioning.

5. Rollback runbook:
   - If cutover checks or monitoring fail, point DNS A / AAAA / CNAME records for `api.hittiguess.com` back to the Azure Container Apps ingress endpoint.
   - With a 60-second TTL, DNS propagation restores Azure routing within 1 to 2 minutes. Both Azure Container Apps stay running during the cutover window for instant fallback.

## Data flow: adding a song

```
User searches by link or by keyword (artist, title, year)
  Already in the database: return existing data
  Not in the database: core service forwards the URL to the AI microservice
AI microservice filters the submission and checks pgvector
  Match: return existing verified metadata and song ID
  No match: combined precheck, source gathering, verification
Core saves new VERIFIED results or links an alternate upload immediately
Frontend shows metadata and verification status
User confirms playlist membership or submits an unverified result explicitly
Core reuses known songs and matching cached previews
```

## Data flow: playing a game

```
A player creates a group and becomes its admin, shares the invite link
Members join live; chat and voice are available immediately
Admin configures settings (playlist(s), DJ mode, win-condition card count), members see changes live, read-only
Admin starts a game session within 30 minutes of group creation, or the group is deleted
DJ and active player assigned for round 1
DJ opens the real YouTube page (remote) or app (in-person)
Other players hear the stream (remote) or the room (in-person), see game UI only
Active player guesses; other players may bet after the guess locks
The server reveals the song automatically once the betting window closes
Backend scores the round, updates tokens
Next round: active player rotates, DJ follows the group's fixed or rotating setting
The game completes at the end of the round in which a player reached the win condition, or the session is abandoned after 10 minutes with zero connected players
A completed session's results become downloadable; an abandoned one produces none
Group returns to its lobby state: admin starts another session within 30 minutes, or the group is deleted and every member removed
```
