# Frontend implementation guide

## The rule

Approved product requirements take precedence over older mockups. Any newly approved requirement updates the affected mockups and content specification first, which then define the layout, spacing, styling, and states to build and verify. Existing implementation alone does not establish a requirement.

Approved library and lobby requirements keep library and Explore filters, playlist member popups, the separate Import action on the playlist page, and the separate lobby playlist picker; older layouts omitting these controls are superseded. Explore and the import playlist picker load public playlists in pages through `hooks/use-public-playlists.ts` and show a Load more button that the mockups do not draw. Playlist detail and `/admin/songs/recheck` page their songs through `hooks/use-playlist-songs.ts` and `hooks/use-recheck-candidates.ts` and show a Load more songs button that the mockups also do not draw. Approved gameplay requirements keep automatic reveal after betting, full-pass rounds, joint winners, and guessing that closes at placement lock-in. Voice uses a 76px rail without collapse, with join at the top outside a call. Away-turn notifications, phase deadlines, and token-award feedback follow `FRONTEND_CONTENT.md`. App screens have desktop scope; only the landing page has mobile variants.

Library filter states use `YourPlaylistsOwned*`, `YourPlaylistsJoined*`, and `YourPlaylistsSaved*`. Admin transfer uses `GroupLobbyAdminTransfer*`. The lobby song choice follows the mockup approved on 2026-12-29, described in [FRONTEND_CONTENT.md](FRONTEND_CONTENT.md), and no longer `GroupLobbyTierPicker*` or `GroupLobbyCustomPicker*`. Each state has dark and light source files alongside its base screen.

## Design tokens

`frontend/app/globals.css` holds the full design token set: colors (Catppuccin Mocha for dark, Latte for light), fonts (`Bungee` for display text, `Baloo 2` for the wordmark, `Space Grotesk` for body and UI), hard-offset shadow scale, and card/input radii. These values match the mockups directly. Building a page is a layout task against existing tokens, not a color-picking task. Add a new token only when a mockup requires a value that existing tokens (such as `--card` or `--background`) cannot cover across both themes, as with the headline text-shadow color.

Text in the warning, peach, pink or destructive color uses `text-warning-ink`, `text-peach-ink`, `text-pink-ink` or `text-destructive-ink`. The plain tokens are for fills and borders, because they are too light to read as text in the light theme.

A dialog that opens without a dialog trigger returns focus through `hooks/use-return-focus.ts`. `ModalSurface`, `SheetContent` and `AlertDialogContent` already use it. Reduced motion stops entry, exit and looping animation in `globals.css`; loading spinners keep turning.

## Toasts and dialog errors

One `Toaster` (`components/shadcn/sonner.tsx`) is mounted in `components/providers.tsx`. Its look follows `NotificationOptions.dc.html`: top right, a colored circular icon per type, the card colors, and the flat offset shadow. The styles are in `globals.css`. Each toast has a close button, the toaster uses the resolved theme, and the loading spinner stops for reduced motion.

The top offset keeps toasts below the auth theme toggle and the reconnect banner. The side offset adds the rail width (`--app-rail-width`), which `globals.css` sets to 76px only from 768px and only when the right rail is on the page. The game screen shows guess results in its own stack (`components/gameplay/game-messages.tsx`), because a toast would take the drag that starts under it. A toast raised from an effect passes a stable `id`, so StrictMode does not show it twice.

An open `AlertDialog` hides the toaster from assistive technology and blocks its close button. An action that leaves its dialog open on failure shows the reason inside the dialog with `components/dialog-error.tsx` or an element with `role="alert"`, and raises no toast. An action that closes its dialog first reports failure with a toast. Admin mutations use `useAdminDialogFeedback` inside dialogs and `useAdminMutationFeedback` elsewhere.

## App shell behavior

Below 768px every app page shows one bottom bar with Play, Playlists, Explore, History and Account, and never the side rail. The first entry opens `/play`, or reads Lobby and opens the lobby while the player is in one. The bar stays in view in the lobby. In a game and on the results the menu button slides the same bar over the page, so the game keeps the full screen. Below 300px of width, a phone at double zoom, the labels hide and keep their accessible names. Account opens a bottom sheet with stats, Profile settings, How to play, theme, Admin when allowed and Log out, and How to play opens a bottom sheet with the five steps and the rule topics listed in `FRONTEND_CONTENT.md`. Remote voice shows a headphones pill that opens the Voice sheet; Voice settings open in a second sheet. The away game bar sits above the bottom bar. Below 768px a room lobby fits a 375x667 screen at normal text size: the page title, the playlist pill, the code, three filled pill buttons, a four column seat grid, and Start game next to Leave, with the free height shared between them. Seats follow the window at about 48px on a small phone and never go below 40px, or 17% of the width when that is less. When the content is taller than the screen, the page scrolls and the start row stays in view. The remote mode notice is folded to one line that opens on a tap. Text fields are at least 16px on touch screens, so a focused field does not zoom the page. From 768px up the left rail shows visible labels under each icon and keeps How to play, theme and Profile at the bottom. The shell uses `h-dvh`.

## Story 58 game screen mockups

These dark theme mockups cover the lobby, gameplay and results. The owner approved the game screen mockups on 2026-12-17 (`DECISIONS.md`). The approved screens replace the older files for the same screens. The older mockups stay authoritative for the screens and states that have no file here. The light theme maps color for color from the dark theme. All files are in `docs/design/source`. Every other screen is redesigned in batches, starting with the section below.

| Screen | Phone (390x844) | Tablet (768x1024) | Desktop (1440x900) |
| --- | --- | --- | --- |
| Group lobby | `RebuildLobbyMobileDark.dc.html` (host), `RebuildLobbyGuestMobileDark.dc.html` (guest) | `RebuildLobbyTabletDark.dc.html` | `RebuildLobbyDesktopDark.dc.html`, `RebuildLobbyEightPlayersDesktopDark.dc.html` |
| Turn | none | `RebuildTurnTabletDark.dc.html` | `RebuildTurnDesktopDark.dc.html`, `RebuildTurnLongDesktopDark.dc.html` (11 cards), `RebuildDragDesktopDark.dc.html` (card dragged), `RebuildDroppedDesktopDark.dc.html` and `RebuildDroppedTabletDark.dc.html` (card placed, not locked), `RebuildPlayersPanelDesktopDark.dc.html` |
| Betting | none | none | `RebuildBettingDesktopDark.dc.html` |
| Reveal | none | none | `RebuildRevealDesktopDark.dc.html` |
| Results | `RebuildResultsMobileDark.dc.html` | none | `RebuildResultsDesktopDark.dc.html` |

