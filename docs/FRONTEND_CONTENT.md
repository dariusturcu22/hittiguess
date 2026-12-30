# FRONTEND_CONTENT.md: Frontend Content Specifications

This specification defines the data, states, and actions each frontend view needs, independent of visual styling. Design mockups govern appearance, while implemented views follow the API contracts in [SYSTEM_REFERENCE.md](SYSTEM_REFERENCE.md) and the rules in [GAME_DESIGN.md](GAME_DESIGN.md). Every player screen works on a phone, a tablet and a computer.

## Existing pages

### Landing (`/`)

Public, unauthenticated. No live data. In order, the page shows the hero with calls to action to register, join with a code, sign in and open How to play; How a round works; Start in a minute with screenshots; three highlights; the FAQ; a closing call to action; and the footer.

The hero says `Think you know music? Prove it.` and `Hear a song. Guess the year. Beat your friends.`

How a round works has four stops:

| Stop | Text |
| --- | --- |
| DJ hits play | Out loud, for everyone. |
| You place it | Older or newer than your cards? |
| Others bet | If they think you're wrong. |
| Reveal | Right? You keep it. Wrong? They can steal it. |

Start in a minute shows one screenshot per step, in the light or dark theme of the page:

1. Open a lobby: Pick easy, medium, hard or your own playlist.
2. Share the code: Friends join on their phones. No account needed.
3. Press start: And see who really knows music.

The highlights:

| Heading | Text | Picture |
| --- | --- | --- |
| Got a playlist? | Now it's a game. | Three playlists (Road trip, 90s night, House party) on the playlist card of the app. The covers are invented and made of CC0 photos from StockSnap. Real album art is never used, because it belongs to the artists and labels. |
| Don't trust your friends. | Bet against them and steal their card. | A song card and a hidden card with the coin of the game between them |
| Bring everyone. | Up to 16 players. Nothing to install. | 16 of the ready-made player pictures |

The closing call to action says `Ready to prove it?` and `Your friends are waiting.`

The FAQ is headed `Questions`. Each question is a button and its answer opens under it. The answers stay in the HTML while closed, and all of them show when scripts are off:

| Question | Answer |
| - | - |
| Is it free? | Yes. There are no paid plans and nothing to buy. |
| Are there ads? | hittiguess shows no ads. Songs play on YouTube, which can show its own ads there. |
| Do I need an account? | The person who opens a lobby needs an account. Friends can join a game in the same room with the 4-letter code, without one. |
| Which browsers work? | A game in one room runs in the browser on a phone or computer, with nothing to install. Online play from separate places is open to invited accounts only and needs Chrome or Edge on a Windows computer or a Mac. |
| Where does the music play? | On YouTube. The DJ opens the song in the YouTube page or app and plays it out loud for the room. hittiguess has no player of its own. |

### Login, Register, Forgot password (`(auth)`)

Public, unauthenticated. Both pages show the Google button first, then `or with email` and the form. Two tabs, `Log in` and `Create account`, switch between them. Login provides email and password fields, Remember me and a link to forgot-password. Register is headed `Sign up` and provides name, email, password, repeat password and the age and terms checkbox. A finished sign-in opens the Play page, or the page the visitor came from. Forgot password requests a reset email, and reset-password accepts the token and new password. Verify-email handles registration tokens. Both flows show pending, success, and failure states. Accounts with two-factor authentication transition to a second step for a 6-digit TOTP code or an unused backup code. This applies to password and Google sign-in. After Google sign-in, the login page opens that second step directly. A failed Google sign-in returns to the login page, which shows one error toast. A suspended account that signs in with its password sees "This account is suspended." and a "Download or delete my data" button. A suspended Google sign-in opens the data step directly. With two-factor on, a code field and Continue come first. The data step offers Download my data, Delete account with a confirmation, and Back to login.

### OAuth2 redirect (`/oauth2/redirect`)

Transient handoff screen showing loading while the OAuth2 flow completes and redirects into the app. A failed handoff returns to login with feedback.

### Play (`/play`)

Authenticated, and the first page after every sign-in. The logo and the first menu entry lead here. `Enter code` takes the 4-letter code of a game in four boxes: typing, pasting, deleting and code suggestions work as in one field, small letters are accepted, and other signs are ignored. `Join game` opens the lobby. `New game` with `Start lobby` opens a new lobby. A wrong code, a full or started game and too many tries each have their own short message. A player who is already in a lobby sees `Your lobby`, its code and `Back to lobby` instead of both choices.

### Guest join (`/join`)

Public. A guest enters the code in the same four boxes, then picks a name and one of the 20 ready-made pictures and joins. An invite link opens the second step directly. The code is checked before the second step, so a wrong code, a full game and a started game are reported at the boxes, in red. A signed-in account can join as itself. A guest who still holds a seat is asked to rejoin and can answer `Not now` to enter another code.

### Playlist list (`/playlists`)

