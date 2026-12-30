# SYSTEM_REFERENCE.md: API Contracts, Entity Model, State Diagrams

Reference for the current codebase, separate from the target design in [ARCHITECTURE.md](ARCHITECTURE.md). Sections covering unbuilt features state that explicitly. Update this file manually when the code changes.

## API contracts

`PlaylistDetailDTO.createdAt` is a UTC creation timestamp set on new playlists and unchanged on edits; legacy rows remain null. `SongDTO.durationSeconds` and `SongMetadataResponse.durationSeconds` carry whole-second durations from official YouTube `contentDetails.duration`, never LLM estimates. AI identification and resolution contracts use `duration_seconds`. Unknown durations remain null.

Core persistence records `durationFetchedAt`. `SongDurationRefreshService` checks due durations every 6 hours through the authenticated internal `POST /metadata/video-durations` endpoint. A song is due when `durationFetchedAt` is null or at least 29 days old, prioritizing null timestamps first. Each request batches up to 50 distinct YouTube IDs into one `videos.list` call with `part=contentDetails` and runs no LLM calls. Successful lookups update the duration and timestamp; missing videos receive a null duration and an updated lookup timestamp. Failed or incomplete responses stop the sweep, keep due timestamps for retry, and clear expired durations. A batch that updates zero rows also stops the sweep. Conditional updates preserve metadata refreshed concurrently by another operation. The API hides durations once 29 days old even before the scheduled sweep runs.

YouTube `videos.list` costs 1 quota unit per batch. Refreshing `N` distinct videos every 29 days averages about `N / (50 × 29)` units per day when expiry dates spread evenly, plus partial batches and retries. One million videos cost about 690 units per day, while a large import creates a matching expiry spike. Refresh shares quota with other video lookups. The sweep stops on upstream failures including quota exhaustion, and it does not reserve a daily allowance for new song imports. A refresh budget or higher quota is needed if catalog growth approaches the shared limit.

Every rate-limited request rejected by the core service returns 429 with `ErrorResponse` (`status`, `message`, `timestamp`), never Spring's default `ProblemDetail`. `RateLimitingFilter` keys on the authenticated user when present and on the client address otherwise (using the `/64` prefix for IPv6). It matches decoded, normalized paths with 1-minute buckets: login 10, registration 5, resend-verification 3, password-reset request 3, password-reset confirm 10, verify-email 10, `/auth/2fa/verify` 10, `/auth/suspended/sign-in` 10, `/auth/suspended/2fa`, `/auth/suspended/export` and `/auth/suspended/delete` 10 each, `/auth/2fa/confirm` and `/auth/2fa/disable` 5 in one shared bucket per user, song additions and imports 10, song reports, song confirmations and content reports 5, avatar upload 5, playlist PDF exports 10 in one shared bucket per user, guest code checks, joins and restores 160 in one shared bucket per address, `/auth/refresh` 160 per address, requests without a valid login 960 per address for paths that need one and for `GET /api/users/{userId}/avatar`, and all other requests 60. `GET /actuator/health/liveness` has no limit. Full rate limits including STOMP (game actions and topic subscriptions among them) appear in [ARCHITECTURE.md](ARCHITECTURE.md) under Security and limits.

Request limits: `RequestBodySizeLimitFilter` runs before security and rejects any body over 1 MB (or undeclared length exceeding 1 MB) with 413 and an `ErrorResponse`. Multipart uploads cap under `spring.servlet.multipart` at 512 KB per file and 1 MB per request, also returning 413. Constrained request records use `@Valid`, returning 400 with a field-to-message map on failure. Text field limits: emails 255, passwords 128, tokens 512, codes 32, links 2000, song title and artist 255, playlist name 255, report message and sources 2000. All ID and link lists have maximum sizes. STOMP payloads bypass `@Valid`, so `ChatService` and `GameSessionService` enforce chat length and the 255-character guess limit. Core (`YoutubeLinkParser`) and AI (`app/metadata/sources/util.py`) accept video and playlist links only over `http` or `https` on `youtube.com`, `www.youtube.com`, `m.youtube.com`, `music.youtube.com`, or `youtu.be`, and reject internal or private addresses.

### Core service (Spring Boot)