Lobby:

- Desktop: the code and its controls form one centered column, sized by importance. "Game code" is 13px, spaced out and muted. The code is the largest element, Bungee at 104px. Copy link, Chat and Settings are 34px outline buttons with 13px text, in a row no wider than the code. Start game is a filled accent button, 200x48 with 16px text. The visible gaps are about 20px under the label, 32px under the code and 36px above Start game.
- Desktop: the page title is small and muted. The playlist button is in the top right with an up arrow and "Choose your playlist" under it while nothing is chosen. Leave lobby is a red outline button in the bottom right, and every leave and hang-up button is red. Avatars are 88px with 15px names.
- Desktop: the players sit on an ellipse around the center, 460px by 300px in radius. The ellipse is not drawn. The seats are spaced by distance along the ellipse, and the whole group turns together once in 300 seconds. No avatar bobs, rotates or moves on its own. Reduced motion stops the turn. Sixteen players never overlap each other or the fixed controls at 1280x720 and larger. The invite page shows 16 smaller member slots for a room group and 8 for a remote group. The TV card size follows the screen, and the player row stays visible under 15 cards.
- Tablet: the desktop layout, with the same 300 second turn. The code is 96px, the outline buttons are 44px high, Start game is 220x56 and the ellipse is 248px by 370px in radius.
- A player menu (make admin, remove) opens from the player's avatar.
- `frontend/lib/lobby-orbit.ts` shrinks the ellipse, then the names, then the avatars to keep the players clear of the controls. A window too small for any ellipse shows the still grid. A phone lobby scrolls when it is taller than the screen, and its rails open from a menu button and a voice button.
- Phone: no orbit. The playlist button sits under the page title, then the code, then the players in a still grid of four columns, or three for eight places in remote mode. A phone plays only party mode (`DECISIONS.md`, 2026-12-14), so the host button is Start party game and one line says that remote play needs a computer. The leave button is a red outline button that reads Leave and keeps the accessible name Leave lobby. A guest sees the playlist without the button action and a line that names the admin who picks it. The party mode rules are in `DECISIONS.md` (2026-12-18).

Game screen, all widths:

- The card is a flat colored square with a 22px radius, a 5px border in the page color and a hard offset shadow. The artist is uppercase bold Space Grotesk, the year is Bungee and the title is Space Grotesk 500. The year is 25% of the side and stays at the exact center. The artist and title are 7.8% of the side.
- The artist and the title each have a fixed box, above and below the year, 88% of the card wide and 29% high. The text is centered in its box. It starts at the default size and shrinks until all of it fits, with no clipping and no ellipsis. Six artists and a title of more than 80 characters fit whole. A word breaks only when no size keeps it whole. `components/gameplay/song-card.tsx` is this card. The long timeline mockup and the 11 card view of the prototype show both.
- The timeline is the largest element. It is always one row, oldest to newest, centered on the screen in both directions. It has no heading and no add buttons.
- A fade to the page color always covers both sides of the play area, so cards never appear to slide under the rails. A row that does not fit between the fades scrolls, with round arrow buttons on the fades, level with the middle of the row. It starts in its middle. A swipe or the wheel also scrolls. A card dragged near an edge scrolls the row. The landing gap and the revealed card scroll into view.
- The hidden card waits small above the timeline. It grows to full size while dragged and does not move the timeline. The card size does not change during a turn, also not while players bet. A player who watches sees this card too, also after a late start or a reload. The `compact` layout has no room for it.
- A dragged card makes the neighbors slide apart and sway. A thin peach line marks the landing gap.
- A drop places the card and does not lock it. A locked card lies flat and still. The player can drag the placed card again. The arrow keys move it and Escape returns it to the hand. A drag released away from the timeline returns the card to where it started.
- The placed card sits 14px higher than the other cards, with a peach border and a small tilt. On the wide screen it tilts by 2 degrees, and on the compact screen it stays in line with the row. It settles once and then stays still.
- The artist and title fields are centered under the timeline, with peach send arrows. Lock in is centered under the fields. On the phone and wide screens its space is always reserved, so nothing moves when it appears. On the compact screen it takes its place when a card is placed.
- Only Lock in locks the card. Enter on the card moves focus to the button. Lock in drops the card flat with a short pop, closes guessing and starts the existing lock countdown, betting and reveal.
- The round title is in Bungee in the top left. A bordered tag is centered at the top: the turn and its timer, the next player on reveal, or the bet target. Sound and leave are 48px in the top right, and leave is red.
- The players are a stack of avatars in the bottom left: three avatars, a count, and a popover, like the member stack of the playlist page. The popover lists cards, artists guessed, songs guessed and tokens for each player, and marks the turn and the DJ. The data comes from `PlayerDTO` (`totalArtistsGuessed`, `totalTitlesGuessed`, `tokenCount`, `timeline`). The stack replaces the DJ and Turn pill. Chat and tokens are in the bottom right at the same height.
- Betting: the countdown sits above the timeline. A thin peach line marks each open gap, including the two outer ones, and is the drop and click target for a token, with a 44px hit area. Skip bet sits where Lock in sits. The mockup shows four slots, so every gap is on screen. A longer timeline scrolls to reach the outer gaps. The cards never move apart for a bet. Each line stands in the normal space between two cards, and an outer line stands at the edge of the first or last card. The round spot lies over the card edges and never over a year. It is a quarter of the card size and at least 44px. The line and the picture of a bettor grow with the card too. The line and the spot use `peach-ink`, which is dark enough on the light theme.
- Countdown and betting: a large clock over a draining bar sits above the timeline, peach for the 4 second countdown and red for the 30 second window. The tag reads "<player> locked in", then "Bet against <player>" for a bettor and "Betting on <player>" for everyone else. A round dashed drop spot sits on each open gap line. A dragged token, a click or the keyboard places the bet. A taken gap shows the bettor's picture with no token, and the locked card shows a "?". Targets show only to a player who can still bet. During the countdown they show only while a token is dragged.
- Phone keyboard: `components/phone-keyboard-fixes.tsx` runs on every page. Fields that carry the same `data-above-keyboard` value stay visible together above the keyboard. The same component makes Firefox on Android draw the page again after the keyboard closes.
- Safari cuts an element that has a CSS filter at its own box. A filtered element with a shadow needs padding as wide as the shadow, with negative margins when it takes part in the layout.
- Reveal: the revealed card is lifted with a green outline and sparkles, or a red outline when the placement is wrong. The result is a small toast with a few words, under the sound and leave buttons. The tag names the next player and DJ. The flip runs for 280ms. Reduced motion stops the flip and the sparkles.
- A locked row keeps room beside its end cards for the outer gaps. A side with nothing beyond it has no fade and no arrow there.
- The screen has three layouts, picked by `lib/game-screen-layout.ts` from the window size and the text size (`components/gameplay/game-stage.tsx`):
  - `phone`: the normal phone screen. The rules for "Below 768px" in this list are about this layout.
  - `wide`: from 768px. The header has the title, a 34px clock and one short instruction for each state. The timeline is at the exact center. The viewer's own cards sit at the bottom center on another player's turn. The arrows stand beside the cards and never on them. The cards stay together in betting. The token pile is one coin with the count.
  - `compact`: when the window divided by the text size is under 340px wide or under 600px high. Page zoom of 200% leads here on every device. One header row, the timeline centered on the placed card, the fields and one bottom row. On a very low screen (188x334) the bottom row can need a scroll.