Authenticated. The page title is `Your playlists`. The New playlist and Join a playlist actions sit beside the title on desktop and in one row above the search field on a phone. Cards show a square four-tile cover, the playlist name in its title color, and the song count. All, Owned, Joined, and Saved tabs with counts filter the cards and combine with name search. All combines membership playlists and saved public playlists without duplicate cards. Creating a playlist opens a dialog with a name field and eight preset colors, then opens the new playlist on success. Joining opens a dialog that accepts an invite code or an invite link. Loading, error, empty-library, empty-filter, and no-search-results states stay distinct. Saving a public playlist does not grant membership.

### Playlist detail (`/playlists/[playlistId]`)

Authenticated and playlist-access-gated. Shows the cover, the name in its title color, the invite code beside the title (or under the title when there is no room, and always under it on a phone), song count, owner, creation date, description, and the member stack. Hovering the invite code shows `Copy link`, clicking copies the invite link and shows `Link copied`, and a copy failure shows a toast. The member stack opens the member list as a popover on desktop and a sheet on a phone. Each member row shows the display name, the owner crown, or the join month. For the owner, each non-owner row has three icon buttons: a permissions menu with Read, Add songs and Remove songs, Kick with a hover hint, and Ban with a hover hint. Kick acts at once; Ban asks for a short confirmation first. The actions are Play (the lead action), Edit playlist, Export cards and Leave playlist. A visitor of a public playlist sees only Play, Export cards and Report. Edit is for the owner, Leave is for members, and adding, importing and removing songs follow the member's permissions. A failed Leave or Remove says so in its dialog. Play saves the playlist in the lobby at once; the song pop-up opens only when saving fails. Play opens a new lobby or offers to use the current lobby, and states when that lobby is mid-game. Leave playlist asks for confirmation. Add a song and Import are direct actions, not a menu. Export cards asks for the card side (Answer side only, QR side only, or Both sides, two-sided printer) and the paper size (A4, Letter, Legal, A3, A5, or Tabloid), then prints or downloads the PDF. It says that songs with no year are not printed. Editing belongs to the dedicated Edit playlist route. Songs arrive 50 at a time, and Load more songs appends the next page. The server searches title and artist across the whole playlist. A review banner links to the first song that needs review, and an import banner links to the running import. Each song row shows its index, title, artist names, a tag for every year that is not verified (`Needs review`, `Manual entry` or `Year not confirmed`), release year or `No year`, official YouTube video duration, View or Edit song details, and Remove from playlist. Remove asks for confirmation first. A missing creation date is omitted and a missing duration leaves the cell empty. Empty, loaded, importing, attention-needed, and no-search-results states stay distinct.

### Song detail (`/playlists/[playlistId]/songs/[songId]`)

Authenticated and playlist-access-gated. Shows metadata, verification status, and `Added by <name>`, the account that added the song to this playlist. The line is hidden when nobody is known. A song with no year says `No year`, and its edit form starts with an empty year. A reviewed song with medium or high confidence says `Year not confirmed`. Reports are available for every status except `MANUAL_ENTRY`. `NEEDS_REVIEW` also offers confirmation. A `MANUAL_ENTRY` song opens the edit form, which has no confirmation, report or Remove. `UNVERIFIED` and `MANUAL_ENTRY` allow metadata editing only when the caller has write access to every playlist containing the shared song; `VERIFIED` and `NEEDS_REVIEW` remain read-only. Removing a song from a playlist is separate from editing its shared metadata.

### Add song (`/playlists/[playlistId]/songs/add`)

Authenticated and playlist-access-gated. The primary path searches the shared catalog and queues matches for explicit addition to the playlist. The secondary path accepts a YouTube link or ID and fetches title, main/featured artist lists, year, color, confidence, and verification status. A new `VERIFIED` result saves to the shared catalog as soon as details return, while Add still controls playlist membership. Other previews stay temporary until submission. Matching previews can be reused for 10 minutes without another pipeline call. Distinct states cover idle, fetching, verified, review-needed, manual input, rejected submissions, and transport failures. Genre enrichment is dropped, and country is not returned by this metadata response.

### Join by invite (`/playlists/join/[inviteCode]`)

Authenticated. Previews the playlist before joining, including cover, name, song count, member preview, and a per-playlist display-name and avatar step. Redirects into the joined playlist on success, shows an error on failure, and refuses banned users.

## Playlist discovery, import, and editing

### Explore public playlists

Authenticated. Public playlist cards show their owner and song count and open playlist detail. All, Saved, and Not saved tabs combine with a search on playlist name and owner. The grid uses two columns on a phone, three on a tablet and five on desktop. The server applies the search and filter and returns one page at a time; Load more appends the next page. Each card has a Save or Saved button. Save adds a public playlist to the library without granting membership and shows a `Saved` toast. A press on Saved removes it from the library again. Loading, error, empty-catalog, empty-filter, and no-search-results states stay distinct; a search with no matches shows `No matches` and Clear search.

### Import playlist

Reached from Playlist detail's Import action and from the Import a playlist action in the empty state, with two sources:

