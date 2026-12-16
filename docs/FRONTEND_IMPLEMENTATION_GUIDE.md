# Frontend implementation guide

## The rule

Approved product requirements take precedence over older mockups. Any newly approved requirement updates the affected mockups and content specification first, which then define the layout, spacing, styling, and states to build and verify. Existing implementation alone does not establish a requirement.

Approved library and lobby requirements keep library and Explore filters, playlist member popups, import inside Add song, and the separate lobby playlist picker; older layouts omitting these controls are superseded. Explore and the import playlist picker load public playlists in pages through `hooks/use-public-playlists.ts` and show a Load more button that the mockups do not draw. Playlist detail and `/admin/songs/recheck` page their songs through `hooks/use-playlist-songs.ts` and `hooks/use-recheck-candidates.ts` and show a Load more songs button that the mockups also do not draw. Approved gameplay requirements keep automatic reveal after betting, full-pass rounds, joint winners, and guessing that closes at placement lock-in. Voice uses a 76px rail without collapse, with join at the top outside a call. Away-turn notifications, phase deadlines, and token-award feedback follow `FRONTEND_CONTENT.md`. App screens have desktop scope; only the landing page has mobile variants.

Library filter states use `YourPlaylistsOwned*`, `YourPlaylistsJoined*`, and `YourPlaylistsSaved*`. The playlist add menu uses `PlaylistDetailAddMenu*`. Lobby picker, custom selection, and admin transfer use `GroupLobbyTierPicker*`, `GroupLobbyCustomPicker*`, and `GroupLobbyAdminTransfer*`. Each state has dark and light source files alongside its base screen.

## Design tokens

`frontend/app/globals.css` holds the full design token set: colors (Catppuccin Mocha for dark, Latte for light), fonts (`Bungee` for display text, `Baloo 2` for the wordmark, `Space Grotesk` for body and UI), hard-offset shadow scale, and card/input radii. These values match the mockups directly. Building a page is a layout task against existing tokens, not a color-picking task. Add a new token only when a mockup requires a value that existing tokens (such as `--card` or `--background`) cannot cover across both themes, as with the headline text-shadow color.

## Toasts and dialog errors

One `Toaster` (`components/shadcn/sonner.tsx`) is mounted in `components/providers.tsx`. Its look follows `NotificationOptions.dc.html`: top right, a colored circular icon per type, the card colors, and the flat offset shadow. The styles are in `globals.css`. Each toast has a close button, the toaster uses the resolved theme, and the loading spinner stops for reduced motion.

The top offset keeps toasts below the auth theme toggle and the reconnect banner. The side offset adds the rail width, which `globals.css` sets to 76px when the app shell (`data-app-shell`) is on the page. A toast raised from an effect passes a stable `id`, so StrictMode does not show it twice.

An open `AlertDialog` hides the toaster from assistive technology and blocks its close button. An action that leaves its dialog open on failure shows the reason inside the dialog with `components/dialog-error.tsx` or an element with `role="alert"`, and raises no toast. An action that closes its dialog first reports failure with a toast. Admin mutations use `useAdminDialogFeedback` inside dialogs and `useAdminMutationFeedback` elsewhere.

## Story 58 game screen mockups (proposed, awaiting owner approval)

These dark theme mockups are proposals for the lobby, gameplay and results. The older mockups stay authoritative until the owner approves these. After approval, they replace the older files for the screens in this table. Light theme versions follow in one pass after the dark theme is settled. All files are in `docs/design/source` and the canvas lists them as proposed. Every other screen keeps its current design.

| Screen | Phone (390x844) | Tablet (768x1024) | Desktop (1440x900) |
| --- | --- | --- | --- |
| Group lobby | `RebuildLobbyMobileDark.dc.html` (host), `RebuildLobbyGuestMobileDark.dc.html` (guest) | `RebuildLobbyTabletDark.dc.html` | `RebuildLobbyDesktopDark.dc.html`, `RebuildLobbyEightPlayersDesktopDark.dc.html` |
| Turn | none | `RebuildTurnTabletDark.dc.html` | `RebuildTurnDesktopDark.dc.html`, `RebuildTurnLongDesktopDark.dc.html` (11 cards), `RebuildDragDesktopDark.dc.html` (card dragged), `RebuildDroppedDesktopDark.dc.html` and `RebuildDroppedTabletDark.dc.html` (card placed, not locked), `RebuildPlayersPanelDesktopDark.dc.html` |
| Betting | none | none | `RebuildBettingDesktopDark.dc.html` |
| Reveal | none | none | `RebuildRevealDesktopDark.dc.html` |
| Results | `RebuildResultsMobileDark.dc.html` | none | `RebuildResultsDesktopDark.dc.html` |