- Text size: a hidden line of text shows how much the browser enlarges text (`hooks/use-text-scale.ts`). The cards grow with it. The text on a card then keeps its share of the card, so a year never leaves its card.
- The row has 44px of room outside its end cards. A fade ends where the row ends, so the first and last place are always free.
- Guess results stack on the right, up to three. Each stays for four seconds and leaves with the same motion as it came. The compact screen shows only the newest one, over the bottom row.
- Motion uses one curve, `--ease-out`, stays under 300ms and changes only `transform` and `opacity`. Reduced motion stops it. A drag writes a transform and renders the page only when the gap under the finger changes (`hooks/use-timeline-drag.ts`). Clocks render only themselves (`hooks/use-seconds-left.ts`).
- `components/logo.tsx` holds the only logo, `LogoLink`. It always moves and always leads home.
- `components/waveform.tsx` is the only drawing of the sound bars, on hidden cards and in the logo. It scales with its card. It follows the song level where one is known and moves gently where none is, as in room mode.
- Below 768px, while a card is being placed, the turn is plain text with no border: Bungee 22px, with the timer under it in Space Grotesk bold 32px. Countdown, betting and reveal keep the bordered tag. A long player name ends in an ellipsis.
- Below 768px a faded 12px owner label sits above the timeline. It moves up while a card is placed or revealed.
- Below 768px the viewer's own cards sit under another player's timeline (`components/gameplay/own-timeline-strip.tsx`): card color, rounded corners, dark outline, shadow and a Bungee year. The strip does not scroll and keeps one height. Up to 12 cards use one row of squares up to 42px. From 13 cards it uses two rows of squares up to 19px.
- Below 768px the dragged card is 0.72 of its size. While the finger is in the drop zone the card stays above the timeline row, and the finger position still picks the gap (`lib/gameplay-drag.ts`).
- Below 768px the artist and title fields sit 100px above the bottom of the screen, or 80px on a screen up to 780px high.

Sizes by width:

| | Phone | Tablet | Desktop (1440x900) |
| --- | --- | --- | --- |
| Timeline card | 160px | 168px | 260px, up to 340px on larger screens |
| Space between cards | 10px | 10px | 12px |
| Side fade | 48px | 72px | 110px |
| Hidden card waiting | 96px | 104px | 112px |
| Artist and title fields | half the width, 48px high | 240x48 | 220x44 |
| Lock in | 180x48 | 180x52 | 180x48 |

- Tablet: every target is at least 44px. The navigation rail collapses to a menu button on the game screen, and the voice rail stays. Four cards do not fit between the fades at 768px, so the two end cards pass under the fades and the arrows.
- Phone: a phone plays party mode only. The party mode controller screens are listed under "Party mode (story 59)" below. The phone game view of the prototype is a demo of the same layout, without a voice rail or a sound button.

Results:

- The approved picture of 2026-12-29 replaces the older results mockups. The parts live in `frontend/components/results`, and the TV uses the same podium and award panels.
- The title names the winners: `X wins`, `X and Y win`, `N winners`, or `Everybody wins` when all players share first place. `ResultsTitle` measures the text. Two names that do not fit become `2 winners`, and one long name is shortened. A round download button sits in the top right.
- The podium has one step for each place from 1 to 3, with every player of that place on it. A place that a tie skips has no step. `SharedPlacesPodium` shrinks all faces together when they do not fit the width.
- `Most artists` and `Most songs` are panels at the left and right with every leader. The places after the leaders are in a list below. A board where nobody scored says `Nobody guessed`.
- From 1024px wide and 480px high there are three columns. A list that does not fit scrolls inside its column, so the winners stay visible and nothing goes under the buttons. All sizes follow the CSS variable `--unit`, which comes from the width and height of the screen area.
- Smaller screens show the podium, then three buttons with the leaders of cards, artists and songs. A button selects the list below it. A second or third place with more than three players shows three pictures and a count. All winners stay on the podium.
- Play again is the filled accent button. Lobby is an outline button beside it.
- Reduced motion shows the podium at full height and hides the confetti.
- A phone has no voice rail on this screen. A headphones button beside the bottom buttons opens it.

Open before the build:

- The playlist name is not on the game screen mockups.
- Phone mockups open the navigation from a menu button. The button opens the bottom bar.
- Not drawn: the DJ view, round intro, audio check, pause, shared ranks, the settings, song picker and chat panels, and loading and error states. The TV and controller views belong to story 59.

## Waiting screen while the server starts

- The approved picture of 2026-12-29 is version 5 of the waiting screen. The parts live in `frontend/components/waiting-screen`.
- `watchServer` in `frontend/lib/server-wake.ts` sees every API request. `ServerWakeGate` in the root providers shows the screen and loads failed queries again once the server answers.
- Every size follows `--unit`, which grows with the screen up to the default song card of 168 pixels. The cards are the shared `SongCard`.