| Method | Path | Controller |
|---|---|---|
| POST | `/auth/register` | `AuthController`, rate-limited |
| POST | `/auth/login` | `AuthController`, rate-limited; returns a pending token instead of session tokens when `twoFactorEnabled` is true; repeated wrong passwords lock sign-in for that account and client address |
| POST | `/auth/refresh` | `AuthController`, issues a new refresh token. The used token stays valid until the browser uses the new one, then works for a short grace window and returns 401 after it; a foreign `Origin` header returns 403 |
| POST | `/api/guest/check-code` | `GuestController`, public, no account; body `{code, restoreToken?}`. Answers 204 when a guest can join, 404 for an unknown code and 409 when the game is remote, started or full, unless the token holds a seat there. Changes nothing and shares the miss limit of the join |
| GET | `/api/deployments/readiness` | `DeployReadinessController`, public, no account. Answers `{gamesRunning}`, true while a game is in progress. Holds no count and no names. The deploy workflow reads it |
| POST | `/api/guest/join` | `GuestController`, public, no account; body `{code, name, pictureId, restoreToken?}`. A `restoreToken` of a seat in the same group returns that seat and creates none, in any group status. Shares the missed-code limit of `POST /api/groups/join` (10 per address and 300 overall in 10 minutes, 429), accepts a code only while the lobby is `OPEN` and not full (16 members), filters the name and the ready-made picture id, creates a guest user (`AuthProvider.GUEST`) in a member slot (the username gets a unique suffix when the name is taken, and the member keeps the chosen name) whose `avatarUrl` is `guest-picture:<pictureId>` (players and chat messages, as `senderAvatarUrl`, carry the same value), publishes `MEMBER_JOINED` to the group, sets the access cookie, and returns `{restoreToken, groupId}` |
| POST | `/api/guest/restore` | `GuestController`, public; body `{restoreToken}`. Returns a fresh access cookie and `{restoreToken, groupId}` while the guest holds a seat in the group, so a refresh keeps the guest in the lobby or game, also after a game ends; a missing record (404) means the guest left, was removed, or the lobby closed |
| POST | `/auth/logout` | `AuthController`, deletes only the refresh token of this device, raises the token version, and closes the user's open sockets; other devices renew their access token |
| POST | `/auth/verify-email` | `AuthController`; the emailed link carries the token as `#token=` |
| POST | `/auth/resend-verification` | `AuthController`, rate-limited |
| POST | `/auth/password-reset/request` | `AuthController`, always 200 |
| POST | `/auth/password-reset/confirm` | `AuthController`; the emailed link carries the token as `#token=` |
| POST | `/auth/2fa/setup` | `AuthController`, authenticated |
| POST | `/auth/2fa/confirm` | `AuthController`, authenticated, rate-limited; a wrong code counts as a failed attempt and a locked account returns 429 |
| POST | `/auth/2fa/disable` | `AuthController`, authenticated, rate-limited, requires current password or valid code; a wrong attempt counts as a failed attempt and a locked account returns 429 |
| POST | `/auth/2fa/verify` | `AuthController`, rate-limited, completes two-factor login |
| POST | `/auth/suspended/sign-in` | `SuspendedAccountController`, body `email` and `password`. Returns `accountDataToken`, or `twoFactorPendingToken` when two-factor is on. 409 when the account is not suspended. Sets no cookie |
| POST | `/auth/suspended/2fa` | body `pendingToken` and `code`; returns `accountDataToken` |
| POST | `/auth/suspended/export` and `/auth/suspended/delete` | body `accountDataToken`. Export returns the same data as `GET /api/users/me/export`. Delete does the same as `DELETE /api/users/me` and answers 409 while the account is in a game |
| GET | `/api/enums/countries` | `EnumController` |
| GET | `/api/playlists/{playlistId}/export/info` | `ExportController`, rate-limited, at most `export.max-concurrent-renders` renders at once and 429 when all are busy, `paperSize` query param (`A4`, `LETTER`, `LEGAL`, `A3`, `A5`, `TABLOID`; default `A4`). A playlist with no songs or more than 500 returns 400 from a count, before any song loads. Songs with no year are left out, and a playlist with only such songs returns 400 |
| GET | `/api/playlists/{playlistId}/export/qr` | `ExportController`, same `paperSize` query param |
| GET | `/api/playlists/invites/{inviteCode}/preview` | `PlaylistController`, public, previews a playlist by invite code |
| GET | `/api/playlists/{playlistId}` | `PlaylistController`, requires `canRead`. Returns `PlaylistDetailDTO`, which carries `songCount`, `previewYoutubeIds` (first 4 songs), `needsReviewCount`, and `firstNeedsReviewSongId`. `includeSongs` (default `true`) set to `false` leaves `songs` null |
| GET | `/api/playlists/{playlistId}/songs` | `PlaylistController`, requires `canRead`, one page of the playlist's songs ordered by song id. Query params: `page` (default 0), `size` (default 50, at most 100), `search` (case-insensitive substring of the title or an artist name). Returns `PlaylistSongPageDTO` (`items`, `page`, `size`, `totalElements`, `hasMore`) |
| PATCH | `/api/playlists/{playlistId}` | `PlaylistController`, owner only, body matches `UpdatePlaylistRequest` with optional `name` (at most 255 characters), `description`, and `color` (one of the eight approved preset hex values: `cba6f7`, `fab387`, `a6e3a1`, `89b4fa`, `f5c2e7`, `f9e2af`, `94e2d5`, `e78284`) |
| DELETE | `/api/playlists/{playlistId}` | `PlaylistController`, owner only, deletes the playlist |
| POST | `/api/playlists/{playlistId}/imports` | `PlaylistController`, body `{sourcePlaylistId}`, copies another playlist's songs and skips duplicates; returns `{importedCount, skippedCount}`, song-and-import rate limit |
| GET | `/api/playlists/{playlistId}/songs/{songId}` | `PlaylistController`, requires `canRead`. In every playlist response, `addedBy` of a song is the account that put it into this playlist, or null when nobody is known |
| POST | `/api/playlists/{playlistId}/songs` | `PlaylistController`, requires write access to the destination playlist |
| PATCH | `/api/playlists/{playlistId}/songs/{songId}` | `PlaylistController`, requires write access to every playlist containing the shared song |
| DELETE | `/api/playlists/{playlistId}/songs/{songId}` | `PlaylistController`, requires `canDelete` |
| GET | `/api/playlists/{playlistId}/members` | `PlaylistController`, owner or member only; a signed-in non-member gets 403 even on a public playlist |
| PATCH | `/api/playlists/{playlistId}/members/{userId}` | `PlaylistController`, owner only, updates member grants |
| DELETE | `/api/playlists/{playlistId}/members/{userId}` | `PlaylistController`, owner only, kicks a member |
| POST | `/api/playlists/{playlistId}/members/{userId}/ban` | `PlaylistController`, owner only, bans a member |
| POST | `/api/playlists/{playlistId}/members/{userId}/promote` | `PlaylistController`, owner only, transfers ownership while previous owner stays a member |
| POST | `/api/playlists/{playlistId}/publish` | `PlaylistController`, owner only, sets `isPublic` true |
| POST | `/api/playlists/{playlistId}/unpublish` | `PlaylistController`, owner only, sets `isPublic` false |
| GET | `/api/playlists/public` | `PlaylistController`, authenticated, one page of public playlists the caller neither owns nor joined, ordered by id. Query params: `page` (default 0), `size` (default 24, at most 100), `search` (case-insensitive match on the playlist name and owner username), `filter` (`ALL`, `SAVED`, `NOT_SAVED`; default `ALL`). Returns `PublicPlaylistPageDTO` (`items`, `page`, `size`, `totalElements`, `hasMore`) |
| POST | `/api/playlists/{playlistId}/save` | `PlaylistController`, authenticated, bookmarks a public playlist without creating membership; rejects non-public, own, or already-saved playlists |
| DELETE | `/api/playlists/{playlistId}/save` | `PlaylistController`, authenticated, removes a saved playlist bookmark |
| POST | `/api/metadata/song` | `SongMetadataController`, body `{youtubeUrl}` (required, at most 2000 characters), CSRF token required, one in-flight request per user, song-and-import rate limit (10 per minute), and a daily lookup limit per user (`import-quota.daily-song-lookup-limit`, default 100, UTC day, shared count with imports); over the limit returns 429 |
| GET | `/api/songs/search` | `SongController`, authenticated, required `query` (max 200 chars), searches by artist/title keyword (min 2 chars, literal `%` and `_`) or YouTube link/ID; returns at most 50 songs and leaves out songs with no year |
| GET | `/api/songs/recommended` | `SongController`, authenticated, newest verified catalog songs, paged by `page` (default 0) and `size` (default 20, max 50) |
| GET | `/api/users/me` | `UserController`; `UserDetailDTO` carries `imageUrl` (the Google picture), `uploadedPictureUrl` (the versioned address of the upload, null without one), `pictureUrl` (the picture the account shows, an image address or `guest-picture:<id>`), `pictureSource` (`READY_MADE`, `UPLOADED` or `PROVIDER`), `readyMadePicture` (the id of the ready-made picture the account returns to), `remotePlayModeAllowed`, the result of `RemotePlayModeAllowlist` for the account, `chatMuted`, the admin mute of the account's chat, `howToPlayPromptPending`, true for a non-guest account that has not closed the first-run How to play panel, and `termsAcceptanceRequired`, true for a non-guest account whose `accepted_terms_version` does not match `TermsVersion.CURRENT` |
| POST | `/api/users/me/how-to-play-seen` | `UserController`, records that the panel was closed; answers 204 and is closed to guests |
| POST | `/api/users/me/accept-terms` | `UserController`, records `TermsVersion.CURRENT` and the timestamp on the account; answers 204 and is closed to guests |
| GET | `/api/users/{userId}` | `UserController` |
| PATCH | `/api/users/me` | `UserController`, updates username. A new username also replaces every name of the user in playlists, the lobby and running games. It sends `MEMBER_NAME_CHANGED` and `PLAYER_NAME_CHANGED`, and the user's sockets reconnect under the new name; changing `email` requires `currentPassword` and allows 5 password checks per user in 15 minutes (429), and stores a pending address on the verification token until `/auth/verify-email` confirms it and ends all sessions; Google accounts cannot change email |
| DELETE | `/api/users/me` | `UserController`, deletes personal data across playlists, active group membership, sent chat messages, game history (via `AccountHistoryDeleted`), 2FA credentials and backup codes, saved playlists, and custom avatar bytes; sets song `added_by` to null |
| GET | `/api/users/me/export` | `UserController`, `PersonalDataExportService`, GDPR export of account fields, creation timestamp, avatar bytes, picture choice, 2FA status, playlist memberships, submitted songs, active group membership, sent chat messages, own song reports and confirmations, own content reports, saved playlists, import quota usage, started import jobs, retained core game history, and research observations |
| POST | `/api/users/me/playlists` | `UserController` |
| GET | `/api/users/me/playlists` | `UserController` |
| POST | `/api/users/me/playlists/{playlistInviteCode}` | `UserController`, optional body sets per-playlist display name and avatar; rejects banned users |
| DELETE | `/api/users/me/playlists/{playlistId}` | `UserController`, allows owners to leave anytime; ownership passes to the earliest-joined remaining member |
| GET | `/api/users/me/saved-playlists` | `UserController`, caller's saved public playlists, separate from `/api/users/me/playlists` |
| PUT | `/api/users/me/avatar` | `PixelArtImageController`, `UserPictureService`; accounts only, guests get 403. Multipart PNG, JPEG, or WebP up to 500 KB (512,000 bytes) and 1024x1024 pixels (400 invalid, 413 over multipart cap). The server crops the centre square, scales it to at most 512px, and stores a new JPEG without the metadata of the file. The account then shows the upload. The new address goes to the group, the game and the playlists of the account, with `MEMBER_PICTURE_CHANGED` and `PLAYER_PICTURE_CHANGED` |
| DELETE | `/api/users/me/avatar` | `UserPictureService`; accounts only. Deletes the upload. An account that showed it returns to its ready-made picture in every place |
| PUT | `/api/users/me/picture` | `UserPictureService`; accounts only. Body `{source, readyMadePicture?}`. Shows a ready-made picture, the stored upload or the Google picture, and updates the same places as an upload. 400 for an unknown id, a missing upload or a missing Google picture |
| GET | `/api/users/{userId}/avatar` | `PixelArtImageController`, public, optional `version`; returns the stored JPEG, or the PNG of an older upload. The browser keeps it for one day when `version` matches the stored picture, and asks again each time when it does not. Has an `ETag` |
| PUT | `/api/playlists/{playlistId}/cover` | `PixelArtImageController`, owner only, multipart PNG, JPEG, or WebP up to 256 KB and 64x64 pixels; pixelizes and stores PNG bytes in `Playlist.coverImage` |
| GET | `/api/playlists/{playlistId}/cover` | `PixelArtImageController`, returns stored cover PNG bytes |
| POST | `/api/playlists/{playlistId}/import-jobs` | `PlaylistImportJobController`, starts background YouTube import into the playlist and returns job ID immediately |
| GET | `/api/playlists/{playlistId}/import-jobs/{importJobId}` | `PlaylistImportJobController`, requires read access; returns running or finished import job with per-video results |
| GET | `/api/playlists/{playlistId}/import-jobs/active` | `PlaylistImportJobController`, returns active import job with per-video progress, or 204 No Content when none is active |
| POST | `/api/groups` | `GroupController`, creator becomes admin; the new group starts in `REMOTE` only when the creator is on `RemotePlayModeAllowlist`, otherwise `ROOM`; `replaceCurrentGroup` leaves active membership atomically in the same transaction |
| POST | `/api/groups/join` | `GroupController`, join by invite link or join code; missed codes are limited per address and overall (429); re-joining current group returns detail without broadcast; `replaceCurrentGroup` leaves active membership atomically after validating target; rejects already-joined, removed, started, or full groups with 409 (a room group is full at 16 members, a remote group at 8) |
| GET | `/api/groups/active` | `GroupController`, caller's current active group, or 204 No Content when none. The frontend treats the resulting empty body as no membership and stops voice and song capture |
| GET | `/api/groups/{groupId}` | `GroupController` |
| PATCH | `/api/groups/{groupId}/settings` | `GroupController`, admin only; body `UpdateGroupSettingsRequest` accepts playlists or difficulty, `playMode` (`ROOM` or `REMOTE`), `djMode`, fixed DJ, `winConditionCardCount`, and the TV (`tvEnabled`, `tvMemberId`; absent leaves it unchanged), and `confirmedYearsOnly` (absent leaves it unchanged; `true` keeps songs whose year is not confirmed out of a playlist game). The TV must be a room member who is not the admin and not the fixed DJ, and `REMOTE` turns it off; a `REMOTE` choice returns 403 unless the account is on `RemotePlayModeAllowlist` |
| GET | `/api/groups/{groupId}/song-check` | `GroupController`, admin only. Returns `SongCheckDTO`: `availableSongCount` (songs of the saved choice that a game can play), `requiredSongCount`, `playerCount` (connected members, at least 2), `enoughSongs`, and for playlists `allSongCount` and `confirmedSongCount`, the size of the choice with and without the songs whose year is not confirmed. The numbers come from the same code that accepts or refuses `start-session`. The required number is players × cards to win × 3. For a difficulty the required number is the size of the prepared pool and the available count stops at it. Optional `difficultyTier`, or `playlistIds` (comma separated), counts a choice that is not saved yet, and `confirmedYearsOnly` does the same for the answer about unconfirmed years. A song in two playlists counts once. 404 for a deleted playlist, 403 for one the admin cannot read |
| POST | `/api/groups/{groupId}/start-session` | `GroupController`, admin only while open; checks active-game capacity (503 if full), requires 2 connected members and enough songs. A remote group returns 403 unless the admin is on `RemotePlayModeAllowlist`. Remote groups open `AUDIO_CHECK`; room groups lock directly, broadcast `GAME_SESSION_STARTED`, and create the room session without an audio check. Session songs come from the saved tier or the group's playlists, deduped by normalized artist/title and shuffled, widening across tiers if short |
| POST | `/api/groups/{groupId}/audio-check/status` | `GroupController`, member only during `AUDIO_CHECK`; body `AudioCheckStatusRequest` (`NOT_SHARED`, `TESTING`, `OK`, `FAILED`, plus optional `captureId` up to 128 chars; rejects `CANNOT_SHARE`), tracks the owning capture and ignores non-owning `NOT_SHARED`, stores status, broadcasts `AUDIO_CHECK_UPDATED`, returns `GroupDetailDTO` |
| POST | `/api/groups/{groupId}/audio-check/start` | `GroupController`, remote mode only, admin only during `AUDIO_CHECK`; 503 if at capacity, 409 unless `AudioCheckRules` confirms all required shares passed; locks group and creates session with `GAME_SESSION_STARTED` |
| POST | `/api/groups/{groupId}/audio-check/fixed-dj` | `GroupController`, admin only during `AUDIO_CHECK`; body `SwitchToFixedDjRequest` (`memberId`), requires connected member with `OK` share, sets `djMode` `FIXED` and `fixedDjMemberId`, broadcasts `AUDIO_CHECK_UPDATED` |
| POST | `/api/groups/{groupId}/audio-check/cancel` | `GroupController`, admin only during `AUDIO_CHECK`; returns group to `OPEN`, resets share statuses, broadcasts `AUDIO_CHECK_CANCELLED` |
| POST | `/api/groups/{groupId}/leave` | `GroupController`, explicit leave; admin leave promotes earliest-joined member |
| POST | `/api/groups/{groupId}/members/{memberId}/promote` | `GroupController`, admin only, transfers group admin under the group lock |
| POST | `/api/groups/{groupId}/voice/join` | `GroupController`, sets `isInVoice` and broadcasts on voice topic |
| POST | `/api/groups/{groupId}/voice/leave` | `GroupController`, clears `isInVoice` and broadcasts voice presence |
| POST | `/api/groups/{groupId}/audio-capability` | `GroupController`, records browser audio-capture support (`canShareAudio`) on member and `Player.canDj`; during audio check, unsupported browsers report `CANNOT_SHARE` and broadcast `AUDIO_CHECK_UPDATED` |
| GET | `/api/groups/{groupId}/voice/turn-credentials` | `GroupController`, member only (checked with existence queries, without loading the group), returns `RTCPeerConnection` ICE servers (always STUN, plus Cloudflare TURN when configured) |
| GET | `/api/sessions/groups/{groupId}/active` | Group member, returns active session if present |
| GET | `/api/groups/invites/{inviteCode}/preview` | Invite preview with group-specific member names and avatars, and the group `playMode` so the join page hides the desktop-only notice for a room group |
| POST | `/api/groups/{groupId}/members/{memberId}/remove` | Admin only, also while a game runs; blocks rejoin and closes removed member sockets. A removed player leaves the game as `LEFT`, and the session reads and session topics refuse `LEFT` players |
| GET | `/api/groups/{groupId}/chat/messages` | Group member only; bounded recent chat history. A sender who left the group appears with the account name and picture |
| GET | `/api/playlists/{playlistId}/export/duplex` | Requires read access; alternating info and QR pages for duplex printing |
| GET | `/api/sessions/{sessionId}` | `GameSessionController`, players and the TV of the group |
| GET | `/api/sessions/{sessionId}/link-out` | `GameSessionController`, `roundId`, `roundNumber`, `youtubeId` and `watchUrl` of the current round, for the round's DJ only, refused after reveal |
| POST | `/api/sessions/{sessionId}/device` | `GameSessionController`, body `PlayerDeviceRequest` (`deviceId`, a UUID). Stores a hash of the browser's random ID for a player of the running game. Someone outside the game changes nothing. The hash moves to the game history only when the game finishes |
| POST | `/api/sessions/{sessionId}/leave` | `GameSessionController`, removes calling player from the active session and their group membership in one transaction; leaving DJ hands role to next eligible player, leaving active player forfeits an unlocked placement or leaves a locked placement to resolve normally, fewer than 2 remaining players ends the session; publishes `PLAYER_LEFT` on round topic |
| POST | `/api/sessions/{sessionId}/audio-status` | `GameSessionController`, player only while `IN_PROGRESS`; body `AudioCheckStatusRequest` (`status` and optional `captureId` up to 128 chars), ignores `NOT_SHARED` when another capture owns the share, pauses session if a required sharer is not `OK` and resumes when clear, publishing `SESSION_PAUSED`, `SESSION_RESUMED`, or `AUDIO_STATUS_CHANGED`; returns 204 |
| GET | `/api/sessions/{sessionId}/guess-state` | `GameSessionController`, caller's artist/title guess state for current turn: credited artists, guessed artists, closed flags, and `tokenEarned` |
| GET | `/api/sessions/groups/{groupId}/results` | `GameSessionController`, results of the last completed session, for its players and the TV of the group |
| GET | `/api/users/me/history` | Participant-only paginated core history (`page` default 0, `pageSize` default 20, max 100) |
| GET | `/api/users/me/history/{summaryId}` | Original participant only, including after group expiry; outsiders get 404 |
| GET | `/api/users/me/statistics` | Core history totals; interrupted games count separately and never as wins |
| POST | `/api/admin/catalog-seeding/enqueue` | `AdminCatalogSeedingController`, admin only (`AdminAccessGuard`), body `AdminCatalogSeedingRequest` (`playlistLink`, `youtubeIds`, both nullable), expands playlist via AI and merges IDs/links before enqueueing new videos |
| GET | `/api/admin/admission` | `AdminAdmissionController`, admin only (`AdminAccessGuard`), returns `AdmissionStatusDTO`: `draining` and `maxActiveGames` |
| PUT | `/api/admin/admission` | `AdminAdmissionController`, admin only, body `AdmissionDrainRequest` (`draining`, required). Turns the in-memory drain switch on or off and returns `AdmissionStatusDTO`. While on, `start-session` and `audio-check/start` answer 503 with `{status: 503, message: "New games are paused while the service updates. Please try again in a few minutes."}`; the capacity limit answers 503 with its own message |
| GET | `/api/admin/registration` | `AdminRegistrationController`, admin only (`AdminAccessGuard`), returns `RegistrationStatusDTO`: `waitlistEnabled` |
| PUT | `/api/admin/registration` | `AdminRegistrationController`, admin only, body `RegistrationWaitlistRequest` (`waitlistEnabled`, required). Turns the in-memory waitlist on or off and records `REGISTRATION_WAITLIST_SET`. While on, `POST /auth/register` answers 503 with the waitlist message and a first-time Google sign-in redirects with `error=registration_paused` |
| GET | `/api/admin/usage` | `AdminUsageController`, admin only (`AdminAccessGuard`), returns `AdminUsageDTO`: `youtube` (`unitsUsedToday`, `dailyLimit`, `unitsRemaining`, `quotaDay`, `resetsAt` next midnight Pacific), `deepInfra` and `openAi` (`today` and `month` with `calls`, `inputTokens`, `outputTokens`, `estimatedCostUsd`), `estimatedCostTodayUsd`, `estimatedCostMonthUsd`, `pricesVerifiedOn`; default daily limit 10,000 via `usage.youtube.daily-quota-units` |
| GET | `/api/admin/dashboard` | `AdminDashboardController`, admin only (`AdminAccessGuard`), returns `AdminDashboardDTO`: `songs` (`verified`, `needsReview`, `inQueue`, `processing`, `error`, `total`), `queue` (`waiting` metadata + embedding queue, `inProgress` active metadata jobs), `usage` (`AdminUsageDTO`), and `pipeline` (`QueueOverviewDTO`) |
| GET | `/api/admin/dashboard/ai-service` | `AdminDashboardController`, admin only, returns `{reachable}` from a live call to the AI service |
| GET | `/api/admin/players` | `AdminPlayerCountController`, admin only (`AdminAccessGuard`), returns `PlayerCount`: `estimatedPlayers`, `accounts`, `guestDevices` and `testAccounts` (`userId`, `username`). Counts finished games only and leaves out test accounts and their devices |
| POST | `/api/admin/players/test-accounts` | `AdminPlayerCountController`, admin only, body `TestAccountRequest` (`username`). Marks an account as a test account, 404 when no account has the name. Audited |
| DELETE | `/api/admin/players/test-accounts/{userId}` | `AdminPlayerCountController`, admin only, removes the mark. Audited |
| GET | `/api/admin/usage-statistics` | `AdminUsageStatisticsController`, admin only, returns one `UsageDay` for each of the last 30 days, oldest first: `date`, `gamesStarted`, `gamesFinished`, `signIns`, `failedSignIns` and `playlistsCreated`. Days without events are zero. `zone` is an IANA time zone and decides where a day starts (default `UTC`), and an unknown one gives 400. An interrupted game is not finished |
| GET | `/api/admin/songs` | `AdminSongCatalogController`, admin only (`AdminAccessGuard`), returns `AdminCatalogPageDTO` (`items`, `page`, `size`, `totalElements`, `totalPages`, `counts`). Combines songs and uncreated admin-seeded backlog items, newest `createdAt` first (nulls last). Supports `query` (trimmed, min 3 chars or 400; escapes LIKE wildcards on title/artist or matches exact YouTube ID), `status` (`CatalogSongStatus`), `proposedYear` (Boolean), `page` (>= 0 or 400), and `size` (1 to 25, default 25, 400 outside range). Item `AdminCatalogSongDTO`: `id` (`song:<id>` or `import:<id>`), `songId`, `youtubeId`, `title`, `artists`, `releaseYear`, `proposedReleaseYear`, `status`, `pipeline`, `createdAt`, `addedBy`, `addedByKind` |
| GET | `/api/admin/songs/recheck-candidates/months` | `AdminSongCatalogController`, admin only (`AdminAccessGuard`), returns one `{month, songCount, lockedCount}` per UTC month (`yyyy-MM`, or `unknown`) that holds songs with YouTube IDs, newest first and `unknown` last. A song's month is that of its last finished pipeline run, or of its creation. `lockedCount` counts songs an active game uses |
| GET | `/api/admin/songs/recheck-candidates` | `AdminSongCatalogController`, admin only, one page of a month's songs: title, artists, year, verification status, active-game flag, and last pipeline finish (or add) timestamp, newest first. Query params: `month` (required), `page` (default 0), `size` (default 50, at most 100). Returns `RecheckCandidatePageDTO` (`items`, `page`, `size`, `totalElements`, `hasMore`) |
| GET | `/api/admin/songs/{songId}` | `AdminSongCatalogController`, admin only, returns `AdminSongDetailDTO`: catalog row fields, `verificationStatus`, `proposedReleaseYear`, `proposedAt`, `confidence`, `wikidataSitelinksCount`, `openReportCount`, `queueHistory` oldest first (plus retained backlog rows without a matching run: `origin`, `status`, `enqueuedAt`, `processedAt`, `provisionalYear`, `patientYear`, `failureReason`), `sourceFindings`, and `reviewReason`; 404 if missing |
| POST | `/api/bulk-import` | `BulkImportController`, authenticated, synchronous resolution of `BulkImportRequest` (`playlistLink`, `videoIdsOrLinks`), expands playlist via AI, runs fast tier, and queues patient rechecks in user lane |
| POST | `/api/bulk-import/expand` | `BulkImportController`, authenticated, body `{playlistLink}`, expands playlist link or ID into video IDs via AI; song-and-import rate limit |
| GET | `/api/ground-truth/songs` | `GroundTruthController`, public, paged verified `(artist, title, releaseYear)` triples with no YouTube fields; general rate limit |
| POST | `/api/songs/{songId}/reports` | `SongReportController`, authenticated, reports wrong metadata with message, suggested year, and sources; one report per user per song. A skip in a game files a separate report with `song_reports.reason` set (`SongSkipReason`), which does not count toward that limit |
| POST | `/api/songs/{songId}/confirmations` | `SongReportController`, authenticated, confirms a low-confidence card; one confirmation per user per song |
| GET | `/api/admin/song-reports/queue` | `AdminSongReportController`, admin only (`AdminAccessGuard`), review queue ordered by the 5-tier priority. Each open report has a nullable `reason` (set on DJ skips) and a nullable `reporterId` (null once a guest reporter is deleted) |
| POST | `/api/admin/song-reports/{songId}/resolve` | `AdminSongReportController`, admin only, body `ResolveReportRequest` (`correctedYear` nullable, `verificationStatus` required: `VERIFIED`, `NEEDS_REVIEW`, or `MANUAL_ENTRY`); upholds open reports and applies year and status unconditionally, overriding `VERIFIED` locks |
| POST | `/api/admin/song-reports/{songId}/dismiss` | `AdminSongReportController`, admin only, dismisses open reports without modifying the song |
| POST | `/api/playlists/{playlistId}/reports` | `ContentReportController`, non-guest, body `SubmitContentReportRequest` (`message`, required, up to 1000 characters). The caller must be able to read the playlist and must not own it. A playlist the caller cannot read answers 404 like a missing one. Every report route answers 409 while the caller has an open report on the target or had one dismissed in the last 7 days, and 429 after 20 content reports in 24 hours |
| POST | `/api/users/{userId}/reports` | `ContentReportController`, non-guest. The caller shares a group or playlist with the account, or the account owns a listed public playlist; otherwise 404. Covers username, display names and pictures |
| POST | `/api/groups/{groupId}/chat/messages/{messageId}/reports` | `ContentReportController`, non-guest group members, another member's message only; 404 for a non-member |
| GET | `/api/admin/content-reports/queue` | `AdminContentReportController`, admin only, `page` (default 0) and `size` (default 20, max 50). Returns `AdminContentReportPageDTO` with one `AdminContentReportItemDTO` per target with open reports, oldest first, with the text as reported and no reporter identity |
| POST | `/api/admin/content-reports/{targetType}/{targetId}/resolve` and `/dismiss` | admin only, `targetType` is `PLAYLIST`, `USER` or `CHAT_MESSAGE`; closes the open reports as `UPHELD` or `DISMISSED`, 409 when none are open |
| POST | `/api/admin/content-reports/playlists/{playlistId}/hide` | admin only; sets `playlists.hidden_from_explore`, which removes the playlist from `GET /api/playlists/public` and refuses new saves, and upholds its reports |
| POST | `/api/admin/content-reports/chat-messages/{messageId}/delete` | admin only, needs an open report; deletes the message and sends `{"deletedMessageId": id}` on the group chat topic |
| GET | `/api/admin/takedowns/target` | `AdminTakedownController`, admin only, `targetType` (`PLAYLIST`, `PROFILE_PICTURES` or `SONG`) and `reference` (a numeric id, or the username for pictures). Returns `TakedownTargetDTO` (`targetType`, `targetId`, `label`, `ownerUsername`). 404 for a missing playlist or song, 400 for a username that no single non-guest account has |
| POST | `/api/admin/takedowns` | admin only, body `TakedownRequest` (`targetType`, `targetId`, `reason` up to 300 characters). `PLAYLIST` deletes the playlist with its dependents and keeps its songs in the catalog. `PROFILE_PICTURES` clears the upload and the Google picture address, puts the account's ready-made picture in every membership and player copy, and stops later Google sign-ins from restoring the picture. `SONG` deletes the catalog song, 409 while an active game uses it. Open reports on a playlist or account are upheld, and the takedown writes one audit row with the removed name and the reason |
| GET | `/api/admin/accounts/suspended` | `AdminAccountController`, admin only. Suspended accounts, newest first, as `SuspendedAccountDTO` (`userId`, `username`, `guest`, `suspendedAt`) |
| POST | `/api/admin/accounts/{userId}/suspend` and `/unsuspend` | admin only. Suspend ends every session and socket and upholds the open reports on the account. 409 for the caller's own account, an admin account on suspend, or an account already in that state, 404 for a missing account. A suspended account gets 403 `This account is suspended` from password login, two-factor verification and email verification, 401 or 403 from refresh, 401 from authenticated routes, and `error=account_suspended` from Google sign-in. The `/auth/suspended/*` routes stay open to it |
| GET | `/api/admin/accounts/chat-muted` | `AdminAccountController`, admin only. Accounts with muted chat, by username, as `ChatMutedAccountDTO` (`userId`, `username`, `guest`) |
| POST | `/api/admin/accounts/{userId}/mute-chat` and `/unmute-chat` | admin only. A muted account reads chat and plays, and its chat sends are refused. 409 for an account already in that state, 404 for a missing account. Both are audited |
| GET | `/api/admin/audit` | `AdminAuditController`, admin only (`AdminAccessGuard`), returns `AdminAuditLogPageDTO` (`items`, `page`, `size`, `totalElements`, `totalPages`) of recorded admin write actions newest first. Query params: `page` (>= 0 or 400), `size` (1 to 100, default 50, 400 outside range). Item `AdminAuditLogDTO`: `id`, `actorUserId` (nullable), `actorUsername`, `action` (`AdminAuditAction`), `targetType`, `targetId`, `detail`, `createdAt` |
| GET | `/actuator/health` | `PublicHealthController` on port 8080 (liveness constant 200 without a database query; readiness and `/health` check DB only, a reachable result cached until the next idle boundary, 30 minutes by default, and an unreachable result cached 5 seconds) and Actuator on internal port 8081, unauthenticated |
| GET | `/actuator/prometheus` | Actuator on internal port 8081 only (401 on port 8080), unauthenticated for internal scrapers (Alloy) |