- **From YouTube**: Paste a playlist link to start the background import. Rows start with raw video titles and channel names, then show `identifying`, `dating`, `resolved`, `already-known`, or `unresolved`. Identification runs concurrently; fast-tier years are provisional and patient processing rechecks them. Songs join the playlist as each resolves. Leaving the page does not cancel the job; the sidebar progress icon and toast reopen it. Polling runs no faster than every 5 seconds. The 200-song import cap and 500-song daily quota produce explicit limit feedback. Duplicate uploads reuse the existing song.
- **From an existing playlist**: Pick an owned, joined, or public playlist. Public playlists arrive one page at a time, searched by the server, with a Load more public playlists button. Every song copies over immediately without fetching because each is already a resolved catalog row. This path is synchronous and needs no background progress state.

### Edit playlist

Reached from Playlist detail, owner only. Displays cover image, name, title color (the same `color` field used elsewhere, not a separate cover color), description, `isPublic`, and a stack of member pictures in the header. The stack opens the same member list as Playlist detail, with each member's `canRead`, `canWrite`, and `canDelete` grants plus kick/ban eligibility. The page has no members column. Actions: change the cover by clicking the cover itself (no separate control), edit name, pick title color, edit description, toggle public, save/cancel, delete playlist. Member-row actions: toggle each of the three grants independently, kick (ends membership, allows rejoin via invite), and ban (ends membership, blocks rejoin). Name and color editing belong to this route.

## Gameplay and group views

### Group lobby

Shows group-specific member identities, the host's crown, and the 4-letter join code, which is the largest element. Copy link, Chat (with an unread count) and Settings sit under the code, then Start game. After a copy the button turns green for two seconds, with a check mark and `Copied!`. A red Leave lobby button and the playlist button stay at the edges. On a phone the leave button reads Leave. The playlist button shows the chosen difficulty as Easy, Medium or Hard, or the playlist name with its song count, which hides below 300px. The hint "Choose your playlist" shows only while nothing is chosen. On desktop and tablet the players circle the center together once in 300 seconds, hold still while a player is under the pointer or has its menu open, and do not move under reduced motion. A phone shows them in a still grid with the free seats (16 in room mode, 8 in remote mode), keeps the bottom menu in view, and opens the voice rail from a button. Settings holds play mode for the host (Room or Remote), DJ mode and a member selector for fixed DJ in remote mode, and cards to win. Choosing Room hides the DJ controls. When no songs are chosen, or the saved choice has too few for the players who are connected, the host sees a short warning before Start game with both numbers and one button that opens the song choice: `You could run out of songs. 6 players need 180 songs, and you have 100.` The game does not start before there are enough. The numbers come from the server. Guests see no warning. A guest sees the chosen playlist with the name of the host who picks it, and waits for the host instead of a start button. The host chooses songs in two pop-ups, centered on a computer and at the bottom edge on a phone. The first, Choose songs, has Easy ("The biggest hits"), Medium ("Songs most people know") and Hard ("Less known songs"), then one Playlists button. After a playlist choice the button shows the covers and names. The second, Playlists, has a back arrow, a search field, the chosen playlists first, all other playlists below, the number chosen and Clear. Rows keep their place while they are ticked, and chosen ones move to the top when the list opens again. The list has two columns on a computer and one on a phone. A difficulty and playlists exclude each other. The main button stays in view and names the choice: "Use Medium" or "Use 84 songs". The song count comes from the server. With too few songs the pop-up says how many to add, and the button is disabled. The list also covers loading, a load error with a retry, no playlists, no search result and a playlist that was deleted meanwhile. Saving does not generate songs. Start selects the prepared difficulty pool and starts the session; song identities are not previewed. Settings, playlist selection, and chat are mutually exclusive and dismiss on outside click. When a chosen playlist has songs whose year is not confirmed, the playlist pop-up asks `N songs have a year that may be wrong` with two answers, `Play all songs` and `Leave them out`, each with its number of songs.

Only the current host can start, change settings, remove members, or pass on the host role. The host opens one menu from another player's avatar to make that player the host or remove them. Make host requires confirmation, refreshes permissions and the crown on success, and keeps the dialog open with the reason on failure. Removal is available in the lobby from the avatar menu and during a game from the players list, prevents the removed account from rejoining that group, and closes its sockets after commit. Group display names are 1 to 30 characters with no control characters. Avatar links are HTTPS Google profile images of at most 1024 characters. Everyone can copy the invite and leave with confirmation. A player who left by accident sees "You left the lobby. Rejoin?" or "You left the game. Rejoin?" with a Rejoin button. An account can also choose Not now.