## App redesign mockups, batch 1

These dark theme mockups cover the app frame, the playlist screens, Explore and profile settings. The owner approved them on 2026-12-18 (`DECISIONS.md`). They replace the older `AppShell`, `YourPlaylists`, `PlaylistDetail`, `ExplorePlaylists` and `AccountSettings` files. New wording is listed in [design/UI_STRINGS.md](design/UI_STRINGS.md). All files are in `docs/design/source` and end in `.dc.html`. The 20 ready-made profile pictures are in `frontend/public/pictures`. The owner chose their close-up style on 2026-12-29.

| Screen | Phone (390x844) | Desktop (1440x900) |
| --- | --- | --- |
| Play menu | `RebuildShellPlayMobileDark` | `RebuildShellPlayDesktopDark` |
| Account menu | Design of 2026-12-29, see `/settings` below | Design of 2026-12-29, see `/settings` below |
| How to play | `RebuildShellHelpMobileDark` | `RebuildShellHelpDesktopDark` |
| Voice | `RebuildShellVoiceMobileDark`, `RebuildShellVoiceSettingsMobileDark` | `RebuildShellVoiceDesktopDark` |
| Game in progress and your turn | `RebuildShellGameBarMobileDark`, `RebuildShellGameBarTurnMobileDark` | `RebuildShellGameBarDesktopDark`, `RebuildShellGameBarTurnDesktopDark` |
| Import progress, reconnect notice, voice not joined | none | `RebuildShellNoticesDesktopDark` |
| `/playlists` | `RebuildLibraryMobileDark`, `RebuildLibraryEmptyMobileDark` | `RebuildLibraryDesktopDark`, `RebuildLibraryEmptyDesktopDark` |
| Create and join dialogs | `RebuildCreatePlaylistMobileDark`, `RebuildJoinPlaylistMobileDark` | `RebuildCreatePlaylistDesktopDark`, `RebuildJoinPlaylistDesktopDark` |
| `/playlists/[playlistId]` | `RebuildPlaylistMobileDark`, `RebuildPlaylistEmptyMobileDark` | `RebuildPlaylistDesktopDark`, `RebuildPlaylistEmptyDesktopDark` |
| Member list, invite code states and long title | `RebuildPlaylistMembersMobileDark`, `RebuildPlaylistMemberMenuMobileDark` | `RebuildPlaylistMembersDesktopDark`, `RebuildPlaylistMemberMenuDesktopDark`, `RebuildPlaylistCodeHoverDesktopDark`, `RebuildPlaylistCodeCopiedDesktopDark`, `RebuildPlaylistLongTitleDesktopDark` |
| Whole page, scrolled state and ban confirmation | `RebuildPlaylistFullMobileDark` (full length), `RebuildPlaylistSongsMobileDark` (scrolled), `RebuildPlaylistBanMobileDark` | `RebuildPlaylistBanDesktopDark` |
| Export and confirm dialogs | `RebuildPlaylistExportMobileDark` | `RebuildPlaylistExportDesktopDark`, `RebuildPlaylistConfirmsDesktopDark` |
| `/explore` | `RebuildExploreMobileDark`, `RebuildExploreEmptyMobileDark` | `RebuildExploreDesktopDark`, `RebuildExploreEmptyDesktopDark` |
| `/settings` | Design of 2026-12-29, see below | Design of 2026-12-29, see below |
| Two-step sign-in and account deletion | `RebuildSettingsTwoFactorMobileDark`, `RebuildSettingsBackupCodesMobileDark`, `RebuildSettingsDisableMobileDark`, `RebuildSettingsDeleteMobileDark` | `RebuildSettingsTwoFactorDesktopDark`, `RebuildSettingsBackupCodesDesktopDark`, `RebuildSettingsConfirmsDesktopDark` |
| Profile picture (older; the box `frontend/components/picture-dialog.tsx` with the 20 characters replaces them) | `RebuildAvatarPickerMobileDark`, `RebuildAvatarCropMobileDark` | `RebuildAvatarPickerDesktopDark`, `RebuildAvatarCropDesktopDark`, `RebuildAvatarSetDesktopDark` |

Tablet (768x1024) differs in the column count, the stacked playlist page and the settings layout: `RebuildLibraryTabletDark`, `RebuildPlaylistTabletDark` and `RebuildSettingsTabletDark`.

The settings page centres the picture, username, email and Save changes, with Delete account below. Two-step sign-in and Your data are round buttons beside that column on desktop and below it on tablet and phone. The two-step state is a badge on its circle.

### Type and button scale

| Type size | Use |
| --- | --- |
| 40px | Playlist name on desktop and tablet |
| 28px | Page title, and the playlist name on a phone |
| 20px | Section, card and dialog titles |
| 16px | Body text, inputs, card and row titles, large buttons |
| 14px | Buttons, tabs, labels, meta lines |
| 12px | Captions, tags, navigation labels |

| Button height | Use |
| --- | --- |
| 52px | The one lead action of a content area: Play, New lobby, an empty state action, a full-width phone action |
| 44px | Every other button, field, tab bar and icon button |
| 36px | Inside cards, banners and covers |

Only the leading action is filled (peach, Bungee, hard shadow). Other buttons are outlined with no shadow. Every action that looks like a button has an outline, including Edit playlist, Export cards and Leave playlist. Text-only actions are reserved for links. Destructive actions are red, with a red outline on the playlist page.

### Layout

Every screen shares one centred page container (1200px of content on desktop) and one page header. The settings page is one centred group. Playlist covers are exactly square. Card and row titles end in an ellipsis only after the space reserved for them. Desktop keeps the voice rail only while the account is in a group. The playlist page uses the full width with 24px gutters and shows every action without a menu. The invite code sits next to the title. Hovering it shows "Copy link", clicking it copies the invite link and shows "Link copied". A long title wraps beside the code on desktop. The code moves under the title when there is no room on tablet, and always sits under it on a phone. Members are a stack of three overlapping pictures with a +N count, at the right of the header on desktop and in the top row on tablet and phone. Clicking the stack opens the member list, a popover on desktop and a sheet on a phone. The list marks the owner. Each member is one row. For the owner, each row has three icon buttons: a three-dots button, Kick and Ban. The three-dots button opens a menu with the Read, Add songs and Remove songs permissions and their on or off state. Kick and Ban have an accessible name and a hover hint, and Ban is red. This is the only three-dots menu on the playlist page. Ban asks for a short confirmation first (a dialog on desktop, a sheet on a phone). Kick does not.