### AI microservice (FastAPI)

Resolved metadata returns ordered `main_artists` and `featured_artists`, verification status, confidence, year, color, nullable sitelinks, and the submitted upload's nullable duration. A verified duplicate sets `canonical_song_id`; a new result leaves it null. Core exposes `canonicalSongId` to link alternate YouTube IDs without creating another `Song`. Duplicate responses carry the submitted upload's duration and must not overwrite the reused song's primary duration.

`POST /api/metadata/song` saves new `VERIFIED` results to the shared catalog before returning, without creating playlist membership. Successful previews stay reusable for 10 minutes in a per-user/per-video memory cache; unverified previews require explicit submission. Playlist confirmation resolves primary and alternate IDs to the existing `Song` before creating a row and reuses only the cached preview, never an AI lookup inside the add-song transaction. Admin imports use the same verification rules as user submissions.

| Method | Path | Notes |
|---|---|---|
| POST | `/metadata/resolve` | Internal only (`X-Internal-Api-Key`), called by core `SongMetadataService`. No per-address limit, because every call comes from core, which limits per user |
| POST | `/metadata/identify` | Internal only (`X-Internal-Api-Key`), fast-tier rate limit (1200 req/min per client address, counted only after the API key check). First pass for one video: YouTube fetch, non-music hard filter, verified-duplicate check, and combined precheck LLM call with content safety. Returns title, artists, and color, a verified duplicate's full answer, or a rejection |
| POST | `/metadata/date-fast` | Internal only (`X-Internal-Api-Key`), fast-tier rate limit. Body `{title, main_artists}`; resolves a provisional year via MusicBrainz or Wikipedia + LLM extraction, whichever frees up first, falling back to the other lane if empty; answers 502 when no year is found and a source or the model failed, and core then runs the full pipeline |
| POST | `/metadata/playlist-video-ids` | Internal only (`X-Internal-Api-Key`), called by core `PlaylistExpansionService`. Body `{playlist_url_or_id}`, crawls YouTube `playlistItems.list` across `nextPageToken`, returns `{video_ids}`. Invalid link/ID returns 400; first-page upstream failure returns 502 |
| POST | `/metadata/video-info` | Internal only (`X-Internal-Api-Key`). Body `{video_ids}`; returns `{videos}` with YouTube title and channel title per ID |
| POST | `/metadata/video-durations` | Internal only (`X-Internal-Api-Key`), fast-tier rate limit. Body `{video_ids}` (1 to 50 IDs); returns `{durations}` mapping ID to seconds or null; 502 on YouTube failure. Called by core `SongDurationRefreshService` |
| GET | `/health` | Unauthenticated |
| GET | `/metrics` | Prometheus scrape format via `prometheus-fastapi-instrumentator`, gated by `X-Internal-Api-Key` |

### AI stage contracts

All six stage endpoints require `X-Internal-Api-Key`. Stage request and response fields use camelCase, except nested or final `MetadataResolveResponse`, which keeps snake_case fields from `/metadata/resolve`. Core workers call these endpoints for queued metadata stages.