The host's Settings box is a centered dialog on a computer and a sheet at the bottom of a phone. The DJ is `Rotating` or `Fixed`. An information icon opens on hover, keyboard focus and tap: `Rotating: the DJ changes every turn.` and `Fixed: one player is the DJ for the whole game and does not guess.` With `Fixed`, a `Choose player` button opens the `Choose the DJ` list and then shows the picture and name of that player. `Save` stays disabled until a player is chosen, and the choice clears when that player leaves. `Cards to win` is a number between a minus and a plus button, with the real range under the label. An account that may use remote play also gets the `Room` or `Remote` choice. In room mode the switch `Show the game on a TV` adds the line `The TV does not play.` and a button that opens the `Choose the TV` list. The list leaves out the host and the fixed DJ, and the DJ list leaves out the TV. `Save` waits for a TV. With nobody to choose, the list says `Join this lobby on the TV with the code. Then choose it here.` The lobby shows and counts only the players. Every member can read the name of the TV in Settings.

Every member can open Settings. A guest reads the stored play mode, the DJ mode and fixed DJ's name in remote mode, and the cards to win. Screen readers also get the play mode, and the DJ mode in remote mode, from the lobby itself. In remote mode a dismissible warning (`AudioShareWarning`) appears on the lobby and game screen for a player whose browser cannot share song audio, and for listeners when the DJ's browser cannot; the messages live in `frontend/lib/audio-share-warning.ts`. Room mode hides the phone notice, audio share warning, DJ labels, and pause overlay, and the session page captures no audio. Chat and voice remain group-scoped.

### Game session / timeline (per player)

Data: the active player's timeline (ordered cards showing artist, title, and year once revealed), whose turn it is, the DJ, each player's token count, the current round phase (`playing`, `guess-lock-in`, `countdown`, `betting`, `reveal`, `scored`). The header shows the round number only, with no playlist name or difficulty tier, and says `Connection lost. Reconnecting.` under the number after the connection has been down for 2 seconds.

The large timeline carries a label with its owner, "Your timeline" or "<player>'s timeline". From 768px the label also has the card count against the cards to win. A screen with little room for its text shows no owner label. While the large timeline belongs to someone else, a second "Your timeline" strip under it shows the viewer's own cards with their years and a count against the cards to win. The DJ and people who are not playing get no strip.

Betting and reveal: after lock-in the screen shows the countdown, then the betting clock, with the player to bet against. Eligible bettors (every active player except the active player and the DJ) see every open gap and a Skip bet button, which reads Skipped afterwards. Other viewers see the placed bets with each bettor's initial. The reveal shows the result toast ("Correct! It's yours.", "Correct! <player> keeps it.", "Wrong. You steal it!", "Wrong. <player> steals it." or "Wrong. Card discarded.") and names the next player and DJ.

On-screen text: the normal phone screen shows no win-condition line, placement caption, or guessing rules. The other screens show a title, a clock and one short instruction for each state, for example "Drag the card to its place.", "Guess for points.", "Bet 1 token on the right spot to steal the card." and "Next turn: <player>.". When the text is large or the page is zoomed, the instruction shows only after the card is locked. On a phone, a correct guess or a skipped song shows for a few seconds at the top, beside the leave button. The status region gives screen readers the turn, the win condition during placement, and the gap where the card is dragged or placed. On the own turn it also announces "Less than 60 seconds to lock in.", then the same for 30 and 10 seconds. The TV board announces the round with the turn, or the result at the reveal.

TV screens: the member chosen as the TV sees no menu and no game controls. The lobby shows `Go to hittiguess.com`, the code, `and enter this code`, and the players. A turn shows `Round N`, the DJ, `<name>'s turn`, the clock, the timeline with the hidden card where the player holds it, the last three correct guesses (`<name> got the artist`, `got the title` or `got both`), and every player with cards, card target and tokens. Betting shows `Place your bets` with each bettor's picture in its gap. The reveal shows the song card, `Correct` or `Wrong`, and `<name> keeps the card`, `<name> gets the card` or `Nobody gets the card`. Up to three players with correct guesses show as text, and more show as pictures beside `Artist` and `Title`. The results use the shared places. `Leave` appears for a few seconds after a pointer or key moves, and asks with `Stay` and `Leave the lobby`. `Reconnecting` appears after 2 seconds without a connection. A TV that reloads during a round does not show the correct guesses made before the reload.

Sound bars: in a game in one room, the hidden card has a small microphone button for every player except the DJ. The first tap asks `Move with the music?`, with `Not now` and `Turn on`. The bars then follow the music in the room, and the next tap stops them. A blocked microphone shows `The microphone is blocked. Allow it in your browser settings.` The button is absent with reduced motion.

Actions: drag-and-drop a card to place a guess (before, after, or between existing cards), lock in, submit an artist/title guess in a box available until lock-in (every player except the DJ), place a bet during the betting window if holding a token (never the active player or the DJ), and skip-betting.

Feedback: a lock-in sound cue, a token-earned animation when the active player receives a new token, and a distinct animation for an incorrect guess (`GAME_DESIGN.md` defines the visual behavior). Rejected actions show the server reason in the feedback line. Lock-in, skip betting, and bets stay pending until the server answers or the round changes. A rejected guess restores the typed value. A staged bet retries when the connection returns and clears when the server rejects it.

### DJ view