On a phone the page scrolls as a whole. The header, search and song actions scroll away with the content, and no list scrolls on its own. Only the bottom bar, and the game bar while a game is running, stay fixed. Dialogs and sheets can scroll their own content.

The library and Explore share one grid: two columns on a phone, three on a tablet and five from 1200px. Playlist cards use the title color and a square four-tile cover. The create dialog asks for a name and one of eight preset colors: mauve, peach, pink, green, blue, yellow, teal and red. Create, join, export, leave and ban open dialogs on desktop and sheets on a phone.

## App redesign mockups, batches 2 to 6 and party mode

The owner approved these dark theme mockups on 2026-12-18 (`DECISIONS.md`), set by set in the order of the batches below. They replace the older files for the same screens. The light theme maps color for color from the dark theme. All files are in `docs/design/source` and end in `Dark.dc.html`. New wording is listed in [design/UI_STRINGS.md](design/UI_STRINGS.md). Guest join and party mode also need a backend that does not exist.

Density is the owner's call. A screen is not shrunk or made calmer without a before and after comparison that the owner approves.

In the tables, a frame name is followed by its sizes. D is desktop (1440x900), P is phone (390x844), F is the whole phone page where it is taller than the screen, T is tablet (768x1024) and TV is 1920x1080. A file name is the frame name, then `Desktop`, `Mobile`, `FullMobile` or `Tablet`, then `Dark`. TV frames have no size word. Landing, about and credits are full page captures that scroll.

App pages use the labelled rail of batch 1 on desktop and the bottom bar on phone. The lobby and game screens use the same labelled rail on desktop. In a phone game the bar opens from the menu button. Sign in, invite, public and error pages have their own header.

### Batch 2: edit playlist, add song, song page and import

Authoritative variants: add song uses the larger original frames, with the 520px song card. The song page and edit song use the larger original frames. Import uses the in-between density, a column of about 1016px with 28px titles. The import from playlist select and confirm frames are unchanged. The smaller redraws are not approved.

| Route | Frames |
| --- | --- |
| `/playlists/[playlistId]/edit` | `RebuildEditPlaylist` D P F T, `RebuildEditPlaylistBusy` D P F, `RebuildEditPlaylistDelete` D P, `RebuildEditPlaylistDeleteError` D P, `RebuildEditPlaylistErrors` D P F, `RebuildEditPlaylistLoading` D P, `RebuildEditPlaylistMembers` D P, `RebuildEditPlaylistNoName` D P F |
| `/playlists/[playlistId]/import` | `RebuildImportChooseSource` D P T |
| `/playlists/[playlistId]/import/from-playlist` | `RebuildImportSelect` D P F, `RebuildImportSelectEmpty` D P, `RebuildImportSelectError` D P, `RebuildImportSelectLoading` D P, `RebuildImportSelectNoMatch` D P, `RebuildImportSelectPicked` D P F |
| `/playlists/[playlistId]/import/from-playlist/[sourceId]` | `RebuildImportConfirm` D P F, `RebuildImportConfirmAdding` D P F, `RebuildImportConfirmEmpty` D P, `RebuildImportConfirmError` D P, `RebuildImportConfirmFailed` D P F, `RebuildImportConfirmLoading` D P |
| `/playlists/[playlistId]/import/youtube` | `RebuildImportDailyLimit` D P F, `RebuildImportDone` D P F, `RebuildImportFound` D P F, `RebuildImportLink` D P, `RebuildImportLinkError` D P, `RebuildImportProgress` D P F, `RebuildImportProgressStale` D P F, `RebuildImportProgressStarting` D P, `RebuildImportReading` D P, `RebuildImportStarting` D P F, `RebuildImportTooLarge` D P F |
| `/playlists/[playlistId]/songs/[songId]` | `RebuildSong` D P T, `RebuildSongConfirmed` D P, `RebuildSongConfirming` D P, `RebuildSongEdit` D P F, `RebuildSongEditBusy` D P F, `RebuildSongEditConflict` D P F, `RebuildSongEditInvalid` D P F, `RebuildSongEditManual` D P F, `RebuildSongLoading` D P, `RebuildSongNeedsReview` D P, `RebuildSongRemove` D P, `RebuildSongReport` D P, `RebuildSongReportError` D P, `RebuildSongReportFailed` D P |
| `/playlists/[playlistId]/songs/add` | `RebuildAddSongAdding` D P F, `RebuildAddSongEmpty` D P, `RebuildAddSongLink` D P T, `RebuildAddSongLinkFailed` D P, `RebuildAddSongLinkFetching` D P, `RebuildAddSongLinkInvalid` D P, `RebuildAddSongLinkRejected` D P, `RebuildAddSongManual` D P F, `RebuildAddSongNoResults` D P, `RebuildAddSongResults` D P F, `RebuildAddSongReviewBusy` D P F, `RebuildAddSongReviewEditable` D P F T, `RebuildAddSongReviewFailed` D P F, `RebuildAddSongReviewLocked` D P F, `RebuildAddSongReviewNameError` D P F, `RebuildAddSongReviewUnlocked` D P F, `RebuildAddSongReviewYearError` D P F, `RebuildAddSongSearch` D P F T, `RebuildAddSongSearching` D P |

### Batch 3: history and game views