| POST path | Request | Successful response |
|---|---|---|
| `/stages/youtube-metadata` | `{youtubeId}` (video ID or link) | `{outcome, video, title, artists, featuredArtists, color, rejectionReason, rejectionDetail, result}`. `video` holds `videoTitle`, `channelTitle`, `durationSeconds`, `categoryId`, `uploadYear` (nullable), and `descriptionYear` (nullable, the original release year that the description itself states, never after the upload year). `outcome` is `IDENTIFIED`, `REJECTED`, or `DUPLICATE`. Identified outcomes set identity fields and leave `result` null; rejected and duplicate outcomes populate `result`. Duplicate checks exclude any song already owning `youtubeId` as primary or alternate ID |
| `/stages/musicbrainz` | `{title, artists, youtubeId?}` | `{candidates, earliestYear}` |
| `/stages/discogs` | `{title, artists, youtubeId?}` | `{candidates, earliestYear}` |
| `/stages/wikidata` | `{title, artists, youtubeId?}` | `{candidates, earliestYear, sitelinksCount}` |
| `/stages/wikipedia` | `{title, artists, youtubeId?}` | `{candidates, earliestYear}`. Candidates contain lead-section extracts; `earliestYear` is null because structured LLM extraction runs during reconciliation |
| `/stages/llm-reconcile` | `{title, artists, featuredArtists?, color, video, musicbrainzCandidates?, discogsCandidates?, wikidataCandidates?, wikipediaCandidates?, sitelinksCount?, youtubeId?}` | Final `MetadataResolveResponse`, including the submitted video's duration. Exact agreement among MusicBrainz, Discogs, and Wikidata returns the locked result without Wikipedia or LLM calls. When no source has a year, proposes `video.descriptionYear`, or else `video.uploadYear`, as low-confidence `NEEDS_REVIEW` |

Source candidates use the same curated fields as `/metadata/resolve`. `earliestYear` is always present and null when no structured year exists. Wikidata `sitelinksCount` stays null if its auxiliary lookup fails. Source requests strip featured-artist suffixes from titles and join main artists with ` & `. Reconciliation preserves Wikipedia-assisted lock and manual-entry paths. Missing candidate lists default to empty; missing sitelinks default to null.

Stage failures return `{stage, provider, providerHint, cause, upstreamStatus, message}`. `provider` is `YOUTUBE`, `MUSICBRAINZ`, `DISCOGS`, `WIKIDATA`, `WIKIPEDIA`, `DEEPINFRA`, `OPENAI`, or null for unattributed internal errors. `providerHint` matches core's `FailureClassifier`: `YOUTUBE_VIDEO_LOOKUP`, `API_KEY_PROVIDER`, or `KEYLESS_PROVIDER`. `upstreamStatus` holds the provider HTTP status or null. Error messages are fixed text without exception traces, keys, or URLs.

| Cause | HTTP status |
|---|---|
| `HTTP_ERROR` | 502, with actual status in `upstreamStatus` |
| `TIMEOUT` | 504 |
| `CONNECTION_ERROR` | 503 |
| `NO_USABLE_METADATA` | 422, for an invalid or missing YouTube video |
| `OTHER` | 500 |

Pace deferrals return 429 with `{stage, retryAfterSeconds, message}` and a `Retry-After` header. A MusicBrainz server that stays busy through every attempt is a deferral too. Delays round up to whole seconds (minimum 1). Slots over 30 seconds away are not reserved, and core reschedules without charging an attempt. Provider rate limits return `HTTP_ERROR` with `upstreamStatus: 429`. `/metadata/resolve` keeps uncapped pace waits and best-effort fallbacks, while stage reconciliation propagates DeepInfra extraction and OpenAI reconciliation failures.

### Correlation id

Both services accept and echo `X-Request-Id` on every request. Core's `CorrelationIdFilter` and AI's `CorrelationIdMiddleware` reuse an incoming ID or generate one, attach it to the active OpenTelemetry span as `request.id`, include it in structured logs, and echo it in the response. Core's `CorrelationIdPropagatingInterceptor` forwards the ID on outgoing `RestClient` calls to AI so one user action stays traceable across both services.

### Bulk import progress and STOMP destinations

`POST /api/bulk-import` reports live per-song progress over a per-user STOMP destination. `SongImportIntake` publishes `BulkImportProgressEvent` (`username`, `youtubeId`, `outcome`: `ALREADY_KNOWN`, `RESOLVED`, or `UNRESOLVED`) for each video as the loop runs. `BulkImportProgressListener` sends each event to `/user/queue/bulk-import-progress` via `SimpMessagingTemplate#convertAndSendToUser`. `WebSocketConfig` registers `/queue` alongside `/topic` as a broker prefix for per-user routing. Admin enqueue returns its batch synchronously; backfill queue pages poll persisted stages, runs, batches, and usage instead.

`clientInboundChannel` runs on a fixed pool (`websocket.inbound.pool-size`, default 16) with a bounded queue (`websocket.inbound.queue-capacity`, default 500) and the `CallerRunsPolicy` rejection policy, so a full queue slows the sending socket and drops no action. `GameActionController` handles STOMP client-to-server destinations for in-session actions. Group chat sends to `/app/groups/{groupId}/chat`. Voice signaling sends to `/app/groups/{groupId}/voice/signal`, relaying WebRTC offers, answers, and ICE candidates to the target member's `/user/queue/groups/{groupId}/voice-signal`. `StompSubscriptionAuthorizationInterceptor` accepts client `SEND` frames only on `/app` and refuses `SEND` frames to `/topic`, `/queue`, or `/user`.

The `/ws` handshake answers 401 without a valid login and 403 for an origin outside `frontend.allowed-origins`. A `SUBSCRIBE` to a group or session of which the caller is no member gets a STOMP `ERROR` frame and the socket closes. An application message for such a group or session changes nothing; game actions answer on the action error queue. One inbound STOMP message holds at most 16384 bytes. A larger message gets an `ERROR` frame or a protocol close. Outbound snapshots can reach about 416 KiB, so clients must accept large messages.

| Destination | Controller | Notes |
|---|---|---|
| `/app/sessions/{sessionId}/preview` | `GameActionController` | Relays live placement preview (`position`, `x`, `y`, `phase`); validated in memory by `PlacementPreviewGate` and rate-limited at 30/sec per player, querying DB only on cache miss |
| `/app/sessions/{sessionId}/place` | `GameActionController` | Locks in a card placement |
| `/app/sessions/{sessionId}/guess` | `GameActionController` | Submits a title/artist guess |
| `/app/sessions/{sessionId}/bet` | `GameActionController` | Places a bet after the active player's guess locks. A spot that another player already holds is refused with a reason on the error queue, and no token is spent |
| `/app/sessions/{sessionId}/skip-betting` | `GameActionController` | Votes to skip the betting window |
| `/app/sessions/{sessionId}/skip-song` | `GameActionController` | The round DJ skips the song. Body `{ reason }`: `BROKEN_LINK`, `NOT_SUITABLE`, or `SONG_WAS_LEAKED` |
| `/app/sessions/{sessionId}/song/signal` | `SongSignalingController` | Relays WebRTC offer, answer, or ICE candidate between two session players for DJ song audio; delivers to target at `/user/queue/sessions/{sessionId}/song-signal`; requires both sender and target in the session |

The song signal relay isolates DJ song peer connections from the group voice mesh by targeting a single session player after validating both sender and target.

Group and game presence count sockets per user. `PresenceEventListener` registers a STOMP session in `PresenceRegistry` when it subscribes to `/topic/groups/{groupId}/membership`, or when a player of the game session subscribes to its round topic. The two scopes are counted apart. The user is marked away only when the last socket of that scope closes. `GroupService` and `GameSessionService` check the open sockets again while holding the group or session row lock, and `GroupService` rewrites `Member.connected` under that lock. A write that keeps the stored value publishes no `MEMBER_CONNECTION_CHANGED` event.

Realtime events carry full snapshots, and clients write them into the TanStack Query cache without a request. REST serves the first load and the refetch after a connect or reconnect.

- Group events on `/topic/groups/{groupId}/membership`, `settings`, and `voice` carry `{ type, group }`, where `group` is the full `GroupDetailDTO`. `useGroupRealtime` writes it into the group query and the active membership query. The playlist flag `ownedByCurrentUser` in a snapshot belongs to the user who caused the change, so the client keeps its own cached value. A snapshot that no longer lists the current user (removal) triggers a refetch of both queries instead, and the server then answers with 403 or 404.
- Chat events on `/topic/groups/{groupId}/chat` carry one `ChatMessageDTO`. The client puts it at the front of the cached chat history, drops a duplicate id, and keeps at most 50 messages, the page size of `GET /api/groups/{groupId}/chat/messages`. A history that was never loaded stays unloaded.
- A skip publishes `SONG_SKIPPED` on the session round topic. `payload` is the replacement `RoundDTO`, which has a new round id, and neither part names the skipped song. The skip deletes the old round with its bets, guesses, and betting skips, returns bet tokens, and takes back guess rewards. `GameSessionDTO.skipsRemaining` starts at 3 (`GameSession.MAX_SKIPS_PER_GAME`, counted in `game_sessions.skips_used`).
- Session events on `/topic/sessions/{sessionId}/round` carry `{ type, sessionId, payload, session }`. `payload` is the changed part (`RoundDTO` for round events), and `session` is the full `GameSessionDTO` built by the same `SessionMapper` as `GET /api/sessions/{id}`, so reveal-only fields stay null until the reveal. `session` is null for `PLACEMENT_PREVIEW` and `GUESS_CORRECT`, which change no session state, and for `SESSION_ENDED` on `/topic/sessions/{sessionId}/ended`. `useGameSessionRealtime` writes `session` into the session query. The per-player guess state refetches once when the round changes and takes later updates from the private guess result. The DJ link-out refetches when the round or the DJ changes, only while the round is not revealed, and only when the cached link-out belongs to another round. The session page shows a link-out only when its `roundId` is the current round, and keeps every timeline card of the active player until the timeline holds the scored card (same title, artist, and year at `placedPosition`).
- A snapshot write cancels any request for the same query that started earlier, so a late response cannot overwrite newer data.

React Query retries network and 5xx failures up to three times and never retries a 4xx answer. The lobby and session pages keep cached content when a background refetch fails with a transient error. They show the unavailable or access error only with no data or on 403 and 404, and a first load error that is not 404 shows a load error with a retry instead of the ended screen.

On STOMP connect or reconnect, client hooks refetch queries that may have changed offline, and a refetch that is already in flight is reused. `useGameSessionRealtime` refetches session state, guess state, and completed results, then refetches the current round link-out only when the answered session shows an unrevealed round whose link-out is not cached. `useGroupRealtime` refetches the group and active membership, and marks the chat history stale. If a player was removed offline, refetching displays the group-unavailable state. If a session completed offline, refetching redirects to results.

Client transport rules:

- `createRealtimeTransport` in `frontend/lib/realtime-transport.ts` is the only code that creates a STOMP client. A transport restores its registered subscriptions on every connect, then runs its connect listeners, then its resync listeners.
- The first connection attempt of a transport sends no refresh. A later attempt runs `refreshLoginOnce` in `beforeConnect` and waits at most 4 seconds for it. It skips the refresh when the login was renewed in the last 10 minutes (`frontend/lib/login-freshness.ts`) and the attempt before did not fail. `refreshLoginOnce` in `frontend/lib/axios-instance.ts` sends one `POST /auth/refresh` for all callers that ask at the same time, including the request interceptor. A failed refresh never stops the reconnect. A refresh that the server rejects with 401 or 403 also runs the resync listeners, so the request layer sends the player to the login page.
- The first reconnect waits a random 300 to 500 ms. Delays double on each failed attempt and stop at a random 25 to 30 seconds. A successful connect resets the delay. A connection attempt that takes longer than 5 seconds counts as failed.
- `visibilitychange`, `online`, and `pageshow` from the back and forward cache start a recovery. A socket that is down connects at once with a fresh delay. A socket that looks open gets one subscription to `/app/connection-check`, and `ConnectionCheckController` answers it. With no answer in 2 seconds the client drops the socket and connects again. Events that arrive during an attempt or a check start nothing new.
- `frontend/lib/realtime-payloads.ts` holds a zod schema for every STOMP message, mesh signal, and stored import state the web app parses. A schema checks the fields the app reads, accepts `null` for absent values, and keeps all other fields. The app logs a warning and ignores a message that fails.
- Resync listeners run on every connect and whenever the page becomes visible. `useGroupRealtime` refetches the group, the active membership, and the chat history. `useGameSessionRealtime` refetches session and guess state, and the link-out under the rule above. `useVoiceMesh` re-reads the voice members.
- `watchRoundDeadline` (`frontend/lib/round-deadline-fallback.ts`) refetches the session when the stored phase deadline plus 3 seconds passes and no snapshot replaced the cached session. It retries every 5 seconds, up to 5 times for one phase, and waits while the game is paused.
- `useGameSessionRealtime` keeps the last placement preview with the round id it belongs to. A preview sent before the socket opened goes out again on connect when the cached round is still the same. Its action publishers (`previewPlacement`, `placeCard`, `submitGuess`, `placeBet`, `skipBetting`) are memoized with `useCallback` so they keep identity across renders.
- `useAudioLevels` writes band levels into a stable subscriber source with no React state, and the analyser loop notifies subscribers each animation frame. `SoundBars` accepts fixed levels or a live level source, subscribes to the source in an effect, and draws directly on its canvas without a React re-render. It redraws on resize, `ResizeObserver`, and reduced-motion changes, and unsubscribes on unmount.
- `RealtimeReconnectBanner` in the app layout, `ReconnectNote` under the round title of a game and the Reconnecting label of the TV show after a socket has stayed down for 2 seconds (`useLastingDrop`).
- `createPeerAudioMesh` runs the signaling socket and the peer connections of `useVoiceMesh` and `useSongMesh`. The hooks pass an adapter for the signal destinations, the outgoing track, the bitrate cap, the SDP changes, and the handling of remote tracks. The mesh sends no offer and answers no offer until the relay credentials query has succeeded or failed. A failed query falls back to a direct connection. Disposing the mesh detaches the sender tracks, closes every peer and remote audio element, and deactivates the socket.

All callers of `useGroupRealtime` for one group share one socket. The socket stays open for 5 seconds after the last caller unmounts, so a move from the lobby to the audio check or the game reuses it. A page that has no group data yet (the loading state) passes `isEnabled = false` and opens no socket.

## Entity model