Lobby:

- Desktop: the code and its controls form one centered column, sized by importance. "Enter code to join" is 13px, spaced out and muted. The code is the largest element, Bungee at 104px. Copy link, Chat and Settings are 34px outline buttons with 13px text, in a row no wider than the code. Start game is a filled accent button, 200x48 with 16px text. The visible gaps are about 20px under the label, 32px under the code and 36px above Start game.
- Desktop: the page title is small and muted. The playlist button is in the top right with "Choose your playlist" under it. Leave lobby is a red outline button in the bottom right, and every leave and hang-up button is red. Avatars are 88px with 15px names.
- Desktop: the players sit on an ellipse around the center, 460px by 300px in radius. The ellipse is not drawn. The seats are spaced by distance along the ellipse, and the whole group turns together once in 300 seconds. No avatar bobs, rotates or moves on its own. Reduced motion stops the turn. Eight players never overlap each other or the fixed controls.
- Tablet: the code is in the center with Copy link, Chat, Settings and Start game directly under it. The players orbit this block on an ellipse and drift. Reduced motion stops them.
- The orbit never covers the center block. A player menu (make admin, remove) opens from the player's avatar.
- Phone: no orbit. The players sit in a grid of three columns. A phone plays only the semi-remote mode (`DECISIONS.md`, 2026-12-14), so the host button is Start party game and one line says that remote play needs a computer. The party mode rules are open in story 59.

Game screen, all widths:

- The timeline is the largest element. It is always one row, oldest to newest. It has no heading and no add buttons.
- A card that does not fit the row makes the row scroll. It starts in its middle, so that a card peeks in at both edges. Round arrow buttons sit under the row ends. A swipe or the wheel also scrolls. A card dragged near an edge scrolls the row. The landing gap and the revealed card scroll into view.
- A dragged card makes the neighbors slide apart and shake. A thin peach line marks the landing gap.
- A drop places the card and does not lock it. A locked card lies flat and still. The player can drag the placed card again. The arrow keys move it and Escape returns it to the hand. A drag released away from the timeline returns the card to where it started.
- Only Lock in locks the card. Enter on the card moves focus to the button. The timeline cards keep their size. Lock in drops the card flat with a short pop, closes guessing and starts the existing lock countdown, betting and reveal.
- Betting marks each open gap with a thin peach line. The line is the drop and click target for a token, with a 44px hit area.
- The reveal result is a toast with a few words.
- The players are a stack of avatars in the bottom left. It copies the member stack of the playlist page: three avatars, a count, and a popover. The popover lists cards, artists guessed, songs guessed and tokens for each player, and marks the turn and the DJ. The data comes from `PlayerDTO` (`totalArtistsGuessed`, `totalTitlesGuessed`, `tokenCount`, `timeline`). The stack replaces the DJ and Turn pill.

Desktop game screen (the turn, long timeline, drag and dropped mockups and the prototype):