| Route | Frames |
| --- | --- |
| `/groups/[groupId]` | `RebuildGameAudioCheck` P T, `RebuildGameAudioCheckFixed` D, `RebuildGameAudioCheckHost` D, `RebuildGameAudioCheckListening` D, `RebuildGameAudioCheckNoSound` D, `RebuildGameAudioCheckNobody` D, `RebuildGameAudioCheckReady` D, `RebuildGameAudioCheckShare` D, `RebuildGameAudioCheckSwitchDj` D, `RebuildPanelChat` D P, `RebuildPanelCustom` D P, `RebuildPanelLeave` D, `RebuildPanelMakeAdmin` D, `RebuildPanelMemberMenu` D P, `RebuildPanelMinimumPlayers` D, `RebuildPanelRemove` D, `RebuildPanelSettings` D P, `RebuildPanelSettingsGuest` D, `RebuildPanelTier` D P, `RebuildPanelTwoPlayers` D P, `RebuildPanelUnavailable` D |
| `/history` | `RebuildHistory` D P T, `RebuildHistoryEmpty` D P |
| `/history/[summaryId]` | `RebuildHistoryDetail` D P T, `RebuildHistoryUnavailable` D |
| `/sessions/[sessionId]` | `RebuildGameBetting` P T, `RebuildGameChat` D T, `RebuildGameDj` D T, `RebuildGameEnded` D, `RebuildGameForbidden` D, `RebuildGameLeaveConfirm` D P, `RebuildGameLoadError` D P, `RebuildGameLoading` D, `RebuildGamePauseShare` D, `RebuildGamePauseWaiting` D, `RebuildGameReconnecting` D, `RebuildGameReveal` P T, `RebuildGameRoundIntro` D P T, `RebuildGameTokenEarned` D, `RebuildGameTurnNotice` D |
| `/sessions/[sessionId]/results` | `RebuildGameResultsTie` D P |

### Batch 4: sign in, invite, public and error pages

| Route | Frames |
| --- | --- |
| `/about` | `RebuildPublicAbout` D P |
| `/credits` | `RebuildPublicCredits` D P |
| `/copyright` | no frame of its own; the panel layout of `/contact` |
| `/forgot-password` | `RebuildAuthForgot` D P, `RebuildAuthForgotError` D P, `RebuildAuthForgotSending` D P, `RebuildAuthForgotSent` D P |
| `/groups/join/[inviteCode]` | `RebuildInviteGroup` D P, `RebuildInviteGroupFull` D P, `RebuildInviteGroupInvalid` D P, `RebuildInviteGroupLoggedOut` D P, `RebuildInviteGroupNameError` D P, `RebuildInviteGroupOtherLobby` D P, `RebuildInviteGroupPicture` D P, `RebuildInviteGroupRemoved` D P, `RebuildInviteGroupStarted` D P |
| /login (second step) | `RebuildAuthTwoStep` D P, `RebuildAuthTwoStepBackup` D P, `RebuildAuthTwoStepError` D P |
| `/login` | `RebuildAuthLogin` D P, `RebuildAuthLoginBusy` D P, `RebuildAuthLoginError` D P, `RebuildAuthLoginGoogleError` D P, `RebuildAuthLoginGoogleExists` D P, `RebuildAuthLoginLocked` D P, `RebuildAuthLoginResent` D P, `RebuildAuthLoginUnverified` D P |
| `/oauth2/redirect` | `RebuildAuthRedirect` D P |
| `/playlists/join/[inviteCode]` | `RebuildInvitePlaylist` D P, `RebuildInvitePlaylistError` D P, `RebuildInvitePlaylistInvalid` D P, `RebuildInvitePlaylistJoining` D P, `RebuildInvitePlaylistLoggedOut` D P, `RebuildInvitePlaylistPicture` D P |
| /register (after submit) | `RebuildAuthRegisterDone` D P |
| `/register` | `RebuildAuthRegister` D P, `RebuildAuthRegisterError` D P, `RebuildAuthRegisterFailed` D P, `RebuildAuthRegisterPaused` D P |
| `/reset-password` | `RebuildAuthReset` D P, `RebuildAuthResetDone` D P, `RebuildAuthResetExpired` D P, `RebuildAuthResetMismatch` D P |
| `/verify-email` | `RebuildAuthVerified` D P, `RebuildAuthVerifyExpired` D P, `RebuildAuthVerifying` D P |
| `error.tsx` | `RebuildPublicError` D P |
| `global-error.tsx` | `RebuildPublicAppError` D P |
| `not-found.tsx` | `RebuildPublicNotFound` D P |

### Batch 5: landing page and guest join

| Route | Frames |
| --- | --- |
| `/` | `RebuildLanding` D P |
| `/join` | `RebuildGuestJoinCode` D P, `RebuildGuestJoinFull` D P, `RebuildGuestJoinIdentity` D P, `RebuildGuestJoinNameError` D P, `RebuildGuestJoinStarted` D P, `RebuildGuestJoinWaiting` D P, `RebuildGuestJoinWrongCode` D P |

The landing page also has Play in three steps with screenshots and a FAQ, which `RebuildLanding` does not draw. `FRONTEND_CONTENT.md` holds their copy. The screenshots are in `app/(marketing)/(landing)/screenshots`.

### Batch 6: admin

| Route | Frames |
| --- | --- |
| `/admin` | `RebuildAdminDashboard` D P, `RebuildAdminDashboardAlerts` D P, `RebuildAdminDashboardBottom` P, `RebuildAdminDashboardEmpty` D P, `RebuildAdminDashboardScrolled` P |
| `/admin/audit` | `RebuildAdminAudit` D P, `RebuildAdminAuditBottom` P, `RebuildAdminAuditEmpty` D P |
| `/admin/backfill-queue` | `RebuildAdminQueue` D P, `RebuildAdminQueueBottom` P, `RebuildAdminQueueEmpty` D P, `RebuildAdminQueueScrolled` P, `RebuildAdminQueueSongs` D P, `RebuildAdminQueueSongsEmpty` D P, `RebuildAdminQueueSongsScrolled` P |
| `/admin/backfill-queue/[stage]` | `RebuildAdminQueueStage` D P, `RebuildAdminQueueStageEmpty` D P, `RebuildAdminQueueStageScrolled` P |
| `/admin/reports` | `RebuildAdminReports` D P, `RebuildAdminReportsEmpty` D P, `RebuildAdminReportsScrolled` P |
| /admin/songs, /admin/backfill-queue | `RebuildAdminConfirms` D |
| `/admin/songs` | `RebuildAdminSongDeleteDialog` P, `RebuildAdminSongDetail` D P, `RebuildAdminSongDetailBottom` P, `RebuildAdminSongDialogs` D, `RebuildAdminSongMergeDialog` P, `RebuildAdminSongYearDialog` P, `RebuildAdminSongs` D P, `RebuildAdminSongsBottom` P, `RebuildAdminSongsEmpty` D P, `RebuildAdminSongsProposals` D P |
| `/admin/songs/recheck` | `RebuildAdminRecheck` D P, `RebuildAdminRecheckConfirm` D P, `RebuildAdminRecheckEmpty` D P, `RebuildAdminRecheckFailed` D, `RebuildAdminRecheckNoSelection` D, `RebuildAdminRecheckResult` D P |
| all admin routes | `RebuildAdminStates` D P, `RebuildAdminStatesBottom` P, `RebuildAdminStatesScrolled` P |
| any /admin route | `RebuildAdminOnly` D P, `RebuildAdminTwoFactor` D P |