Private guess results on `/user/queue/sessions/{sessionId}/guess-result` include `roundId`, `artistCorrect`, `titleCorrect`, `tokenAwarded`, and current `state`. `tokenAwarded` is true only when that submission grants a new token, while `state.tokenEarned` stays true for later submissions in the same turn. The frontend triggers award feedback from `tokenAwarded`. Rejected player actions (`place`, `guess`, `bet`, `skip-betting`, `skip-song`) send `GameActionErrorDTO` (`action`, `message`) privately on `/user/queue/sessions/{sessionId}/action-error`. `GameActionController` catches expected refusals and sends their message, and sends a generic retry message for an unexpected runtime failure. Preview actions send no action error.

Voice peer connections open a reliable ordered `voice-status` data channel carrying `isMuted`, `isDeafened`, and `isSpeaking`. Sender identity comes from the peer connection. Clients send current status when the channel opens and clear it when the peer closes. `isSpeaking` measures microphone audio only.

### Current (JPA entities, core service)

Core JPA entities: `User`, `Playlist`, `PlaylistMembership`, `PlaylistBan`, `SavedPlaylist`, `Song`, `SongArtist`, `RefreshToken`, `EmailVerificationToken`, `PasswordResetToken`, `TwoFactorBackupCode`, `Group`, `Member`, `GameSession`, `Player`, `Round`, `Guess`, `Bet`, `ChatMessage`, `AlternateYoutubeId`, `PendingImport`, `SongReport`, `SongConfirmation`, `PlaylistImportJob`, and `PlaylistImportJobItem`. `Bet` (`round`, `player`, `position`, `placedAt`) records one accepted bet against the active player's timeline; unique constraints on `bets` allow multiple bets per round on distinct gaps. The core catalog and auth entities appear below; game, group, and chat entities match the shapes in [ARCHITECTURE.md](ARCHITECTURE.md).

```
User
  ├── id, username, email, password, imageUrl
  ├── avatarImage (nullable byte[], mapped by UserPicture, not by User; square JPEG up to 512px via
  │     PUT /api/users/me/avatar; distinct from imageUrl, which stores an OAuth provider picture URL)
  ├── uploadedPictureVersion (computed, md5 of avatar_image; no column)
  ├── pictureSource (READY_MADE by default | UPLOADED | PROVIDER)
  ├── readyMadePicture (one of the 20 ids in ReadyMadePictures, random for a new account)
  ├── authProvider, authProviderId
  ├── emailVerified (default false; true on Google OAuth2 signup)
  ├── totpSecret (nullable, encrypted, never returned in DTOs)
  ├── twoFactorEnabled (default false)
  ├── tokenVersion (default 0; raised to end every access token of the user)
  └── role (USER, TEST, ADMIN)

EmailVerificationToken
  ├── id, token (hashed, unique), expiresAt
  └── user: User  (@OneToOne; new requests replace previous row)

PasswordResetToken
  ├── id, token (hashed, unique), expiresAt, used (default false)
  └── user: User  (@OneToOne; new requests replace previous row)

TwoFactorBackupCode
  ├── id, codeHash (hashed like a password), used (default false)
  └── user: User  (@ManyToOne; ten rows created on /auth/2fa/confirm)

Playlist
  ├── id, name, color, inviteCode (unique, immutable)
  ├── coverImage (nullable byte[], pixelized PNG via PUT /api/playlists/{playlistId}/cover,
  │     owner only; playlists without one display the song-thumbnail mosaic)
  ├── isPublic (default false; owner only can publish/unpublish; public playlists satisfy
  │     requireRead for any authenticated user without membership)
  ├── owner: User  (@ManyToOne, creator; only the owner can rename, recolor, delete, or manage members)
  ├── songs: List<Song>  (@ManyToMany, owning side via song_playlists; unlinking never deletes a Song.
  │     song_playlists.added_by names the account that put the song into the playlist and is null after
  │     that account is deleted. Songs are linked with PlaylistRepository.linkSongs, because a change of
  │     this collection rewrites every row of the playlist and loses the names)
  └── memberships: List<PlaylistMembership>  (@OneToMany, cascade ALL, orphanRemoval)

PlaylistMembership
  ├── id, canRead, canWrite, canDelete  (independently revocable; owner holds all three implicitly)
  ├── displayName, avatarUrl  (per-playlist identity, initialized from account on join)
  ├── joinedAt
  ├── playlist: Playlist  (@ManyToOne, owns FK)
  └── user: User  (@ManyToOne)

PlaylistBan
  ├── id, bannedAt
  ├── playlist: Playlist  (@ManyToOne)
  └── user: User  (@ManyToOne; blocks future invite joins independently of PlaylistMembership)

SavedPlaylist
  ├── id, savedAt
  ├── user: User  (@ManyToOne)
  └── playlist: Playlist  (@ManyToOne; unique on (user, playlist); library bookmark granting no
        read/write/delete access or per-playlist identity; only public non-owned playlists can be saved)

Song
  ├── id, title, releaseYear, youtubeId, color  (single color replacing gradient pair; releaseYear 0
  │     means no known year, responses send it as null, and such a song never enters a game)
  ├── wikidataSitelinksCount (nullable int, popularity signal for difficulty generation)
  ├── artists: List<SongArtist>  (@OneToMany, ordered by displayOrder; pipeline stores MAIN
  │     artists before FEATURED; manual text maps to one MAIN row)
  ├── genre  (nullable compatibility field; not populated)
  ├── country
  ├── verificationStatus (UNVERIFIED default, VERIFIED, NEEDS_REVIEW, MANUAL_ENTRY)
  ├── confidence (nullable, set by metadata pipeline)
  ├── proposedReleaseYear, proposedAt (nullable, different year from pipeline rerun on verified song,
  │     or a year read from the video when the song already has one;
  │     releaseYear stays locked until an admin accepts or dismisses)
  ├── normalizedKey (nullable, indexed, non-unique; normalized first main artist and title used by
  │     completion guard to detect duplicates)
  ├── durationSeconds, durationFetchedAt (nullable, official upload duration and fetch timestamp)
  ├── metadataRaw (nullable compatibility field; not populated)
  ├── playlists: Set<Playlist>  (@ManyToMany, mappedBy "songs"; songs exist independently of
  │     playlists and can belong to zero or many playlists, see DECISIONS.md)
  ├── addedBy: User  (@ManyToOne, nullable; the account that first brought the song into the catalog, null for
  │     a seeded song; set null on account deletion)
  └── createdAt (nullable timestamptz, set on persist; legacy songs take oldest pending_imports row
        or stay null)

SongArtist
  ├── id, name, role (MAIN/FEATURED), displayOrder
  └── song: Song  (@ManyToOne, owns FK back to Song)

RefreshToken
  ├── id, token (unique, hashed)
  ├── user: User  (@ManyToOne; one row per renewal still open, at most
  │     jwt.max-refresh-tokens-per-user devices, oldest removed first)
  ├── rememberMe (default false, controls cookie expiry length)
  ├── createdAt (set on persist, orders the rows for the cap)
  ├── deviceId (shared by every renewal of one login)
  └── expiresAt (shortened to the reuse grace window once a newer token of the device is used)
```

`Group` also stores `joinCode` (unique 4-letter code), `playMode` (`ROOM` or `REMOTE`, default `ROOM`), and nullable `fixedDjMemberId` (when `djMode` is `FIXED`, unset falls back to earliest-joined member; settings updates store it only when `djMode` is `FIXED`). Nullable `tvMemberId` (`tv_member_id`, no foreign key) is the member that shows a room game on a TV. `Group.playingMembers()` leaves that member out, and the capacity, the start of a game, the card range and the invite preview use it. Leaving or removal clears the value. `GroupDetailDTO` carries `tvMemberId`. `GameSession` stores the group's play mode in `playMode`. See [ARCHITECTURE.md](ARCHITECTURE.md) for the rest of `Group`.

```
PlaylistImportJob
  ├── id (UUID string), playlistId, submittedByUsername, status, createdAt, completedAt
  └── items: List<PlaylistImportJobItem>  (@OneToMany, cascade ALL; one row per video ID)

PlaylistImportJobItem
  ├── id, youtubeId, status, songId (nullable until resolved)
  └── job: PlaylistImportJob  (@ManyToOne, owns FK)
```

`PlaylistImportJob` tracks background playlist YouTube imports so users can browse while items resolve; the playlist view renders active items greyed out. Items move from `PENDING` through `IDENTIFYING` and `DATING` (fast-tier stages) to `RESOLVED`, `ALREADY_KNOWN`, or `UNRESOLVED`. Resolved songs join the playlist immediately.

Schema changes run through Flyway migrations in `backend/src/main/resources/db/migration/`, with Hibernate `ddl-auto` set to `validate`. Additional core tables and columns include:

- `Playlist.description` and temporary `PlaylistImportJobItem` video-info fields (`videoTitle`, `channelTitle`).
- Case-insensitive unique constraints on user email and username, plus a pending email change token column.
- `game_session_song_queue`, written once at session start, and `game_sessions.next_queue_position`, the index of the next unplayed row (`V63`). A null index marks a session stored without it, whose queue holds only unplayed songs and is consumed from the front.
- `members.audio_check_status` (not null, default `NOT_SHARED`), nullable `players.audio_status`, nullable `game_sessions.paused_at`, and `groups.play_mode` plus `game_sessions.play_mode` (`V69`, not null, default `REMOTE`; `V70` sets the `groups.play_mode` default to `ROOM`).
- Accepted two-factor time steps and login failures, betting skips, placement deadlines, session results, import quota usage, removed group users, full-pass round numbers, and pending-import origins with provisional and patient years.
- `admin_audit_log` (`V67`), one row per admin write action, removed after 2 years: `actor_user_id` (null on account deletion), `actor_username`, `action`, `target_type`, `target_id`, `detail`, `created_at`, indexed by `created_at` descending.
- Foreign key cascades for user tokens, user deletions, and playlist ban deletions.

### Prepared difficulty and retained history

These tables are read through JDBC and described in Game history and difficulty data below:

- `SongDifficulty`: prepared core scores in `song_difficulty`. Background calculation uses durable analytics aggregates. The compatibility preview route still supports the temporary round selector, while lobby Start reads prepared scores.

### Analytics store

Core starts when this database is unreachable. `AnalyticsSchemaMigrator` migrates the schema at startup if it can connect. If not, it retries every `analytics.migration.retry-interval` (default 1 minute) until one migration succeeds. A migration that fails on a reachable database at startup stops core. While the database is down, event writes, research delivery and difficulty refresh fail without stopping core, and research observations wait in the core queue. Account deletion and personal data export fail until the database returns, because both need its records.

A separate database from the transactional core database, not JPA-mapped, with its own Flyway history under `db/analytics-migration` and its own `DataSource`/`JdbcTemplate` in `AnalyticsDataSourceConfig` (`org.dariusturcu.backend.analytics`). `analytics_events` stores usage events:

```
analytics_events
  ├── id (bigserial)
  ├── event_type (text, matches AnalyticsEventType enum names)
  ├── occurred_at (timestamptz, defaults to insertion time)
  └── payload (jsonb, details of the event)
```

`AnalyticsEventType` values: `GAME_SESSION_STARTED`, `GAME_SESSION_ENDED`, `LOGIN`, `PLAYLIST_CREATED`, `SONG_SUBMITTED`, `RATE_LIMIT_EXCEEDED`, `REPORT_SUBMITTED`, and `FAILED_LOGIN_ATTEMPT`, each with a matching payload record. Five types are written: started games, ended games, sign-ins, failed sign-ins and new playlists. They name no account and no guest. An ended game stores only `interrupted` (true or false), and the others have an empty payload. The code that starts a game, signs a person in or creates a playlist publishes a `UsageEvent` (`SignInFailed` for a refused password, `GameCompleted` for an ended game). `UsageEventListener` writes it after the commit on its own thread with `AnalyticsEventRecorder.recordEvent(AnalyticsEventType, Object)`. At most 1,000 events wait. When the store is down or the queue is full, the event is lost with a warning and the game goes on. A renewed token is not a sign-in. Nothing writes the other three types, and abuse visibility stays in the log. `AnalyticsEventErasureService` deletes every event naming a deleted account on `AccountHistoryDeleted`. `AnalyticsRetentionService.purgeExpiredEvents()` (scheduled daily by `AnalyticsRetentionSweeper`) deletes events older than `analytics.retention.days` (default 365).

### Data retention and sweepers

Sweepers (`AccountRetentionSweeper`, `TokenRetentionSweeper`, `PipelineRetentionSweeper`, `ContentReportRetentionSweeper`, `SongReportRetentionSweeper`, `AdminAuditRetentionSweeper`, `AnalyticsRetentionSweeper`, `GroupExpirySweeper`, `VoicePresenceSweeper`) and their schedules and defaults appear in [ARCHITECTURE.md](ARCHITECTURE.md).

## State diagrams

### Song verification status

```mermaid
stateDiagram-v2
    [*] --> UNVERIFIED: song submitted
    UNVERIFIED --> VERIFIED: structured sources agree or Wikipedia corroborates a lock
    UNVERIFIED --> NEEDS_REVIEW: sources disagree, Wikipedia + four-source reconciliation runs
    UNVERIFIED --> MANUAL_ENTRY: no source, including Wikipedia, has any data
    NEEDS_REVIEW --> VERIFIED: patient recheck establishes a source lock or admin resolves a report
    VERIFIED --> VERIFIED: locked against every path except an admin resolving a report
    VERIFIED --> NEEDS_REVIEW: an admin resolves a report and chooses this status instead
    VERIFIED --> MANUAL_ENTRY: an admin resolves a report and chooses this status instead
```

`VERIFIED` locks the year against all automatic and ordinary manual edits. Only an admin resolving open reports via `POST /api/admin/song-reports/{songId}/resolve` can override a `VERIFIED` song's year and status (see [DECISIONS.md](DECISIONS.md)). Upholding a report without changing fields leaves a locked year untouched. `MANUAL_ENTRY` is the lowest-confidence tier, separate from `NEEDS_REVIEW`.