Data: the current song's real YouTube page or app link-out, never an embedded player. Actions (DJ only): `"Open on YouTube to play"` (a `youtube.com/watch` link) and `"Open in YouTube Music"` (a `music.youtube.com/watch` link). Both are plain https links, so the OS opens the installed app or the site. In remote mode the DJ shares audio in the audio check before the session starts. In room mode there is no share: the DJ opens the song and plays it out loud for the room, so the DJ screen shows the prompt `"Play it out loud for the room."`. The DJ has no other in-app controls: no place, guess, bet, Lock in, pause, play, close, end-turn, or reveal. The DJ can skip the song: a `"Skip song"` button with `"N skips left"` (at the cap it is disabled and reads `"No skips left"`) stays until the reveal and opens a confirm sheet (phone) or dialog (desktop) titled `"Skip this song?"` with the reasons Broken link, Not suitable, and Song was leaked, and the buttons Skip song and Keep playing. Other players and the TV view see `"Song skipped. New song coming up."` with no song data. The report review queue lists the reasons under `"Skipped by a DJ"`. Playback runs on YouTube, and round flow (countdown, reveal, advancing turns) runs automatically from placement lock-in; opening YouTube does not start timers. Non-DJ players see the same shared game UI without the link-out.

### Voice sidebar

Data: each voice member as a per-group avatar with name, a microphone speaking ring, and synchronized mute/deafen state. The rail is 76px wide, has no collapse control, appears on the lobby and session pages, and stays visible everywhere once the player joins the call. Outside the call, it lists current call members with the same avatars and speaking rings above the join control. Member departure closes the gap with motion that respects reduced-motion preferences. Actions: join or leave the voice room anytime, and mute or deafen self. Persists across the minimized playing-while-away state (`GAME_DESIGN.md`). A refused join shows `Couldn't join the call. Try again.` under the join button and stops the microphone.

### Text chat overlay