Report actions, the report dialog, the Content tab of `/admin/reports` and its account suspension controls have no mockup, and neither do the suspended-account steps on `/login`. They reuse `ModalSurface`, the `lib-btn`, `lib-tabs` and `lib-icon-btn` classes, and the song report queue layout.

### Party mode (story 59)

Party mode is in-room play. A TV is optional: the host turns it on in the lobby settings and chooses a joined member. The DJ is a player, rotating by default or fixed, set in the host's game settings as in online play. The DJ never places a card, guesses or bets. Every other member joins by the 4-letter code on any device, so the controller screens exist for desktop, tablet and phone. There is no paired device and no pairing code. The TV and controller game screens are the approved game screens with only the inapplicable controls removed, and the controllers use the same full-size timeline, up to 20 cards, with no miniature cards. See `DECISIONS.md` (2026-12-18).

| Screen | Frames |
| --- | --- |
| Lobby game settings (play mode, DJ mode, cards to win) | Replaced by the picture approved on 2026-12-29. Older frames: `RebuildPartySettings` D, `RebuildPartySettingsFixed` D |
| TV | Replaced by the pictures approved on 2026-12-29. Older frames: `RebuildPartyTvLobby` TV, `RebuildPartyTvTurn` TV, `RebuildPartyTvBetting` TV, `RebuildPartyTvReveal` TV, `RebuildPartyTvGameOver` TV |
| Controller lobby | `RebuildPartyPlayerLobby` D P T |
| Controller, waiting for another player's turn | `RebuildPartyPlayerWaiting` D P |
| Controller, your turn | `RebuildPartyPlayerTurn` D P T, `RebuildPartyPlayerTurnLong` D P, `RebuildPartyPlayerDropped` D P T, `RebuildPartyPlayerTurnDjOffline` D P |
| Controller, betting | `RebuildPartyPlayerBet` D P T, `RebuildPartyPlayerBetLong` D P, `RebuildPartyPlayerBetPick` D P T, `RebuildPartyPlayerBetTaken` D P, `RebuildPartyPlayerBetLocked` D P, `RebuildPartyPlayerBetActive` D P, `RebuildPartyPlayerBetSkipped` D P, `RebuildPartyPlayerBetNoTokens` D P |
| Controller, reveal and game over | `RebuildPartyPlayerReveal` D P T, `RebuildPartyPlayerRevealBetWon` D P, `RebuildPartyPlayerRevealBetLost` D P, `RebuildPartyPlayerGameOver` D P |
| DJ screens | `RebuildPartyDjPlay` D P, `RebuildPartyDjWait` D P |
| DJ skips the song | `RebuildDjSkipPlay` D P, `RebuildDjSkipConfirm` D P, `RebuildDjSkipNotice` D P, `RebuildDjSkipNone` D P |

The TV screens live in `frontend/components/tv`. Every size is a multiple of `--unit`, one part of a 1920 by 1080 screen, so the same layout fits any TV browser from 960x540 to 3840x2160 without scrolling. `largestCardLayout` tries one, two and three rows for the timeline and takes the largest card, with a preference for fewer rows. One extra place is always kept for the hidden card, so the layout does not jump. The song card keeps its proportions. The player list has two rows from 9 players. The hidden card glides to a new place, and reduced motion turns that off. `useWakeLock` keeps the screen on where the browser allows it.

The TV is a display and not a player. The host plays from their own phone or laptop. The TV shows a small tag with the DJ's name. Betting on a controller is the normal timeline. The player moves a token into a gap and then presses Lock in. The token moves freely until locked, and a locked token is final. Skip bet sits under Lock in. The DJ never bets. The DJ can skip a hidden song up to 3 times per game: Skip song sits in its own row under the Now placing panel, away from Open on YouTube, and opens a confirm sheet (phone) or dialog (desktop) with a reason (Broken link, Not suitable, Song was leaked). Other players see the toast Song skipped. New song coming up. with no title and no year. The first player to lock a token into a gap takes that gap, as in the board game. A gap another player took shows "<name> took that gap. Pick another." On a phone, Lock in sits directly under the timeline and the artist and title fields sit at the bottom of the page.

### Design choices

- Edit playlist has no members column. The picture stack in the header opens the same member list as the playlist page, with permissions, Kick and Ban. `FRONTEND_CONTENT.md` follows this.
- Edit playlist is one centered column, 800px wide on desktop. The title is 28px. A 160px cover sits beside the name and title color, with a compact Change cover button under it. The description box is about four lines. Public playlist is one compact row. Save changes (52px) and Cancel sit side by side at their natural width. Delete playlist is a small outlined button below a divider. Tablet uses the same layout.
- The invite link is the invite code chip of the playlist page.
- Country and color are always visible on review and edit song. There is no "Advanced details" fold.
- Editable fields have a yellow border. Red marks only a wrong field.
- Import source picking uses playlist cards with a selected state. Own and public playlists stay in one grid.
- The empty source state has an Explore button, and the empty confirm state has "Pick another playlist". Neither button exists in the code.
- History shows games and players as cards in place of the tables. The history list is paged at 20 games, and the card grid scrolls.
- Audio check players are square cards. Lobby panels open as dialogs on desktop and bottom sheets on phones. The difficulty choice is four square cards.
- Settings in the lobby follow the picture approved on 2026-12-29, not the older party settings frames. The box is `frontend/components/lobby/lobby-settings-panel.tsx`: a two-way switch for the DJ, a button and list for a fixed DJ, and a number field with minus and plus for cards to win. On a screen up to 340px wide, also at 200% zoom, the player button moves under the switch.
- A phone has the round scroll arrows on the timeline when the row does not fit. A swipe scrolls it too.
- Phone betting: the cards keep their size. In a long row the player swipes to reach the betting spots.
- Every pop-up, menu and bottom sheet contains `BackClosesPopUp`, so the Back button of Android acts like Escape and closes it first. Every bottom sheet and the menu of the game screens also close with a slide down (`hooks/use-slide-down-to-close.ts`).
- The sign in, invite and error pages have no centred card.
- "Start a game" signs a visitor in first when needed, then opens a new group lobby.
- The footer keeps the current links. The phone footer hides the same links the app hides today.
- The admin rail has one Admin item. The five sections are tabs at the top of each admin page, in the order and with the icons of `lib/admin-navigation.ts`. Phone tabs are Dashboard, Queue, Songs, Reports and Audit, and they scroll with the page. On phone, Admin opens from the Account sheet, so Account is active in the bottom bar. Recheck belongs to Songs, and a queue stage belongs to Queue.
- Admin page subtitles are removed on the dashboard, song catalog, backfill queue, recheck and queue stage pages. Song detail is a 920px drawer in two columns on desktop and a full page on phone. Stored values are open. Tables become stacked rows on phone. The recheck action bar is docked.