Exact agreement across MusicBrainz, Discogs, and Wikidata skips Wikipedia and reconciliation after the precheck. The Wikipedia-assisted lock picks the earliest year reported by at least two sources among MusicBrainz, Discogs, Wikidata track date, and Wikipedia extraction; Wikidata album date votes only when it equals MusicBrainz's year, because it reflects the album's original edition. Remaining evidence goes to reconciliation as `NEEDS_REVIEW`. When no source has a year, `video.descriptionYear` from `youtube-metadata`, or else `video.uploadYear`, becomes a low-confidence `NEEDS_REVIEW` year (`source` `youtube-description-year` or `youtube-upload-year`). `/metadata/resolve` follows the same rule. Without either, status is `MANUAL_ENTRY`. Core keeps such a year only as `proposedReleaseYear` when the song already has a year. `ai/benchmark` records source answers for songs with known years, and `tests/metadata/test_year_benchmark.py` replays the lock over them. Catalog persistence protects existing verified years and artist lists while allowing official duration refreshes from the primary upload.

### Group and game session lifecycle

```mermaid
stateDiagram-v2
    [*] --> Lobby: group created, creator becomes admin
    Lobby --> Lobby: member joins/leaves, admin changes settings
    Lobby --> Deleted: 30 minutes pass with no game session started
    Lobby --> AudioCheck: admin presses Start game in remote mode (OPEN to AUDIO_CHECK)
    Lobby --> InSession: admin presses Start game in room mode (OPEN to LOCKED)
    AudioCheck --> AudioCheck: member joins/leaves or reports a share, host switches to a fixed DJ
    AudioCheck --> Lobby: host goes back to the lobby
    AudioCheck --> InSession: every required share passed and the host starts, group locks to new members
    AudioCheck --> Deleted: 30 minutes pass after the check opened
    InSession --> Lobby: session ends normally (results exported) or is abandoned (10 minutes, zero connected players, no export)
    Lobby --> Deleted: 30 minutes pass with no next session started
    Deleted --> [*]
```

A remote group cycles through `Lobby` → `AudioCheck` → `InSession` → `Lobby`, and a room group cycles through `Lobby` → `InSession` → `Lobby`, any number of times before deletion. A room start checks admission capacity, the admin, 2 connected members, and enough songs, then locks the group and broadcasts `GAME_SESSION_STARTED` with no `AUDIO_CHECK` state.

`GroupStatus` is `OPEN`, `AUDIO_CHECK`, or `LOCKED`. During `AUDIO_CHECK`:

- `GroupDetailDTO.audioCheck` exposes `requiredMemberIds`, `readyCount`, `canStart`, and `nobodyCanShare` from `AudioCheckRules`.
- `MemberDTO.audioCheckStatus` returns the stored status, or `CANNOT_SHARE` if the member's browser cannot share audio.
- Required members are all connected members in rotating mode, or the resolved fixed DJ (the stored fixed DJ if connected, otherwise the earliest-joined connected member) in fixed mode.
- Members can still join or be removed, while settings changes return an error.
- `GroupEventType` emits `AUDIO_CHECK_STARTED`, `AUDIO_CHECK_UPDATED`, and `AUDIO_CHECK_CANCELLED` on the membership topic.
- Starting the session copies `OK` member statuses and their `audioCaptureId` values to `Player.audioStatus` and `Player.audioCaptureId`, and leaves other statuses and capture IDs null.

During `InSession`, `GameSessionDTO` includes `playMode`, `pausedAt`, `audioRequiredPlayerIds`, `pausedForPlayerIds` from `SessionAudioRules`, `difficultyTier` (null for a playlist game), and `PlayerDTO` includes `audioStatus`:

- Required sharers are remaining players who can DJ in rotating mode, or the fixed DJ in fixed mode. Any required sharer with a non-null status other than `OK` pauses the session.
- A room session starts with `DjMode.ROTATING`, every player `canDj = false`, and null audio status and capture IDs. `SessionAudioRules` returns no required or blocking sharers, so audio status changes and disconnect grace periods never pause the game. Each round still stores a `djPlayer` id, and that player holds the DJ role: `buildSessionBoardModel` marks the round DJ `isDj` in room mode too, so the DJ phone shows the link-out and no place, guess, bet, or Lock in controls. The DJ never bets, so `eligibleBettors` keeps excluding the round DJ. Room mode shows no audio share, so the DJ only opens the song and plays it out loud.
- `AudioCheckStatusRequest.captureId` records which browser capture owns a share. When an owner is recorded, the server ignores `NOT_SHARED` reports without a matching `captureId`, ignores non-owning `FAILED` reports while `OK`, and ignores delayed `TESTING` reports for an already-`OK` capture. On the frontend, tabs report `NOT_SHARED` only after holding and losing capture, send a `keepalive` `NOT_SHARED` request on `pagehide`, and retry retryable failures (such as HTTP 429) on `OK` reports with backoff until the server leaves `TESTING`.
- While `pausedAt` is set, the deadline dispatcher reads no round transitions, placing, betting, and skipping return 409, and restart recovery leaves round deadlines unchanged. On resume, the active phase receives a full deadline from the resume timestamp. A disconnected active player's `disconnectedAt` moves to the resume timestamp, which restarts the 90-second turn timeout.
- The `DeadlineDispatcher` reads every round deadline from the database (`placementEndsAt`, `lockedInAt` plus 4 seconds, `bettingWindowEndsAt`, `scoredAt` plus 6 seconds, `disconnectedAt` plus 90 seconds for a mid-turn active-player disconnect, turn start plus 90 seconds for an active player already disconnected, `disconnectedAt` plus 10 seconds for a required sharer, `zeroConnectedSince` plus 10 minutes). It reruns a transition that failed after `game.deadlines.retry-interval-millis` (default 2000) until it commits. A skipped turn timeout discards the placement and leaves the player status unchanged. An explicit leave keeps a locked placement so the round resolves and scores normally.
- Each transition exits without effect if the stored stamp it was read with changed: `lockedInAt`, `bettingWindowEndsAt`, `scoredAt`, the player's `disconnectedAt`, or `zeroConnectedSince` for auto-abandon. A drop followed by a reconnect and a later drop therefore cannot end the session before 10 minutes pass since the last drop.
- Every state-changing request, socket event, or dispatcher transition acquires the `game_sessions` row lock (`GameSessionRepository.lockById`) so transitions run sequentially and each round reveals and scores once.
- When a required DJ's socket disconnects, the server waits a 10-second reload grace period before setting their status to `NOT_SHARED` and pausing; reconnecting within the grace period cancels the pause.
- `SessionEventType` emits `AUDIO_STATUS_CHANGED`, `SESSION_PAUSED`, and `SESSION_RESUMED`, each carrying the current `RoundDTO`.
- When a fixed DJ leaves, `fixedDjPlayerId` passes to a remaining eligible player who is not the active player, preferring an `OK` share; a replacement without `OK` gets `NOT_SHARED` and pauses the session.
- `players.held_fixed_dj` marks every player who held the fixed DJ role. Results and game history leave out a marked player who never had a turn.
- When a session ends, `GuestService.removeDepartedGuestsOfGroup` deletes the guests who left or were removed during it. The other guests keep their guest record, member slot and restore token for the next game. `removeGuestsOfGroup` deletes every guest when the group expires.
- `frontend/proxy.ts` lets `/groups/{id}` and `/sessions/{id}` pages through without the `session_hint` cookie. A guest whose browser lost its cookies still has the restore token in browser storage, which the proxy cannot read. The page restores the seat, or sends a visitor without a seat to `/login`.
- `GameSession` rows are deleted when the session ends or is abandoned, while compact participant-only history survives both outcomes. The latest normal completion also stays available as the group results export.

`GameSessionService` exposes the session operations to controllers and the deadline dispatcher and delegates each call to a focused service. `GameSessionStore` holds the shared row locking and event publication, `PlayModePolicy` (implemented by `RemotePlayModePolicy`) controls required audio shares and pause rules, and `GroupSessionStateService` owns the group-side audio-check start, direct room start, and session-ended transitions. `SessionAudioRules` returns no sharers for room sessions. `GroupService` starts sessions through `SessionStartService`.

### Retained import history

`pending_imports` retains import history, including origins, timestamps, provisional years, patient years, and failures. Admin work and user rechecks create pipeline runs and write no row here. Stage completion records the saved year of a recheck in `pipeline_runs.patient_year`. Before retention purges finished recheck runs, it copies them here; a cancelled run is stored as `FAILED` with the reason `Run cancelled`.

### Admin song catalog row

`CatalogSongRules` defines `/api/admin/songs` row fields; the list SQL query repeats the status rule for filtering and counts:

- Status: songs with an active pipeline run for their YouTube ID show `PROCESSING` before `PENDING` (`IN_PROGRESS` before `IN_QUEUE`). Otherwise, a latest failed run sets `ERROR`; else `VERIFIED` stays `VERIFIED` and `NEEDS_REVIEW`, `UNVERIFIED`, and `MANUAL_ENTRY` map to `NEEDS_REVIEW`. Pipeline runs without a song map to `PROCESSING`, `IN_QUEUE`, or `ERROR`.
- Pipeline runs without a song: only non-cancelled `ADMIN_SEED` runs in `PENDING`, `PROCESSING`, or `FAILED` whose YouTube ID has no song, one row per ID (preferring processing, then pending, then newest failed). `createdAt` takes the oldest of those runs. Recheck runs always belong to a saved song and never appear alone.
- Pipeline: `FAST` while a recheck row (`FAST_TIER_RECHECK` or `USER_ADD_RECHECK`) is not `DONE`; `FULL` when the latest run is `ADMIN_SEED` or `ADMIN_RECHECK` or a recheck row is `DONE`; `LEGACY` when no pipeline run or `pending_imports` row exists; `UNKNOWN` when queue evidence exists without deciding the pipeline.
- Added by: `USER` with username when the song has an account; `ADMIN_SEED` with null username when an admin seed run exists for the YouTube ID; `LEGACY` when no pipeline run, `pending_imports` row, or account exists; `UNKNOWN` when queue evidence exists without naming an adder. `ADMIN_RECHECK` runs never count as added-by evidence, so rerun legacy songs keep `LEGACY`. Runs without a song are always `ADMIN_SEED`.

The core database enables `pg_trgm` with trigram GIN indexes `songs_title_trgm_idx` and `song_artists_name_trgm_idx` for substring search, plus `songs_youtube_id_idx`, `pending_imports_youtube_id_idx`, and `songs_created_at_idx`.

The join lookups behind playlist and session reads use `song_artists_song_id_idx` on `song_artists(song_id)` and `song_playlists_playlist_id_idx` on `song_playlists(playlist_id)`. `song_playlists` already has its primary key on `(song_id, playlist_id)`, which serves lookups by song. Hibernate runs with `hibernate.default_batch_fetch_size=100`, so lazy collections and proxies load up to 100 ids per statement. A late session read (5 players, 75 timeline cards) runs about 10 statements and a 500 song playlist read about 8; `SessionPlaylistReadQueryCountIntegrationTest` pins both.

Lists of playlists (own, saved, public, group, and invite preview) read song counts with one grouped count query and cover previews (the first 4 songs by id) with one window query, so they load no songs. Removing a song from a playlist deletes its one `song_playlists` row. Hibernate batches writes with `hibernate.jdbc.batch_size=50`, `order_inserts`, and `order_updates`; inserts of `IDENTITY` entities stay unbatched. One turn from placement to the next round runs the same number of statements for a 20 song pool and a 500 song pool. `ListLoadingIntegrationTest` pins these.

## Game history and difficulty data

Core owns both migration histories. Core stores game history, prepared difficulty, research identity mapping, and the delivery queue. Analytics stores observations, anonymous aggregates, retry deduplication, and deleted-identity tombstones. Game history commits a summary before temporary session rows are purged. Group results exports still retain only the latest completed game per group.

| Database | Entity | Fields |
| --- | --- | --- |
| Core | GameSummary | id, sourceSessionId (unique), groupName snapshot, startedAt, endedAt, mode, difficultyTier (null for Custom), winTargetCards, participantCount, turnsPlayed, endingReason, rulesVersion |
| Core | GameParticipantSummary | id, gameSummaryId, userId (nullable after deletion), displayName snapshot, participationStatus, finalCardCount, cardRank, artistRank, titleRank, isWinner, placementAttempts, correctPlacements, titleAttempts, correctTitles, artistAttempts, correctArtists, betsPlaced, betsWon |
| Core | SongDifficulty | songId, score, tier, placementSampleCount, calculationVersion, calculatedAt, samplingKey |
| Analytics | SongPlayObservation | eventId (unique), occurredAt, songId, researchPlayerId, gameCorrelationId, placementOutcome, timelineCardCount, validInsertionSlotCount, titleAttempted, titleCorrect, artistAttempts, correctArtists, requestedDifficultyTier (null for Custom), rulesVersion |
| Analytics | SongDifficultyAggregate | songId, rulesVersion, timelineSizeBand, placementAttempts, correctPlacements, titleAttempts, correctTitles, artistAttempts, correctArtists, updatedAt |

Game summaries exclude song lists, final timelines, raw guesses, chat, and voice. Only original participants can read them, including departed players and after group expiry. Ties remain ties, and interrupted games never count as wins. Duration comes from timestamps, and user-visible totals come from core history. A guest's entry stores the name with no `userId`. Account deletion clears account links and names from shared summaries, removes research identity, and deletes summaries once no linked participant remains. History has no age expiry while a participant account exists.