- The card keeps the established style: a flat colored square with a 22px radius, a 5px border in the page color, a hard offset shadow, an uppercase bold artist in Space Grotesk, the year in Bungee and the title in Space Grotesk 500. The sizes follow the hierarchy of a Hitster card. The year is 21% of the side and stays at the exact center. The artist and title are 7% of the side.
- The artist and the title each have a fixed box, above and below the year, 88% of the card wide and 29% high. The text is centered in its box. It starts at the default size and shrinks until all of it fits, with no clipping and no ellipsis. Six artists and a title of more than 80 characters fit whole. The long timeline mockup and the 11 card view of the prototype show both.
- The timeline is centered on the screen in both directions. The cards are 260px at 1440x900 and scale with the screen up to 340px, with 12px between them.
- A 110px fade to the page color always covers both sides of the play area, so cards never appear to slide under the rails. A row that does not fit between the fades scrolls, with round arrow buttons on the fades, level with the middle of the row. At 1440px four cards fit. The opening fifth slot does not, so the two end cards pass under the fades while a card is dragged or placed.
- The hidden card waits above the timeline at 112px. It grows to full size while dragged and does not move the timeline.
- The artist and title fields are 220x44, centered under the timeline, with peach send arrows. Lock in is 180x48, centered under the fields. Its space is always reserved, so nothing moves when it appears.
- The placed card sits 14px higher than the other cards, with a peach border, a small tilt and a wobble.
- The round title is in Bungee in the top left. The turn notice is a peach bordered chip with the timer, centered at the top. Sound and leave are 48px in the top right, and leave is red.
- The player stack is in the bottom left, with 44px avatars. Chat and tokens are in the bottom right at the same height.

Tablet and phone game screens, and the players panel, betting and reveal mockups, which still use the earlier sizes:

- Cards sit 10px apart. One card look serves every state: a square with the artist, a large centered year and the title. The hidden card has the same size, radius and shadow.
- The card size fits one card more than the timeline holds, up to 264px, so the landing gap needs no resize. The minimum is 180px on desktop, 140px on tablet and 120px on a narrow window. Below the minimum, the size fits only the cards on the timeline or stays at the minimum. The size does not change during a turn. These mockups use 240px on desktop with four cards and 159px on tablet.
- On tablet, the free height splits evenly above the hidden card, above the timeline and below it. Sound rings surround the hidden card.
- The placed card sits higher than the other cards, has a peach border and wobbles. Lock in appears under the row while a card is placed.
- The turn notice is a small chip beside the round title, with the timer. The artist and title fields are two small pills in the bottom row.
- At tablet width, the navigation rail collapses to a menu button on the game screen. The voice rail stays.

Results:

- A podium by cards, then three leaderboards: most artists guessed, most cards, and most songs guessed.
- Phone: a compact podium and one leaderboard with a tab for songs, artists and cards.

Open before the build:

- The playlist name is not on the game screen mockups.
- Phone mockups open the navigation from a menu button. The app shows the side rail on phones today.
- Not drawn: the DJ view, round intro, audio check, pause, shared ranks, the settings, song picker and chat panels, and loading and error states. The presenter and phone controller views belong to story 59.

## Per-page workflow

For each page in the mapping tables below:

1. Open every mockup variant listed for that page (dark and light at minimum; desktop and mobile where both exist).
2. Build the JSX layout to mirror the mockup's element hierarchy, spacing, sizing, and breakpoint behavior. Start from the mockup rather than adjusting existing markup. Use shadcn primitives (`components/shadcn/*`) where they fit an interactive control (`Button`, `Input`, `Dialog`), without letting them dictate page composition.
3. Wire mockup placeholders (sample playlists, songs, usernames) to real data through the generated API hooks in `frontend/hooks/generated`.
4. Render and screenshot every breakpoint and theme combination side by side with its mockup until all variants match. Reading code and class names alone does not catch broken CSS variables or layout regressions; only a rendered comparison verifies the result.
5. Record the side-by-side comparison in the pull request once step 4 passes for every variant.
6. Run the route screenshot check (`npm run e2e:routes`, see `docs/DEV_SETUP.md`). It covers every route at 390, 768 and 1440 px in both themes and fails on horizontal overflow. Remove the rebuilt screen's entries from `frontend/e2e/support/route-expected-overflows.ts`.

## Mapping: mockup files to routes

Grouped by route path under `frontend/app`.

### Auth and landing (routes exist)

| Route | Mockup files |
| --- | --- |
| `/` (marketing landing) | `LandingDesktopDark.dc.html`, `LandingDesktopLight.dc.html`, `LandingMobileDark.dc.html`, `LandingMobileLight.dc.html` |
| `/login` | `LoginDark.dc.html`, `LoginLight.dc.html` |
| `/register` | `RegisterDark.dc.html`, `RegisterLight.dc.html` |
| `/forgot-password` | `ForgotPasswordDark.dc.html`, `ForgotPasswordLight.dc.html` |
| `/oauth2/redirect` | `OAuth2RedirectDark.dc.html`, `OAuth2RedirectLight.dc.html` |