### Not drawn

- Light theme mockups. None are drawn. The light theme maps color for color from the dark theme and needs no approval step.
- Hover and focus states.
- Tablet versions of the batch 4, 5 and 6 pages, and of most lobby panels, dialogs and error states.
- The moving waveform on public pages. It is deferred with no date and blocks nothing.
- Privacy, terms, copyright and contact pages.
- Lobby and game screens for a guest after the host starts.
- Generated set review. The build has no such screen, and `GAME_DESIGN.md` keeps the song pool hidden.
- Away widget and away turn banner. The batch 1 `RebuildShellGameBar` frames cover them.
- A tag on the song page for a verified song, and a message for a failed song removal. The code has neither.

### Open questions

- Guest play does not exist yet. The approach is decided (`DECISIONS.md`, 2026-12-18) and the draft task breakdown is in `TASKS.md` under story 59. Guests join by the 4-letter code only. The logged-out group invite page (`RebuildInviteGroupLoggedOut`) shows Log in to join and Not now, with no guest button.
- The invite preview returns only a member count. The full, started and removed states show before the join attempt in the mockups, and the app learns of them only after it.
- Member avatar URLs accept Google profile images only. An account that joins by an invite shows the picture it chose in its profile.
- Two-step sign-in has six digit boxes and a separate backup code view. The page has one field for both.
- `MANUAL_ENTRY` songs go to the edit form, which has no confirmation, report or Remove. The mockups and `FRONTEND_CONTENT.md` follow this.
- A queue add that fails in part shows a toast on the playlist page. A started import with a finished job that cannot be read by id has no error state.
- Should the Reports tab show the open report count? The layout does not fetch it.
- Should the report detail panel list every open report in its free space? The page shows only the latest one.
- Should the song drawer keep stored values collapsed?
- Party mode: the TV shows nothing about correctness before the reveal. The TV and DJ chat and voice rule is not decided.
- Party mode: the play mode switch is for allowlisted accounts only. Other accounts see party mode with no switch.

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

The group lobby (including its loading and error states) and every round phase of the game session fill the viewport, without scrolling on desktop and tablet, occupying the `(app)` layout's single scroll container and clipping overflow. Corner elements (round title, notices, sound-enable button) anchor to the viewport edges. `computeGameScreenLayout` (`frontend/lib/game-screen-layout.ts`) picks the layout and one card size from the window size and the text size. The timeline flows cards in non-overlapping rows and steps scroll buttons by the measured card width. Card titles and artists use `FitText` (`frontend/components/gameplay/fit-text.tsx`), which fills its parent container, wraps up to three lines, and shrinks font size only when needed so titles never truncate, with a 12 px minimum. On short laptop heights up to 700 px, the session page uses tighter vertical padding and gaps and hides the idle card labels so the guess fields stay visible without scrolling. The playlist picker modal, chat panel, voice rail member list, and timeline track keep their own internal scroll, while the results page scrolls normally.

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
| `/settings` | `RebuildSettingsMobileDark`, `RebuildSettingsTabletDark`, `RebuildSettingsDesktopDark`, `RebuildSettingsEmailDesktopDark`, `RebuildSettingsTwoFactorMobileDark`, `RebuildSettingsTwoFactorDesktopDark`, `RebuildSettingsBackupCodesMobileDark`, `RebuildSettingsBackupCodesDesktopDark`, `RebuildSettingsDisableMobileDark`, `RebuildSettingsConfirmsDesktopDark`, `RebuildSettingsDeleteMobileDark` |

The `/settings` route covers profile management, personal data export, two-step sign-in setup and disable, and account deletion. Its layout is two columns from 768px and one column below, as approved on 2026-12-29 (`DECISIONS.md`). That design replaces `RebuildSettingsDesktopDark`, `RebuildSettingsTabletDark` and `RebuildSettingsMobileDark` for the page, and `RebuildShellAccountDesktopDark` and `RebuildShellAccountMobileDark` for the account menu. The dialogs keep their mockups. The `.profile-*` rules in `globals.css` hold the parts that the menu and the page share. Their text sizes use `rem`, so they follow the text size of the browser. The earlier `AccountSettingsDark.dc.html` and `AccountSettingsLight.dc.html` four-card layout is superseded. Deletion requires explicit typed confirmation matching the current username.

## Motion and large text

`globals.css` holds one curve, `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, for every short motion. Pages rise by 10px in 300ms after a navigation and stay still on a filter change. Dialogs and sheets take 220ms and 280ms to open and less to close. Buttons shrink to 97% while pressed. Only opacity and offsets move. The one exception is the row height of a landing question, which goes from `0fr` to `1fr`. Reduced motion removes the movement.

Pages stay usable at 200% zoom (195x422 for a phone and 720x450 for a computer) and with text at 160%. Boxes that hold text use a minimum height, and rows wrap.

## Game history

`/history` uses `GameHistoryDark.dc.html` and `GameHistoryLight.dc.html`. `/history/[summaryId]` uses `GameHistoryDetailDark.dc.html` and `GameHistoryDetailLight.dc.html`. The history list shows core-backed totals, a paginated table, and explicit loading, error, and empty states. The detail view shows participant-only results, shared ranks, departed or deleted players, and interruptions. The earlier generated-song review state is superseded: Confirm stores a tier and Start selects the hidden pool.