Raw analytics events and observations expire after 365 days. Anonymous song aggregates survive expiry and hold no player identity. Observation delivery and aggregation are retry-safe; skipped turns do not count as incorrect attempts. Pseudonymous research identities remain account-linked data and follow deletion rules. Core commits scored-turn observations with gameplay before purging temporary rows. A worker delivers up to 50 observations every 30 seconds; analytics commits the observation, deduplication key, and aggregate together before core acknowledges delivery. Expired queued observations are pruned even if analytics is unavailable. Account deletion removes the core identity mapping and queues analytics anonymization; tombstones also anonymize late deliveries.

Difficulty calculation runs every 6 hours and publishes prepared scores to core, using the popularity proxy for cold starts. Session starts select from the tier and sampling-key index using a random pivot, taking the requested tier first, then widening to other prepared tiers, then to in-scope verified songs without prepared rows, while keeping the last successful scores if analytics fails. Confirm stores only the selected tier. Start builds a session song list sized `connectedPlayers * winTargetCards * 3`, deduped by normalized primary artist and title and shuffled, without saving it as a playlist or showing it for review. International eligibility keeps the verified-status and 5-sitelink rules. If the catalog remains short after widening, Start returns an error stating available and needed song counts. Personalized ML training is deferred.

Playlist invites are 8 uppercase letters with collision checks (older rows may keep earlier formats). Group join codes are 4 uppercase letters. All three print modes accept `A4`, `LETTER`, `LEGAL`, `A3`, `A5`, and `TABLOID`. Shared-song metadata editing is restricted to `UNVERIFIED` and `MANUAL_ENTRY` songs and requires write access to every containing playlist.

Transport turns and full-pass rounds are separate: `RoundDTO.turnNumber` increments each player turn, while `roundNumber` increments after a full pass. `RoundDTO` carries placement, countdown, betting, and reveal deadlines, `serverTime`, accepted bets, eligible skip-voter IDs, and reveal-only artist, title, year, color, and `placementCorrect`. `placementCorrect` is null in the `GUESS_LOCKED` event, in the betting window, and in `GET /api/sessions/{id}` until the round is `REVEALED` or `SCORED`. Clients compute clock offset from `serverTime` and count deadlines against the corrected clock so browsers with skewed system clocks show accurate countdowns. Live drag previews (`PLACEMENT_PREVIEW` on the round topic) send card phase (`IDLE`, `DRAGGING`, `DROPPED`), hovered gap, and position fractions. `PlacementPreviewGate` caches active player and timeline size in memory from committed round events, reading the database only on cache miss. `GuessStateDTO` exposes progressive artist state and one-shot title state; guess feedback stays private while song metadata becomes public at reveal.

`PlayerCard` stores a player's timeline card during an active session. `StoredSessionResults` keeps the latest normal result per group with participant IDs for access control. Each ranking and leaderboard row carries `playerId`, `displayName`, `rank`, the card count or value, and the player's `avatarUrl` and `turnOrder`. The last two are null in results stored without them, and the client then colors a player by their place in the card ranking. `GameSummary` and `GameParticipantSummary` retain compact history independently of temporary rows and group membership.

## Verified catalog embedding indexing

Core owns `song_embedding_queue`: `song_id` (primary key and cascading foreign key), `generation` (monotonic metadata revision), `attempts`, and `available_at` (next attempt or lease expiry). Database triggers queue verified song inserts, verification upgrades, and artist/title edits, strip embeddings and queued work from non-verified songs, and backfill verified songs missing embeddings.

Internal `POST /catalog/index-next` requires `X-Internal-Api-Key` and returns `{indexed, retry_scheduled}`. A dedicated core scheduler wakes when songs change in core, runs again every 10 seconds while work remains, and otherwise checks the queue once per idle interval (`scheduling.idle-interval-seconds`, default 1800). It skips calling AI when the queue is empty and plans a wake at the earliest retry time of a queued row. AI claims one job atomically with a 5-minute lease, builds a 1536-dimensional embedding from normalized main artists and title, and writes it only if generation and attempt still match. Metadata edits and reclaimed leases reject stale writes. Core's internal indexing client uses a 10-second connect timeout and 2-minute read timeout (the shared `aiServiceRestClient` for resolve, identify, dating, playlist expansion, video info, durations, and the health check uses `ai.service.connect-timeout`, default 5 seconds, and `ai.service.read-timeout`, default 120 seconds, and every caller turns a timeout into its normal failure result: an `ERROR` metadata response, an empty fast-tier result, a `PlaylistImportException`, or a skipped refresh); OpenAI embedding calls use a 60-second timeout with no immediate SDK retries. Failed jobs retry with exponential backoff starting at 2 minutes and capped at 6 hours. Queue recovery survives restarts without changing catalog metadata or playlist membership.

## External API usage

Core owns `api_usage_daily`: `usage_date`, `provider` (`YOUTUBE`, `DEEPINFRA`, `OPENAI`), `operation` (`videos.list`, `playlistItems.list`, `chat_completion`, `embeddings`), `call_count`, `quota_units` (YouTube quota units, 0 for other providers), `input_tokens`, `output_tokens`, `created_at`, and `updated_at`, unique on (`usage_date`, `provider`, `operation`). The AI service increments daily counters from a background thread. YouTube rows use the Pacific date to match YouTube's midnight Pacific quota reset; other providers use UTC. Every YouTube response records its quota units regardless of status. Chat and embedding calls record token counts from the response `usage` field, or zero when missing. Write failures log the exception type and drop without affecting the pipeline.

`ApiUsagePricing` computes estimated cost on read from stored tokens, named per-million-token constants, and the price verification date (`pricesVerifiedOn`). Cost is never stored, so price updates apply retroactively. Monthly totals cover the current UTC calendar month.

## Stage pipeline job engine

Core owns four pipeline tables (`import_batches`, `pipeline_runs`, `pipeline_jobs`, `stage_controls`) that drive all admin backfill and patient rechecks. Stage worker, completion service, HTTP client, and scheduler beans are always active. Historical `pending_imports` rows and patient years remain readable.

Core also owns `stage_pace`: `stage` (primary key), `next_slot_at`, nullable `cooldown_until`, `current_delay_ms`, nullable `avg_response_ms`, and `updated_at`. Seeded stages are `YOUTUBE_METADATA`, `MUSICBRAINZ`, `DISCOGS`, `WIKIDATA`, and `WIKIPEDIA`. Delay and response times must be non-negative. AI updates rows without creating or migrating the table.

Slot reservation runs one atomic `UPDATE` returning the reserved timestamp and wait. Capped reservations update only when the next slot fits within the cap; rejected reservations read the wait without advancing the slot. Holds push both `next_slot_at` and `cooldown_until` forward. YouTube has no added spacing interval while still honoring persisted cooldowns; other sources keep their existing rate policies. Database failures or missing rows log a warning and fall back to in-memory pacing, retrying the database after 30 seconds. Measured successful responses update `avg_response_ms` asynchronously using an exponential moving average with weight 0.2.

- `import_batches`: `id`, `kind` (`ADMIN_PLAYLIST`, `ADMIN_IDS`, `USER_IMPORT`), `label`, `source_link`, `created_by` (nullable user, nullified on account deletion), `created_at`, `cancelled_at`.
- `pipeline_runs`: one YouTube ID's stage run. `id`, `youtube_id`, `batch_id`, `lane` (`USER_IMPORT`, `BACKFILL`), `status` (`ACTIVE`, `DONE`, `FAILED`, `CANCELLED`), `origin` (`PendingImportOrigin`: `ADMIN_SEED`, `ADMIN_RECHECK`, `FAST_TIER_RECHECK`, `USER_ADD_RECHECK`), `provisional_year`, `patient_year` (saved year of a finished recheck), `created_at`, `ready_to_save_at`, `finished_at`. Partial unique index `pipeline_runs_one_active_per_video` enforces one `ACTIVE` run per YouTube ID, and `startRun` takes a transaction advisory lock on the ID so concurrent starts return the active run.
- `pipeline_jobs`: one stage of one run. `id`, `run_id`, `stage`, `lane` (copied from run), `status` (`WAITING`, `IN_PROGRESS`, `DONE`, `FAILED`, `SKIPPED`, `CANCELLED`), `attempts`, `max_attempts`, `priority` (higher first), `next_attempt_at`, `lease_owner`, `lease_expires_at`, `result` (JSON), `failure_kind` (`TRANSIENT`, `PERMANENT`), `failure_stage`, `failure_reason`, `created_at`, `started_at`, `finished_at`, `updated_at`, unique on (`run_id`, `stage`). Partial indexes `pipeline_jobs_waiting_lease_order` and `pipeline_jobs_in_progress_lease_expiry` serve lease selection and reclaim.
- `stage_controls`: one seeded row per stage holding `paused`, `paused_reason`, and `paused_at`.

Stages are `YOUTUBE_METADATA`, `MUSICBRAINZ`, `DISCOGS`, `WIKIDATA`, `WIKIPEDIA`, `LLM_RECONCILIATION`, and `EMBEDDING`. Every status column enforces its enum values with a `CHECK` constraint.

`PipelineJobService.leaseNext(stage, owner, duration)` reclaims expired leases for the stage, then claims one due `WAITING` job on an active run using `FOR UPDATE SKIP LOCKED`, prioritizing user imports, then higher priority, then oldest. Paused stages lease nothing, and no separate background reclaim poll exists. Lost leases count as failed attempts. Completing or failing a job requires holding its active lease, and row locks always lock the run before the job.

Transient failures retry after 30 seconds doubling per attempt, capped at 30 minutes, with up to 20% shorter jitter. After `pipeline.job.max-attempts` (default 6), the job fails with `Gave up after N attempts: <reason>` and fails the run. A transient failure caused by a rejected API key requeues the job without consuming an attempt and pauses the stage with `API key rejected`. Permanent failures fail the job and run immediately. `FailureClassifier` classifies 408, 425, 429, 5xx, timeouts, connection errors, and unknown errors as transient; 400, 401, and 403 from an API-key provider as transient rejected keys; and 404, 410, and `NO_USABLE_METADATA` from YouTube lookups as permanent.

```mermaid
stateDiagram-v2
    [*] --> YOUTUBE_METADATA
    YOUTUBE_METADATA --> Sources: done
    state Sources {
        MUSICBRAINZ
        DISCOGS
        WIKIDATA
    }
    Sources --> ReadyToSave: all three answered with the same earliest year, Wikipedia and LLM skipped
    Sources --> WIKIPEDIA: years differ, a year is missing, or a source did not answer
    WIKIPEDIA --> LLM_RECONCILIATION
    LLM_RECONCILIATION --> ReadyToSave
    ReadyToSave --> Saved: song persistence and run DONE in one transaction
    Saved --> [*]
```

The three source jobs spawn together in parallel, and branching waits until all three are terminal. `StageDependencies` evaluates `earliestYear` (integer or null) from each source result. Child jobs inherit the finishing job's priority. Cancelling a batch cancels its active runs and waiting jobs; in-progress jobs finish as `CANCELLED` with results dropped. Retrying a failed run requeues failed jobs with fresh attempts unless another run for that YouTube ID is active. Discarding cancels a run, bumping raises unfinished jobs above waiting work, and `stageCounts` combines metadata job counts with `song_embedding_queue` depth and retries. No new `EMBEDDING` engine job is created; that stage value remains for compatibility and reporting.

`PipelineStageDispatcher` runs bursts after committed wake-ups and polls all stages in one due-work query:

- `pipeline.stages.interval-seconds` defaults to 5. Idle polls use the shared idle boundary from `scheduling.idle-interval-seconds` (default 1800, 30 minutes). Startup polls immediately.
- `pipeline.stages.burst-limit` defaults to 20 jobs per slot.
- `pipeline.stages.concurrency.youtube-metadata` defaults to 4, `llm-reconciliation` to 3, and `musicbrainz`, `discogs`, `wikidata`, and `wikipedia` to 2 each.
- `leaseWithinLimit` locks the `stage_controls` row to enforce concurrency across core processes after reclaiming expired leases.
- The executor holds total metadata slots plus 2 threads; a separate 2-thread scheduler handles polling and wake-up timers.
- Wake-ups fire after commit in process; polling recovers missed or remote work within one idle interval. The idle interval exceeds Neon's 5-minute suspend threshold, and the pipeline dispatcher, the idle-aware jobs, and the readiness check wake together on each shared boundary (see ARCHITECTURE.md). Retry timers cover the next 10 minutes; later retries rely on polling.
- The core datasource sets Hikari `max-lifetime=0` and `minimum-idle=0`, so idle pool maintenance does not open fresh connections and wake the database.
- Stage HTTP calls use a 10-second connect timeout, 4-minute read timeout, and 5-minute job lease.
- AI paces upstream calls and serves sync requests on up to 100 AnyIO worker threads in one Uvicorn process.
- Local 429 pace deferrals reschedule without failed attempts, upstream errors follow `FailureClassifier`, and internal auth errors pause the stage. AI logs transient provider errors (429, 5xx, timeouts, connection failures) as warnings without stack traces or error-reporter capture; unexpected failures log as errors.

Only YouTube backfill leases check remaining daily quota via `ApiUsageService`. `pipeline.youtube.reserve-units` (`PIPELINE_YOUTUBE_RESERVE_UNITS`, default 1,500) blocks backfill leases when remaining units drop below the reserve while still allowing user-lane YouTube jobs and non-YouTube stages. User rechecks carry their provisional year and promote any active backfill run to the user lane. Admin enqueue records a playlist or ID batch and reports skipped known songs and already-active runs.

`PipelineCompletionService` finishes the final needed stage, builds metadata (locally for a 3-source lock), calls `SongCatalogService.persist`, records the patient year on a recheck run, and marks the run `DONE` in one transaction. Save failures roll everything back for retry. Verified duplicates complete at the YouTube stage; rejected prechecks fail the run without creating source jobs. Database triggers queue verified embeddings after the song transaction commits.