Data: message history for the group (sender's per-group display name, message body, timestamp), loaded on join, rendered oldest-first with the newest message at the bottom, times in 24-hour format, and one stable avatar color per sender. The panel scrolls to the newest message when opened and when a new message arrives, and holds the reader's position once they scroll up. Reconnecting refetches chat history. Actions: send a message (500-character limit, rate-limited to 5 per 10 seconds), toggle the overlay open or closed. Each message from another player has a mute button. A muted player's messages are hidden and do not count as unread, and a row above the input names each muted player with messages in the history and offers Unmute. A player an admin muted sees the input disabled with "An admin muted your chat".

### Waiting screen while the server starts

Shown over any page when no request gets an answer for 2 seconds and the health address of the server is silent too. The page below keeps its state.

Content: the logo, which leads home; the title `Starting the server` with `Hang tight. Play this while you wait.`; a progress bar with the step (`Waking up the server`, `Loading the game`, `Connecting you`) and `About N s left`. After 45 seconds the text is `This takes longer than usual.` with `Almost there`. After 2 minutes it is `No answer yet. Still trying.` without a time. Once the server answers it shows `Ready!` and `Opening hittiguess.` for a moment, then the page opens by itself.

The game asks `Before or after YEAR?` with two song cards and the buttons Before and After. The card turns and shows its year with `Correct!`, `N in a row!` or `No, YEAR`. The 16 songs are part of the website. The shapes behind it move one at a time and stand still when the device asks for less motion.

It does not show on a page that needs no server, over a running game, for one slow request, or when the visitor has no internet connection.

### Reconnect banner

Content: a short banner at the top of every app page, and a line under the round title in a game, with the text "Connection lost. Reconnecting." and a wifi-off icon. It shows only after a connection has stayed down for 2 seconds, so a page change or a brief drop shows nothing. It hides when every connection is back. It has no action and does not block the page. Screen readers hear it as a status message.

### Turn notification

Content: a sound cue and a clickable visual banner shown while the player has an unlocked placement turn and is on another app page. The sound plays once per session and turn, including across reconnects, after a browser interaction enables audio. Action: clicking the banner returns the player to the game screen.

### Playing-while-away widget

Data: a minimized summary of session state (active player, round number, own token count, and a countdown only when the current phase has a server deadline) while the player uses another app page. Action: click to return to the full game screen. Both the voice sidebar and turn notification stay available in this state.

### Results / leaderboard

Data (on a normal session end): a title with the winner or winners, a podium with every player of the first three places by cards, the other places, and the leaders of most artists and most songs with the players after them. A player keeps the avatar and color of the game. Players with equal values share a place and the next place is skipped (1, 1, 3). A guess board where nobody scored says `Nobody guessed`. Large screens show the three boards side by side. Smaller screens show three buttons with the leaders, and each button selects its list. Actions: download the results as PDF, text or CSV, play again, and return to the group lobby. A guest gets the same actions and returns to the same lobby. The guest's results stay readable from the browser when the lobby has closed.

## Report actions

A signed-in player who is not a guest can report abusive content. The playlist page has a Report button for anyone who does not own the playlist, and its member list has a report button per other member. In the group lobby the menu on another player's picture has Report. The chat overlay has a report button on each message from another player. Each action opens a dialog with a required "What is wrong?" field.

## Admin views

The dashboard, backfill queue, song catalog, report, and audit log routes require the `ADMIN` role and two-factor authentication. An admin without two-factor sees a prompt that links to `/settings` in place of the page. Their rail entries share the admin accent color. The backfill queue is at `/admin/backfill-queue`.

### Backfill queue (`/admin/backfill-queue`)

The Overview tab shows seven stage cards with state, waiting, in-progress, done-today, and failed counts, response average, drain estimate, and the real pause or cooldown reason. Each card has Pause/Resume and Open. The pipeline has Pause all and Resume all. Batches show progress, duplicate skips, estimates, pagination, and confirmed cancellation. The enqueue form accepts one playlist link or video IDs separated by whitespace or commas. Run one now accepts one video and puts it first in the backfill lane. Enqueue and run-now controls always use the stage pipeline.

The Songs tab shows title, artists, video ID, batch, seven stage chips, actual failure reasons, retry times and attempts, and run controls. Filters use global counts for All, In progress, Waiting, Retrying, and Failed. Bump raises waiting priority. Retry advances a waiting retry without resetting attempts, or restarts a failed run with fresh attempts. Discard requires confirmation. Runs and batches paginate at 25 per page. Arrow keys, Home, and End move between tabs.

### Stage queue (`/admin/backfill-queue/[stage]`)

Each stage page shows its state and totals, response average, request interval, drain estimate, and paged jobs with lane, queued time, attempts, retry time, priority, and real errors. Filters distinguish In progress, Waiting, Retrying, Failed, and Done today. Retry all failed requires confirmation and applies only to the displayed stage. Pause and Resume operate on that stage. The pace chart collects one response-average sample per minute while open, keeping the latest 20 samples; it shows a collecting state before the first sample and never invents historical data.

Embedding progress comes from the existing executor. Its retained queue has no done-today history, lane, enqueue time, or hard attempt limit; unknown figures show Unknown or Unavailable. Metadata runs have no separate embedding job. Queue data refreshes every 5 seconds. Loading, empty, retryable error, and pending mutation states are explicit. A failed action shows a toast, or an inline error when a confirmation dialog started it. Successful mutations invalidate admin queries.

### Dashboard

Shows catalog counts, queue totals, YouTube units against the daily limit with the midnight Pacific reset, and DeepInfra and OpenAI calls, tokens, and estimated costs for today and the month. The YouTube card shows the configured user-import reserve and whether backfill is waiting for quota. A rejected-key banner names the affected stage, shows its stored reason, and offers Resume. The queue table shows all seven stages in pipeline order with state, waiting, in-progress, and failed counts, pace, and links to stage pages. Figures refresh every 10 seconds. No per-lane usage split is shown because the usage API does not provide one.

The Players card shows about how many people finished a game, with the number of accounts and guest devices under it. An admin adds a test account by username and removes it again. Test accounts are not counted.

The Last 30 days card shows five totals: games started, games finished, sign-ins, failed sign-ins and new playlists. A press on a total shows its bar for each day. A bar shows its number and date under the pointer or a tap. The days follow the time zone of the admin. No name is shown.

### Song catalog

Shows every song plus queued or failed admin seeds that have no song yet, newest first, 25 per page. Rows include title, artists, year, status, pipeline, date, and adder, with explicit unknown, before-tracking, or pending values. Search starts after 3 characters and a short pause, or accepts an exact video ID. Status chips carry counts for the current search.

Under the Proposed year filter, each row has a checkbox and the header has a select-all checkbox for the page. Accept selected and Dismiss selected ask for confirmation with the selected count, then display a toast reporting accepted/dismissed count and skipped count with skipped song IDs. Selection clears when the page, filter, or search changes.

The detail drawer shows metadata, per-source findings and earliest years from the latest run, the structured review reason when available, stored values in an expandable section, and queue history. Source sections are omitted without a run. Re-run pipeline, Set year, Set status, and Delete each require confirmation. Invalid years stay in the dialog with feedback; server errors keep confirmations open and show the reason inside them. Deleting removes playlist links and unfinished work, closes the drawer, and refreshes catalog data. Songs referenced by game rows cannot be deleted. The close control receives focus, Escape closes the drawer outside a confirmation, and focus returns to the previous control.

### Recheck songs (`/admin/songs/recheck`)

Lists songs by the month they were last checked, newest first. Only the newest month starts expanded. An expanded month loads 50 songs at a time, and Load more songs appends the next page. Month headers show how many songs are selected and how many an active game uses. Select all and a month checkbox cover every matching song, loaded or not. Songs in an active game cannot be selected. Recheck asks for confirmation with the selected count.

### Report review queue

Lists every reviewable card ranked by the five-tier priority order in `SYSTEM_REFERENCE.md` (converging reports first, then non-converging, then confirmed-but-unreported, then unconfirmed; `VERIFIED` cards with no report never appear). Each row exposes the signals behind its rank: report count, convergence and target year, and confirmation count, rather than a single opaque score. Admins resolve a report manually by setting the correct year and `verificationStatus`; nothing here auto-applies a suggested year.

The queue has three tabs, Songs, Content and Takedown. Content lists reported playlists, people and chat messages, oldest first, 20 to a page with Previous and Next, with the text as reported, the report messages and their dates, and no reporter. A playlist offers Hide from Explore, a chat message offers Delete message, and a person or a missing target offers Mark handled. Every item offers Dismiss report. Hiding and deleting ask for confirmation. An item with an account behind it offers Suspend account, which also asks for confirmation, or states that the account is suspended. It also offers Mute chat, or states that chat is muted. A Muted in chat list below the queue offers Unmute. A playlist item also offers Take down playlist, a person with pictures offers Remove pictures, and a song report offers Take down song. The Takedown tab serves emailed notices: the admin picks Playlist, Profile pictures or Song, enters a link, id or username, and presses Find. Every takedown opens a confirmation that names the content, states that it cannot be undone and requires a reason or notice reference. Below the queue, Suspended accounts lists each suspended account with its date, marks guests, and offers Lift suspension. A suspended account sees "This account is suspended" on the login page.

### Audit log (`/admin/audit`)

Lists every admin write action, newest first, 50 per page. Each row shows the time, the admin, the action, and the target with its optional detail. A row without a target shows `None`. The log is read-only. Loading, empty, and error states are explicit.

## Retained history

### Game history (`/history`, `/history/[summaryId]`)

The list shows the account's completed games, wins, win rate, and paginated summaries. Each row displays the group snapshot, completion time, mode, duration, and the participant's result. Interrupted games are labeled and do not count as wins. Details show final card, artist, and title ranks, attempts and correct counts, bets placed and won, departure status, and tied winners. Deleted accounts appear as `Deleted player`. Only original participants have access, including after group expiry. Loading, empty, unavailable, and retry states are explicit. The account menu uses the same core statistics rather than placeholders.

## Account settings

### Account menu

Opens from the account picture. On a computer it is a pop-up beside the side menu, and on a phone it is a bottom sheet. Both show the picture with a camera button, the name, the email, and games, wins and win rate. A new player sees 0. A dash shows while the numbers load or when they fail. The rows are `Settings`, `Legal`, `Admin` for admins, and `Log out`. The phone sheet also has `How to play` and a `Dark theme` switch after `Settings`. The menu closes with a click outside, with Escape and after a link. The sheet has a `Close` button for screen readers and keyboards. A slide down closes it. A guest sees no statistics and no `Settings` row, because a guest has neither.

### Account settings (`/settings`)

Authenticated and user-scoped. The page title `Settings` is for screen readers only. From 768px the page has two columns. The first shows the picture with a camera button, the name, and games, wins and win rate. The second has the `Profile` form and the `Account` list. Below 768px there is one column that fills the height above the bottom bar, and the two headings are for screen readers only. A phone that is 800px high or less hides the statistics and the second line of each account row. Every action stays visible on the page without a menu.

- **Profile**: the camera button on the picture is named `Change picture`. It opens the box `Your picture`, here and in the account menu. The box shows the uploaded photo and the Google picture when the account has them, `Upload a photo`, `Delete photo`, and the 20 characters under `Or pick a character`. A ring marks the picture in use, and a click saves at once. The browser crops the centre square of an upload, turns it upright, scales it to at most 512px, and sends it to `PUT /api/users/me/avatar`. The new picture shows at once in every place. A new account starts with a random character, and `Delete photo` returns to the character. A picture that does not load gives way to the character of the account in the side menu, the phone bar, the pop-up and settings, and to the first letter elsewhere. The `Name` and `Email` fields save with `Save` through `PATCH /api/users/me`. Validation matches backend constraints (username 3 to 20 characters, valid email format) and shows inline validation errors, server errors and a success message. Changing email reveals a current password field and a note that a link goes to the new address. The change takes effect only after opening that link and signing in again. Google accounts cannot change email. The form sets `autocomplete`, `inputmode`, `noValidate` and `aria-invalid` on invalid fields.
- **Two-step sign-in**: a row that shows `Off` or `On`. When off, `Turn on` shows a provisioning QR code, the manual key with a copy action, a 6-digit code field and `Turn on`. Success shows one-time backup codes with copy and download actions. When on, `Turn off` opens a confirmation that accepts the current password or an app or backup code. A refused attempt keeps the dialog open and shows the reason inside it. The forms set `autocomplete`, `inputmode`, `noValidate` and `aria-invalid` on invalid fields.
- **Your data**: `Download` saves a structured JSON attachment (`hittiguess-data-export-YYYY-MM-DD.json`) from `GET /api/users/me/export`. The export contains the account profile, owned playlists, contributed songs and game history.
- **Delete account**: the last row opens a confirmation and calls `DELETE /api/users/me` only after the exact username is typed. Success clears active query caches and auth session cookies and redirects to `/`. A failed deletion keeps the dialog open and shows the reason inside it.

## Public contact

### Contact (`/contact`)

Public and reachable without signing in. Shows the project mailbox (`contact@hittiguess.com`), links to the GitHub repository and issues page, and explains how to report abuse or a wrong song release year. Shares the public header and footer.

### Copyright (`/copyright`)

Public and reachable without signing in. States what hittiguess holds (no music or video, song details and a YouTube video ID, user-published names and pictures), what a copyright notice contains, the project mailbox, and what happens next: review within 7 days, permanent removal, uploader notification for playlist or picture removals, repeat-infringer suspension, email disputes, 3-year mailbox retention, and a kept record. Shares the public header and footer. `/contact` links to it.

### Legal (`/legal`, `/privacy`, `/terms`)

Public and reachable without signing in. `/privacy` and `/terms` render `docs/legal/privacy-policy.md` and `docs/legal/terms-of-service.md` directly with the last-updated date, accessible tables, and the shared public header and footer. `/credits` also names the photographers of the playlist covers on the landing page. `/legal` links to `/privacy`, `/terms`, `/copyright`, and `/credits`. The account menu links to `/legal`.

## How to play and first run

A pop-up titled `How to play`: a bottom sheet on a phone and a centered box of up to 1000px from 768px. It opens from the landing page (`how to play`, beside `sign in`), the lobby (the help button beside `Lobby`), the desktop rail and the phone account menu. It opens by itself once for a new account on the first app screen that is not a game screen. Closing it records that on the account (`POST /api/users/me/how-to-play-seen`), so it does not open again on any device. Guests never get it.

It shows a tutorial video, five numbered steps with a picture each, and `All rules`, which is closed at first. On a phone the video comes first and the steps follow in one column. On a computer steps 1 and 2 stand on the left of the video, and steps 3, 4 and 5 below.

The video lasts 2 minutes (`frontend/public/tutorial/how-to-play.mp4`). It is a recording of a real game with text on every scene and quiet music. It loads only after a press on `Watch tutorial`. Captions are in `how-to-play.vtt`, in the same folder. When the video does not load, the button reads `Video failed. Try again`. The music is "A cup of tea" by TAD, in the public domain (CC0 1.0), from [OpenGameArt](https://opengameart.org/content/lofi-compilation).

The pictures are live parts of the game screen, scaled down. They change with the game and with the theme. The keyboard and a screen reader skip them.

The steps:

1. Listen: The DJ plays a song on YouTube.
2. Place: Put it on your timeline by release year, then lock it in.
3. Guess: Name the song and artist on your turn to earn a token.
4. Bet: Spend a token on another spot. If you are right and they are wrong, you take the card.
5. Win: Reach the target. After that round, most cards wins.

`All rules` holds:

| Heading | Text |
| --- | --- |
| Rounds | Everyone starts with one card and two tokens. A round gives each player one turn. You have 3 minutes to lock your card in. |
| Tokens and bets | Get the title and at least one artist right on your turn to earn one token. After a lock-in, other players have 30 seconds to bet one token on a free spot. If the card is placed wrong, the first bet on a right spot wins it. Spent tokens do not come back. |
| The DJ | One player is the DJ, rotating or fixed. The DJ opens the song on YouTube and does not place cards, guess or bet. Before the reveal, the DJ can skip a song, at most 3 times a game. The same player then gets a new song and bets are returned. |
| One room | Play on your phones. The DJ plays the song out loud, and a TV or laptop can show the board. |
| Online and the audio check | Online play needs Chrome or Edge on a Windows computer or a Mac. Before the game, each DJ shares their whole screen with system audio and keeps sharing until the game ends. |

## Browser support notice

A dismissible note in the style of the audio share warning. It stays dismissed for the browser session.

| Where | When | Text |
| --- | --- | --- |
| Sign-up and remote lobby | Browser without microphone capture or WebRTC | This browser can't use voice chat. Use a current version of Chrome, Edge, Firefox or Safari. |

Public sign-up checks voice chat support only, because remote mode is allowlist-only. A room lobby shows no browser note. The remote lobby keeps its audio share warning and phone notice.

## Loading, empty, and error states

Every list and page shows a loading state, an empty state where it can be empty, and an error message when its data cannot be loaded. A failed load never reads as an empty list.

## Scope boundaries

Colors, typography, spacing, component styling, and layout belong to the design mockups and `FRONTEND_IMPLEMENTATION_GUIDE.md`. Exact UI copy not fixed by `DECISIONS.md` or `GAME_DESIGN.md` is authored during design and implementation.

## Legal pages

`/privacy`, `/terms`, and `/legal` are published from `docs/legal/`. Login, sign-up and forgot password show every refusal in the form, where it stays until the next try, also for a badly formed email. After sign-up the page stays on `Check your email`, with Log in and a button that sends the email again. The policies open in a new tab, so the typed values stay. Sign-up on `/register` requires confirming age 16 or older and accepting the Terms of Service and Privacy Policy. Signed-in non-guest accounts that have not accepted the current version (including first Google sign-in and existing accounts after a terms update) see a blocking acceptance dialog before using the app.

The DJ screen shows no song card.