### App shell and playlists (routes exist)

| Route | Mockup files |
| --- | --- |
| Shared shell (`frontend/components/app-sidebar.tsx` and the `(app)` layout, used by every route below) | `AppShellDark.dc.html`, `AppShellLight.dc.html` |
| `/playlists` (playlist list) | `YourPlaylistsDark.dc.html`, `YourPlaylistsLight.dc.html` |
| `/playlists/[playlistId]` | `PlaylistDetailDark.dc.html`, `PlaylistDetailLight.dc.html` |
| `/playlists/[playlistId]/songs/[songId]` | `SongDetailDark.dc.html`, `SongDetailLight.dc.html`, `SongDetailNeedsReviewDark.dc.html`, `SongDetailNeedsReviewLight.dc.html`, `EditSongDetailsDark.dc.html`, `EditSongDetailsLight.dc.html` (edit state) |
| `/playlists/[playlistId]/songs/add` | `AddSongDark.dc.html`, `AddSongLight.dc.html`, `AddNewSongLinkDark.dc.html`, `AddNewSongLinkLight.dc.html` (paste-a-link step), `AddNewSongReviewEditableDark.dc.html`, `AddNewSongReviewEditableLight.dc.html` (confirm step, editable), `AddNewSongReviewLockedDark.dc.html`, `AddNewSongReviewLockedLight.dc.html` (confirm step, a verified song's locked fields) |
| `/playlists/join/[inviteCode]` | `JoinInviteDark.dc.html`, `JoinInviteLight.dc.html` |

### Playlist screens (routes implemented)

| Route | Mockup files |
| --- | --- |
| `/explore` | `ExplorePlaylistsDark.dc.html`, `ExplorePlaylistsLight.dc.html` |
| `/playlists/[playlistId]/edit` | `EditPlaylistDark.dc.html`, `EditPlaylistLight.dc.html` |
| Import flow: `/playlists/[playlistId]/import`, `/playlists/[playlistId]/import/youtube`, `/playlists/[playlistId]/import/from-playlist`, `/playlists/[playlistId]/import/from-playlist/[sourceId]` | `ImportChooseSourceDark.dc.html`, `ImportChooseSourceLight.dc.html`, `ImportPlaylistLinkDark.dc.html`, `ImportPlaylistLinkLight.dc.html`, `ImportFromPlaylistSelectDark.dc.html`, `ImportFromPlaylistSelectLight.dc.html`, `ImportFromPlaylistConfirmDark.dc.html`, `ImportFromPlaylistConfirmLight.dc.html`, `ImportPlaylistProcessingDark.dc.html`, `ImportPlaylistProcessingLight.dc.html`, `ImportProgressDark.dc.html`, `ImportProgressLight.dc.html` |

### Admin (console routes implemented, gated on the `ADMIN` role)

The admin rail group (Dashboard, Backfill queue, Song catalog, Reports) appears in every admin mockup in the admin accent color below the shared rail icons. All listed admin routes have dark and light mockups.

| Route | Mockup files |
| --- | --- |
| `/admin` | `AdminDashboardDark.dc.html`, `AdminDashboardLight.dc.html` |
| `/admin/backfill-queue` | `AdminBackfillQueueDark.dc.html`, `AdminBackfillQueueLight.dc.html` (overview tab), `AdminBackfillQueueSongsDark.dc.html`, `AdminBackfillQueueSongsLight.dc.html` (songs tab) |
| `/admin/backfill-queue/[stage]` | `AdminQueueStageDark.dc.html`, `AdminQueueStageLight.dc.html` (one stage's own queue, drawn for MusicBrainz) |
| `/admin/songs` | `AdminSongCatalogDark.dc.html`, `AdminSongCatalogLight.dc.html`, `AdminSongDetailDark.dc.html`, `AdminSongDetailLight.dc.html` (detail drawer) |
| `/admin/songs/recheck` | `AdminSongRecheckDark.dc.html`, `AdminSongRecheckLight.dc.html` |
| `/admin/reports` | `AdminReportQueueDark.dc.html`, `AdminReportQueueLight.dc.html` |

The backfill queue lives at `/admin/backfill-queue`. Stage slugs are `youtube-metadata`, `musicbrainz`, `discogs`, `wikidata`, `wikipedia`, `llm-reconciliation`, and `embedding`.

Admin screens match their source files at 1440x900 in both themes, keeping the 76px rail, seven-card row, 420px enqueue panel, 410px pace card, hard shadows, and 520px drawer. Live data drives counts and rows. Unknown embedding history and timing stay explicit, the pace chart collects samples during the visit because the API provides no historical series, and the reserve display has no usage split.

Generated hooks supply every read and mutation. Queue pages refresh every 5 seconds and the dashboard every 10 seconds, keeping previous data visible during refreshes. Mutations invalidate admin queries and show success or failure feedback. Destructive actions use accessible confirmation dialogs. Source and review sections render real job results, while stored metadata stays in an expandable section.

### Responsive behavior of admin screens

The rail tightens icon sizes and gaps below 860px and 700px of viewport height. Its navigation group scrolls with a hidden scrollbar when needed while the theme switch and avatar stay reachable. Admin content scrolls vertically, and long tables scroll inside their cards beneath sticky headers. Stat tiles wrap to two columns, stage cards wrap into four and then two columns, and supporting cards stack as width narrows. Low-priority catalog columns hide before essential columns condense. Table overflow stays inside its card, and the song drawer uses the smaller of 520px and the available content width. The 1440x900 layout keeps its original proportions.

### Gameplay (routes implemented)

| Route | Mockup files |
| --- | --- |
| Group lobby | `GroupLobbyDark.dc.html`, `GroupLobbyLight.dc.html`, `GroupLobbyTwoPlayersDark.dc.html`, `GroupLobbyTwoPlayersLight.dc.html`, `GroupLobbyEightPlayersDark.dc.html`, `GroupLobbyEightPlayersLight.dc.html`, `GroupLobbyChatDark.dc.html`, `GroupLobbyChatLight.dc.html`, `GroupLobbySettingsDark.dc.html`, `GroupLobbySettingsLight.dc.html` |
| Game session/timeline | `GameSessionRoundIntroDark.dc.html`, `GameSessionRoundIntroLight.dc.html`, `GameSessionDJDark.dc.html`, `GameSessionDJLight.dc.html`, `GameSessionPlayerDark.dc.html`, `GameSessionPlayerLight.dc.html`, `GameSessionCardDraggingDark.dc.html`, `GameSessionCardDraggingLight.dc.html`, `GameSessionCardDraggingSpectatorDark.dc.html`, `GameSessionCardDraggingSpectatorLight.dc.html`, `GameSessionCardDroppedDark.dc.html`, `GameSessionCardDroppedLight.dc.html`, `GameSessionCardLockedDark.dc.html`, `GameSessionCardLockedLight.dc.html`, `GameSessionBettingPrepDark.dc.html`, `GameSessionBettingPrepLight.dc.html`, `GameSessionBettingPrepTokenHolderDark.dc.html`, `GameSessionBettingPrepTokenHolderLight.dc.html`, `GameSessionBettingActiveDark.dc.html`, `GameSessionBettingActiveLight.dc.html`, `GameSessionBettingActiveTokenHolderDark.dc.html`, `GameSessionBettingActiveTokenHolderLight.dc.html`, `GameSessionRevealDark.dc.html`, `GameSessionRevealLight.dc.html`, `GameSessionTokenEarnedDark.dc.html`, `GameSessionTokenEarnedLight.dc.html`, `GameSessionIncorrectGuessDark.dc.html`, `GameSessionIncorrectGuessLight.dc.html` |
| Gameplay overlays and app-wide away state (not separate routes) | `TurnNotificationDark.dc.html`, `TurnNotificationLight.dc.html`, `AwayWidgetDark.dc.html`, `AwayWidgetLight.dc.html`, `TextChatOverlayDark.dc.html`, `TextChatOverlayLight.dc.html` |
| Results/leaderboard | `ResultsDark.dc.html`, `ResultsLight.dc.html`, `ResultsTwoPlayersDark.dc.html`, `ResultsTwoPlayersLight.dc.html`, `ResultsEightPlayersDark.dc.html`, `ResultsEightPlayersLight.dc.html` |

The approved app screen mockups are drawn for desktop, and only the landing page has an approved mobile mockup. Phone and tablet versions of the lobby, gameplay and results screens are proposed above. The route screenshot check covers every route at phone, tablet and desktop widths. Live Playwright validation of group and gameplay flows requires running the backend services from the same checkout.

The group lobby (including its loading and error states) and every round phase of the game session fill the viewport without scrolling, occupying the `(app)` layout's single scroll container and clipping overflow. Corner elements (round title, notices, sound-enable button) anchor to the viewport edges. `computeGameplayCardSize` (`frontend/lib/gameplay-layout.ts`) computes one card size between 132 and 220 pixels from measured screen width and height, and cards, tokens, and buttons scale from it across window sizes. The timeline flows cards in non-overlapping rows and steps scroll buttons by the measured card width. Card titles and artists use `FitText` (`frontend/components/gameplay/fit-text.tsx`), which fills its parent container, wraps up to three lines, and shrinks font size only when needed so titles never truncate, with a 12 px minimum. On short laptop heights up to 700 px, the session page uses tighter vertical padding and gaps and hides the idle card labels so the guess fields stay visible without scrolling. The playlist picker modal, chat panel, voice rail member list, and timeline track keep their own internal scroll, while the results page scrolls normally.

Realtime data flow on the lobby, audio check, and game screens: the pages read group and session data through the generated query hooks, and `useGroupRealtime` and `useGameSessionRealtime` write the full snapshots from socket events into the same query cache. A screen sends no request when an event arrives. REST loads the data once and loads it again after the socket connects or reconnects. A screen that has no group data yet (its loading state) opens no socket. The lobby and the audio check share one group socket, and the group chat reads its history from the cache that chat events update. The chat list scrolls to the newest message by the id of the last message, because the server caps the history at 50 messages and the length stops changing. Every socket comes from `createRealtimeTransport` in `frontend/lib/realtime-transport.ts`. A page never creates a STOMP client itself. The transport refreshes the login before each reconnect and refetches on connect and when the page becomes visible. The game screen also refetches when a phase deadline passes with no event, and it sends the last placement preview again when the socket connects. The app layout mounts `RealtimeReconnectBanner`, so a page shows the reconnect banner without extra code. Voice and song audio use `createPeerAudioMesh` through `useVoiceMesh` and `useSongMesh`. See `docs/SYSTEM_REFERENCE.md` for the event payloads and the transport rules.

### Reference sheets, not pages

These component-variant exploration boards (flat gray canvas, not themed app pages) serve as component references rather than routes.

| File | Covers |
| --- | --- |
| `CardOptions.dc.html` | Song card visual variants |
| `NotificationOptions.dc.html` | Toast/notification visual variants |
| `TokenPileOptions.dc.html` | Betting token pile visual variants |
| `PlayfulCatppuccinDark.dc.html`, `PlayfulCatppuccinLight.dc.html` | Early palette/style exploration, superseded by the tokens in `globals.css` |

## Account settings

| Route | Mockup files |
| --- | --- |
| `/settings` | `AccountSettingsDark.dc.html`, `AccountSettingsLight.dc.html` |

The `/settings` route covers profile management, GDPR personal data export, and account deletion. Its layout uses the desktop application shell, centered inside a max-width container with vertical spacing between cards. Form controls use the Catppuccin surface and border palette with distinct focus states and error summaries. Deletion requires explicit typed confirmation matching the current username.

## Game history

`/history` uses `GameHistoryDark.dc.html` and `GameHistoryLight.dc.html`. `/history/[summaryId]` uses `GameHistoryDetailDark.dc.html` and `GameHistoryDetailLight.dc.html`. The history list shows core-backed totals, a paginated table, and explicit loading, error, and empty states. The detail view shows participant-only results, shared ranks, departed or deleted players, and interruptions. The earlier generated-song review state is superseded: Confirm stores a tier and Start selects the hidden pool.