Catalog list, counts, detail status, pipeline labels, and live queue history read runs and jobs. When no run is active, a latest failed run shows `ERROR`. Dashboard waiting totals sum metadata jobs and `song_embedding_queue` rows; embedding has no separate engine in-progress count. Retained `pending_imports` rows provide the history of purged and older runs, their patient years, and `LEGACY` vs `UNKNOWN` attribution, never live catalog or dashboard queue counts.

## Admin queue and control API

Every endpoint below invokes `AdminAccessGuard` and returns 403 for non-admins. Invalid stages, job statuses, pages, video IDs, years, or malformed bodies return 400. Missing runs, batches, or songs return 404. Invalid state transitions or deleting a song used in an active game return 409. Errors return `ErrorResponse` (`status`, `message`, `timestamp`). Stage path parameters accept enum names or lowercase hyphenated names (such as `youtube-metadata`).

| Method and path | Request | Response |
|---|---|---|
| `GET /api/admin/queues` | None | `QueueOverviewDTO`: `stages`, `stagesEnabled`, `youtubeUnitsRemaining`, `youtubeReserveUnits`, `youtubeBackfillLimited` |
| `GET /api/admin/queues/{stage}/jobs` | Optional `status` and zero-based `page`; `status` also accepts `RETRYING` and `DONE_TODAY` | `QueueJobPageDTO`: `items`, `page`, fixed `size: 25`, `totalElements`, `totalPages` |
| `GET /api/admin/runs` | Optional `status` (`ACTIVE`, `DONE`, `FAILED`, `CANCELLED`), `lane` (`USER_IMPORT`, `BACKFILL`), `state` (`WAITING`, `IN_PROGRESS`, `RETRYING`, `DONE`, `FAILED`, `CANCELLED`), and `page` | `PipelineRunPageDTO`, pagination and global `counts` by derived state, with per-run stage jobs |
| `POST /api/admin/queues/{stage}/pause` | No body | `{affected}` |
| `POST /api/admin/queues/{stage}/resume` | No body | `{affected}` |
| `POST /api/admin/pipeline/pause` | No body | `{affected}`, updates all stage controls in one transaction |
| `POST /api/admin/pipeline/resume` | No body | `{affected}` |
| `POST /api/admin/runs/{id}/retry` | No body | `{affected}`; restarts failed runs without a competing active run using fresh attempts; makes waiting transient retries due immediately while keeping attempts |
| `POST /api/admin/runs/{id}/discard` | No body | `{affected}`; finished runs return 409 |
| `POST /api/admin/runs/{id}/bump` | No body | `{affected}`, count of unfinished jobs raised above waiting work in their lane |
| `POST /api/admin/queues/retry-failed` | No body; optional `stage` query | `{affected}`, restarted run count, scoped to `stage` if given; cancelled batches stay stopped |
| `GET /api/admin/batches` | Optional `page`, 25 per page | `ImportBatchPageDTO` with standard pagination fields |
| `POST /api/admin/batches/{id}/cancel` | No body | `{affected}`, cancels active runs; late results are discarded |
| `POST /api/admin/pipeline/enqueue` | `{playlistLink?, youtubeIds?}`, at least one required | `EnqueueResultDTO`: `enqueuedYoutubeIds`, `skippedAlreadyKnownYoutubeIds`, `skippedAlreadyQueuedYoutubeIds`, `batchId` |
| `POST /api/admin/pipeline/run-now` | `{youtubeId}`, video ID or link | `PipelineRunDTO`; reprocesses existing songs, or reuses and bumps an active run |
| `POST /api/admin/songs/recheck` | `{songIds?: number[], months?: string[], excludedSongIds?: number[], all?: boolean}`, `all: true` or non-empty `songIds` or `months`. Selects the songs of `months` plus `songIds`, minus `excludedSongIds`. At most 1,000 `songIds`, 1,000 `excludedSongIds`, and 1,200 `months` | `PipelineControlResultDTO` (`{affected}`); queues one `ADMIN_RECHECK` backfill run per song with a YouTube ID in separate transactions, skipping active-game songs and reusing existing active runs |
| `POST /api/admin/songs/proposals/accept` | `{songIds: number[]}`, non-empty, max 500 | `{affected, skippedSongIds}`; sets `releaseYear` to `proposedReleaseYear` and clears proposals in one transaction; skips and lists unknown, proposal-less, or active-game songs |
| `POST /api/admin/songs/proposals/dismiss` | `{songIds: number[]}`, non-empty, max 500 | `{affected, skippedSongIds}`; clears `proposedReleaseYear` and `proposedAt` without altering `releaseYear`; skips and lists unknown or proposal-less songs |
| `DELETE /api/admin/songs/{id}/proposal` | No body | `PipelineControlResultDTO` (`{affected}`); clears `proposedReleaseYear` and `proposedAt` |
| `POST /api/admin/songs/{id}/rerun` | No body | `PipelineRunDTO` via run-now path |
| `PUT /api/admin/songs/{id}` | `{releaseYear?, verificationStatus?}`, at least one required | `{affected}`; years from 1000 to current year, verified songs require a year; clears any proposed year |
| `DELETE /api/admin/songs/{id}` | No body | `{affected}`; removes playlist links, alternate IDs, reports, confirmations, and artists, cancels active runs, and deletes song; returns 409 if in a current game's cards, rounds, or song queue |
| `POST /api/admin/songs/{keepId}/merge/{dropId}` | No body | `{affected}`; moves playlist links, alternate IDs, reports, and confirmations to `keepId` (dropping duplicates), adds dropped song's video as alternate ID, cancels active runs on dropped video, and deletes dropped song; 400 if IDs match, 409 if either song is in a current game |

Each `QueueStageDTO` holds `stage`, `state` (`RUNNING`, `PAUSED`, `COOLING_DOWN`), `waiting`, `inProgress`, `retrying`, `doneToday`, `failed`, `currentDelayMs`, `cooldownUntil`, `averageResponseMs`, `estimatedDrainSeconds`, `pausedReason`, `waitingDue`, `waitingScheduled`, `averageQueueWaitMs`, `jobsPerMinute`, `sourceRequestMs`, `concurrencyLimit`, and `finishedLastHour`.

| Field | Meaning |
| --- | --- |
| `waiting` | `WAITING` jobs on active runs (including future retries) plus expired `IN_PROGRESS` leases on active runs |
| `waitingDue` | Waiting jobs with due `next_attempt_at` plus expired leases |
| `waitingScheduled` | `waiting` minus `waitingDue` (retry backoff and pace deferrals) |
| `inProgress` | `IN_PROGRESS` jobs with an unexpired lease |
| `retrying` | Subset of `waiting` with failed tries plus expired leases awaiting reclaim |
| `failed` | `FAILED` jobs on runs still marked `FAILED` (excludes discarded runs) |
| `doneToday` | `DONE` jobs finished since UTC midnight (`SKIPPED` excluded) |
| `averageResponseMs` | Mean lease-to-finish duration of `DONE` jobs in the last 60 minutes; null without samples |
| `averageQueueWaitMs` | Mean non-negative wait from final `next_attempt_at` to final lease across those samples (excludes backoff and prior tries) |
| `jobsPerMinute` | `DONE` completions in the last 10 minutes divided by 10 |
| `sourceRequestMs` | AI pacer moving-average upstream request time, separate from job duration |
| `concurrencyLimit` | Configured simultaneous metadata jobs (embedding uses 1 scheduler slot) |
| `finishedLastHour` | `DONE` sample count in the 60-minute window |

Drain estimates cover waiting and in-progress work currently held per stage. Rate uses the maximum of measured `jobsPerMinute` (requires at least 2 completions in 10 minutes) and `concurrencyLimit` divided by mean job duration, capped by source pace, plus rounded-up remaining cooldown. Paused non-empty stages and stages without a measured basis return null; empty stages return 0. `QueueOverviewDTO.estimatedDrainSeconds` and batch estimates take the maximum across stages holding work (returning null if any busy stage has no estimate) and exclude downstream dependency jobs not yet created.

Core tracks `song_embedding_queue.claimed_at` and `songs.embedding_started_at` / `embedding_stored_at` via triggers without changing AI schema ownership:

- Queue rows with unexpired claims count as `inProgress`; others count as `waiting` (prior claims count as `retrying`).
- Embedding retries have no hard limit, so `failed` is 0.
- `doneToday` counts stored embeddings timestamped since UTC midnight; duration and throughput ignore embeddings lacking a recorded claim timestamp. Metadata invalidation clears storage timestamps.
- Embedding `averageQueueWaitMs` and `sourceRequestMs` remain null.

Each job object includes `id`, nullable `runId`, `youtubeId`, `title` (falling back to video ID), nullable `lane`, `stage`, `status`, `retrying`, nullable `queuedAt`, `attempts`, nullable `maxAttempts`, `nextAttemptAt`, `lastError`, nullable `failingStage`, `priority`, `artists`, `failedTries`, and nullable `maxTries`. Metadata `attempts` counts failed tries (`failedTries` and `maxTries` are clearer aliases). Completion clears failure fields without resetting failed tries; read paths hide stale error fields outside `FAILED` and retrying `WAITING` rows. Stage jobs sort by lane, priority, retry time, and ID. `WAITING`, `RETRYING`, and `IN_PROGRESS` filters follow the lease-aware counts above; `DONE_TODAY` uses UTC midnight. Embedding `attempts` preserves its raw claim counter while `failedTries` subtracts any active claim, and `maxAttempts`, `lane`, and `queuedAt` remain null. Terminal embedding jobs do not appear in job lists, while stored embeddings feed aggregate completion counts. Pausing or resuming the embedding stage controls its scheduler.

Runs expose `id`, `youtubeId`, `title`, `lane`, `status`, `provisionalYear`, `queuedAt`, nullable `finishedAt`, `jobs`, nullable `batchId`, nullable `batchLabel`, and `artists`. Run-page `counts` span every derived state within the selected `status` and `lane`, ignoring the `state` filter. Completed metadata runs derive read-only embedding progress from the song and `song_embedding_queue` without creating an engine job. Batches expose `id`, `kind`, `label`, nullable `sourceLink`, `createdAt`, nullable `cancelledAt`, `total`, `waiting`, `inProgress`, `done`, `failed`, `cancelled`, `skippedDuplicates`, and nullable `estimatedDrainSeconds`. `import_batches.skipped_duplicates` counts skipped known videos and already-active runs, including empty batches. Catalog-seeding enqueue returns the stage batch ID in nullable `batchId`.

`QueueOverviewDTO.stagesEnabled` stays `true` for API compatibility.

`GET /api/admin/songs/{songId}` includes `sourceFindings` (`stage`, `status`, nullable `result`, nullable `failureReason`) and `reviewReason` from the latest run (omitted when no run exists). Exact locks supply a deterministic agreement reason; reconciliation preserves AI reasoning. Catalog edits trigger embedding indexing when verification changes.

## Production databases and schema status

Production runs two independent Neon PostgreSQL instances in `eu-central-1`. Core owns database migrations and Flyway history for both databases; AI connects only to the transactional database.

### Database topologies and connection requirements

1. Transactional core database (`hittiguess-core` and `hittiguess-ai`):
   - Endpoint: `ep-silent-frost-b2i3fnwt.c-6.eu-central-1.aws.neon.tech`
   - Database: `neondb`
   - TLS requirement: `sslmode=require` on all JDBC and async Python URLs.
   - Applied Flyway migrations: 53 migrations recorded as successful with zero failed rows at the 2026-10-31 inspection; newer repository migrations apply on deploy.
   - Extensions: `pgvector` (version 0.8.6) in the `public` schema.
   - Songs table indexes: `songs_pkey`, `songs_embedding_hnsw_idx` (HNSW cosine index on `embedding`), `songs_created_at_idx`, `songs_duration_refresh_due`, `songs_embedding_stored_at`, `songs_normalized_key_idx`, `songs_title_trgm_idx`, `songs_youtube_id_idx`.
   - Core table count: 47 tables across identity, playlists, game sessions, catalog pipeline, and difficulty models.

2. Analytics database (`hittiguess-analytics`):
   - Endpoint: `ep-autumn-tooth-b1r5ao27.c-5.eu-central-1.aws.neon.tech`
   - Database: `neondb`
   - TLS requirement: `sslmode=require`.
   - Applied Flyway migrations: 2 migrations matching `backend/src/main/resources/db/analytics-migration/`.
   - Analytics tables: 6 tables (`analytics_events`, `flyway_schema_history`, `research_deleted_players`, `research_processed_events`, `song_difficulty_aggregates`, `song_play_observations`).
   - Drift: zero schema drift between migration scripts and deployed tables.

### Service boundaries and credential isolation

1. Core service (`hittiguess-core`):
   - Holds secrets `db-url`, `db-username`, `db-password` for transactional storage.
   - Holds secrets `analytics-db-url`, `analytics-db-username`, `analytics-db-password` for analytics storage.

2. AI service (`hittiguess-ai`):
   - Holds secret `database-url` for the transactional database to read and update metadata rows and vector embeddings.
   - Holds no credentials, environment variables, or secrets for the analytics database.

3. Frontend and browser:
   - Holds no database credentials or connection parameters.
   - Communicates only over HTTPS API endpoints and WSS STOMP channels with HTTP-only auth cookies.

### Neon idle suspend and connection pool behavior

Neon compute endpoints suspend after 5 minutes of inactivity and wake in 0.25 to 0.30 seconds. Spring Boot's HikariCP default 30.0-second connection timeout absorbs cold starts. Pool connection validation (`isValid`) detects and replaces sockets closed during suspend without surfacing errors to requests, so pool timeout changes are unnecessary.

`scripts/inspect_databases.py` audits live Flyway history, the `pgvector` extension, table indexes, service boundaries, and cold wake latency. Unit tests live in `scripts/test_inspect_databases.py`.
