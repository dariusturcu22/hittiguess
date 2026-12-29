# TASKS.md: Active work

Only unfinished work belongs here. [PROJECT_STATE.md](PROJECT_STATE.md) defines story readiness; [ROADMAP.md](ROADMAP.md) sets the order and the release milestone. Completed implementation and audit evidence belong in [ARCHIVE.md](ARCHIVE.md).

## How to pick the next task

Read sections top to bottom. Pick the first unticked `- [ ]` item that is not skipped. Skip items starting with `Owner:` (they need a decision, account, or manual step from the owner), sections headed `In progress` (another session owns that branch), and items whose `Depends on:` line names unticked work. Tick the item in the same pull request as the work. Sections run in dependency order: the playable in-room game (priority 1), then audit fixes, game screen rebuild, semi-remote mode, catalog accuracy, gameplay checks, production operations, and the Release sections that gate the public launch. Native apps follow launch.

Sub-bullets (`Where`, `Done when`, `Depends on`, `Tests`) belong to their task and are not separate tasks. Every task must be doable by one agent alone from its text; fix unclear task text first.

Feature work requires a Ready story and tasks checked against current code. Story 34 replaces existing abuse-event log stubs with analytics writes without changing enforcement.

## Playtest list, December 2026 (first priority)

The owner tested with family and friends and set this order. The goal is an app that new players understand without help at the New Year's Eve party on 2026-12-31. Each problem below was checked against the code or reproduced locally on 2026-12-29. Items marked `Mockup first` need an approved mockup before any build. The comparison of every screen with its mockup is dropped, except for the enter code screen.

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
- [ ] Make Play a full page and the first page after sign in
  - Built: the page, every sign-in route, the logo link, and every fallback link, with the game screen included. Left: a first sign in with the real backend is not checked.
  - Cause: sign in lands on `/playlists`, Play is a small popup in the sidebar, and the empty playlists page shows its own `Join` button, which takes a playlist invite. New players type the game code there.
  - Do: one page with two obvious choices, join with a code and start a lobby. Joining is the most visible. Every sign-in route, the logo link and the fallback links that now go to `/playlists` go there. Rename the playlist `Join` button so it names playlists.
  - Tests: Vitest for both choices, wrong codes and the redirects; a first sign in at 390x844 and 1440x900.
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
- [ ] Use simpler text in the whole app
  - Built: every page outside the game screen, from the approved list. Left: the game screen.
  - Do: short instructions, no questions as headings, no technical words, and one name for each thing. The place to wait is a lobby and the thing to play is a game. The owner approves the list first. Legal pages stay as they are.
  - Tests: update the component tests that read the old text.
- [ ] Make every screen work with large text and page zoom. `Mockup first`
  - State: the game screens, results, Play, join, login, sign up, playlists, explore, history, lobby and settings are built for large text and zoom. The players panel, chat, song pop-up and pause screen are checked at 200% zoom. Left: the other dialogs at 200% zoom.
  - Cause: guests who use large text could hardly place a card. Measured in a local game with three players. At 200% zoom the title and the clock cover the timeline card and the card to drag is off screen, on phone and computer. At 150% on a phone the clock covers the timeline label. With text at 160% the DJ buttons run off the right edge and years on cards are cut. In the lobby the button row is cut at 150%.
  - Do: give the title, timeline, guess fields and bottom row their own space, so nothing is placed on top of the timeline. Cards grow with their text and a year never breaks. When space is short, use one compact header row and centre the timeline on the placed card. Other pages scroll.
  - Tests: Playwright checks for overlapping text and controls off screen at 100%, 130%, 150% and 200% zoom and with text at 130% and 160%, on the lobby, turn, placed, watching, DJ, betting and reveal screens, phone and computer; a card dragged and locked in at 200%.
- [ ] Use calmer proportions in the whole app. `Mockup first`
  - Do: smaller headings and buttons, thinner borders, lighter shadows and straight code boxes. Bungee stays for headings, years and main buttons. The song cards in a game stay exactly as they are in `song-card.tsx`: size, frame and text sizes. The Play page keeps larger text than the other pages.
  - Tests: screenshots at 375x667, 390x844, 1280x720 and 1440x900; tap areas of at least 44px.
- [ ] Smooth and subtle animations in the whole app. `Mockup first`
  - State: the game screens, landing questions, pages, dialogs, menus, buttons and lobby players are done. Left: a check in Safari.
  - Cause: the questions on the landing page open with no motion. The placed card and a held token wobble without stopping. Game messages slide in and then vanish at once. The revealed card is squeezed flat and overshoots. Most controls use the weak built-in `ease`.
  - Do: one shared strong ease-out curve and durations below 300ms. Questions open and close smoothly, with a method that also works in Safari. A placed card settles once and stays still. Messages leave as smoothly as they arrive. Pages and new lobby players appear with a short rise. Buttons react to a press. Reduced motion removes the movement.
  - Tests: Vitest for the questions with a keyboard and for messages that leave; a check with reduced motion; a recording of the landing page and one game turn.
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
- [ ] Menu button of the game at the bottom center on phones. Mockup waits for the owner
  - Facts: the button is at the top left and opens a bar at the bottom.
  - Do: put the button in the middle of the bottom row, also on the results page. The bar opens under it and the button becomes the X. The row shows two player pictures and a number. The text "Sitting out" goes away.
  - Tests: Vitest for open, close and Escape; `browsers-game.mjs` on all phone sizes.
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
- [ ] Owner: choose whether the waveform listens through the microphone when the music plays in the room
  - Facts: in this mode the song plays in YouTube on the phone of the DJ. The app gets no sound, so the bars only move gently.
  - Choice: each player can allow the microphone for the bars. The sound stays on the phone. This needs a permission question and a line in the privacy policy.
- [x] Deploy the server only when no game is running
  - Do: the deploy workflow asks core once a minute and restarts it when no game is in progress. See `docs/DECISIONS.md`, 2026-12-29.
  - Tests: JUnit for the answer and the route rule; `scripts/test_wait_for_running_games.py` for the wait; `scripts/test_workflows.py` for the order.
- [ ] Make the website wait for the server in a deploy
  - Facts: Vercel puts the website live a few minutes after a merge. A waiting server deploy can come hours later, so new pages can call an old server.
  - Do: start the Vercel production deploy from the workflow after core is updated. Owner: approve this change of the live setup and create the deploy hook.
- [ ] Write new text for the landing page. Later, the owner gives the direction first
- [ ] More playful How to play, with a video first. Mockup first
  - Facts: the pop-up holds only plain text. The owner finds it too plain and boring.
  - Do: the first item is a short tutorial video of a full round. Below it, each step has a picture or a small animation, more color and short text. The song cards in it are the shared card of the game.
  - Video: a recording of the real app with short captions, so it also works without sound. It loads only after a tap. It plays no copyrighted music. The owner approves it before it goes live.
  - Show the same content wherever How to play opens: the menu, the first run, the lobby and the landing page.
  - Tests: Vitest for the order (video, then steps), captions, keyboard use and reduced motion; pictures on a computer and a phone in both themes.
- [x] Waiting screen while the server starts. Mockup version 5 approved on 2026-12-29
  - Cause: the server sleeps after a few minutes without visits. The next visitor sees only a spinner for about 35 seconds.
  - Do: after 2 seconds without an answer, show what happens, the usual time, the progress and a small Before or after game that needs no server. Say when a start is slower than usual. Open the page as soon as the server answers.
  - Tests: Vitest for a fast answer, a slow start, a very slow start and reduced motion; a browser run against a stopped local server.
- [ ] Android Back button and pop-ups
  - Facts: with a pop-up or the account menu open in the lobby, the Back button of Android leaves the lobby and the pop-up stays open. After a game it shows the old results behind the pop-up.
  - Do: Back closes the open pop-up or menu first. A second Back leaves the page.
  - Tests: Vitest for one and two Back steps, and a check in Chrome in the Android emulator.
- [ ] Account menu for guests
  - Facts: a guest sees Settings, which sends the guest back to the lobby, and empty statistics.
  - Do: hide both for guests. Tests: Vitest for a guest and an account.

### Features

- [ ] TV mode. Mockup approved on 2026-12-29
  - Facts: a display-only view exists at `/sessions/{sessionId}/tv`, and the device chosen as the TV opens it. Room play works with no TV by default. A settings toggle turns TV mode on, the host picks which joined player is the TV, and that screen does not play. It shows what players see, with more information.
  - Sizes: the timeline uses one, two or three rows and the largest card that fits, up to 20 cards plus the hidden card, and the same with the betting spots. The player list uses two rows from 9 to 16 players. Many correct guesses show as pictures at the reveal. The end uses the shared places of the results task.
  - State: built, with integration tests, Vitest and pictures from mocked games at 960x540 to 3840x2160. Open: a local game with a real TV browser and three players. The box stays open until that game.
- [x] Estimated number of unique players in admin
  - Do: a random device ID, stored hashed with finished games only; an admin can mark test accounts, which are left out. The owner approved the privacy text.
  - Tests: unit and integration tests for repeat devices, guests and test accounts; Vitest for the admin number.
- [ ] Owner: create the Sentry project for the website and set its values in Vercel. Until then errors on players' phones are not recorded. Then an agent runs the error tracking task in Release 4
- [ ] Add production alerts and an uptime check through the matching Release 4 task

### Song years, small fixes only

The pipeline keeps its design. In the import of 2026-12-27, MusicBrainz refused 667 of 932 requests and 35 of 127 quick year lookups failed.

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
- [ ] Owner: name two or three songs that showed 2026, so the cause can be confirmed

### Found by the design, layout and accessibility reviews

Three report-only reviews ran on 2026-12-29. Items marked `(code)` were read in the code and not seen happening.

- [ ] Say on screen how to place a card and how to bet
  - State: computers and the large text screens show the line. The normal phone screen does not.
  - Cause: the placing instruction exists only for screen readers and the tap areas beside the cards are invisible. The betting screen does not say that a tap on the circle spends one token and can win the card.
  - Do: one short line for placing until the first card is placed, and one for betting. Show the card target on the player's own turn. The owner approves the wording.
  - Tests: Vitest for when each line shows and hides.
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
- [ ] Small phone fixes on the game screen, with its look unchanged
  - State: the held card stays off the clock at 375x667. The bar and the longer names are open.
  - Do: keep the held card off the turn clock at 375x667, drop the `Your turn: get ready` bar for the active player, and show longer names in the betting and reveal pills. Pull request 579 removed these fixes with the rest of the new layout.
  - Tests: overlap measurement at 375x667 and 390x844 from turn start to reveal.
- [ ] Open phone results on the ranking, show guests the short rules once in the lobby, and use one word for a game everywhere
  - Tests: Vitest for the default tab and the one-time rules.
## Import fixes

- [x] Replace the reconciliation model that OpenAI shut down. Songs whose sources disagree fail with a 404 at the reconcile stage
  - Where: `ai/app/config.py`.
  - Tests: `pytest`; one live structured call per sample case with the new model.
- [ ] Owner: after the deploy, queue the songs again that failed at the reconcile stage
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

## Playable in-room game (priority 1)

Goal: a playable in-room game by about 2026-12-21. Every player uses their own phone or laptop, and one device shows the TV. Work this section before any redesign batch, audit fix or release task. The decisions are in `DECISIONS.md` (2026-12-18): the DJ never bets, in remote and in room mode, and the host's device is the TV. The ordered plan for all agents is in the local `.handoff/PRIORITIES.md`. A phone test of room mode on 2026-12-18 (PR 498, four players, one full game) found the failures below. Evidence is in the local `.handoff/verify/evidence/20261218-room-mode-phone`. The room mode test scripts are in the local `.handoff/verify/room-mode-scripts`. New branches stack on `feature/room-play-mode` (PR 498).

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
- [ ] Owner: give the go-ahead for a production deploy once the room game is verified
- [ ] Owner: play a real two-device test on real phones. Not covered by the scripts: the real iOS or Android keyboard, a real YouTube open in the app and in YouTube Music, several devices on one network, and the 90 second skip of a disconnected player. Confirm that moving the DJ role to another player when the DJ leaves the game is wanted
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

## Audit fixes: bugs, security, uptime and cost

Findings of the December 2026 release audit. The IDs point into the local, untracked `.handoff/audit/` folder: `S-` is `security.md`, `A-` is `architecture.md`, `F` is `frontend.md`, and "audit UI" is `ui.md`. Security tasks carry only the ID. `core/` paths are under `backend/src/main/java/org/dariusturcu/backend/`.

- [ ] Owner: check the database plan and compute use in the database console, and read the hosting bill (A-B1, A-H1). Then decide whether the move to Hetzner still happens. If it does, finish it before the public launch. Check current server prices in the provider console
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
- [ ] Owner: do the manual steps of finding S-H2, details in the local report
  - Depends on: the S-H2 task.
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
- [ ] Owner: set `TOTP_ENCRYPTION_KEY` in production and keep `JWT_SECRET` unchanged until the next start has moved the stored secrets (see `docs/DEV_SETUP.md`)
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

## Story 58: UI rebuild

Redesign the whole app. The game screens (lobby, gameplay, betting, reveal and results) come first. Every other screen follows in the redesign batches below, each as mockups, owner approval, then the build with tests. The landing page keeps its look and gets improvements only (`DECISIONS.md`, 2026-12-17). The approved mockups are the `Rebuild*Dark` files in `docs/design/source`, listed in `FRONTEND_IMPLEMENTATION_GUIDE.md` under "Story 58 game screen mockups". Dark theme comes first and the light theme must keep working. Reduced motion stops or replaces every new animation. The logo, colors, fonts and flat offset shadow stay. Remote mode play stays desktop only. The controller screens are story 59. Screen details from the audit are in the local `.handoff/audit/ui.md`. Split the large page files as each screen is rebuilt (A-M11). Each batch is one pull request, cut from the previous batch.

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
- [ ] Define design tokens. Set the type sizes (`12px` minimum for UI text, `16px` mobile input floor, `16px` body copy in `rem`), unitless `line-height` scale (`1.15-1.2` display headings, `1.4+` wrapping text), descending heading sizes (`h1` > `h2` > `h3`), `em` letter spacing, `60ch-75ch` prose measure, `tabular-nums` on timers, counters, and tables, and true `--font-mono`. Resolve `kanit` font usage (drop unused or wire intentionally) and avoid synthetic bold or italic on Bungee and Space Grotesk. Set 4 px spacing steps, three radii, two shadows, three breakpoints, AA contrast in both themes (including placeholders, footer text, and light-theme buttons), and `--ease-out` / `--ease-drawer` motion tokens
  - Where: `frontend/app/globals.css`, `frontend/app/layout.tsx`, `docs/FRONTEND_IMPLEMENTATION_GUIDE.md`.
  - Depends on: the batch 1 approval.
  - Tests: a contrast test for every text and background token pair, plus CSS token checks.
- [ ] Build one shared set of components: Button (wrapping when width-constrained, no `whitespace-nowrap` overflow), Input with visible `:focus-visible` ring and forced-colors `outline-transparent` fallback, Card (`minmax(0, 1fr)` header), Tabs, Dialog/Sheet/Popover/Menu (`inert`, focus trap/return, Escape, trigger `transform-origin`), PageHeader, PageContainer, EmptyState, ListRow, and shared `api-error.ts` and `download.ts`. Keep targets at least 24 px (`44 px` for touch), give icon-only controls `aria-label`, provide full-text fallbacks on truncated values, keep animations GPU-only and under `300 ms` (no `transition-all`, no `width`/`height`/`left`/`top` transitions, honor `prefers-reduced-motion` including `tw-animate-css`), and use logical CSS properties for spacing
  - Where: `frontend/components/ui` (replacing legacy `components/shadcn/*` wrappers), `frontend/lib/`.
  - Depends on: the design tokens task.
  - Tests: Vitest per component for variants, focus, accessible names, Escape, and reduced motion.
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

## Story 59: Semi-remote play mode

One room: the device that starts the lobby is the TV and shows the timeline. Every other member joins by the 4-letter code on any device and uses a controller screen. The DJ is a player who plays the music on YouTube (`DECISIONS.md`, 2026-12-18).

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

## Story 55: Catalog accuracy

- [x] Bulk accept proposed release years. A verified song whose rerun finds a different year keeps its year and stores `proposedReleaseYear` and `proposedAt` (`SongCatalogService.java`, around lines 77 to 88), and before this task an admin accepted each one separately with `PUT /api/admin/songs/{id}` or dismissed it with `DELETE /api/admin/songs/{id}/proposal` (`AdminSongPipelineController`, `AdminSongPipelineService`). After a whole-catalog recheck that meant hundreds of single clicks.
  - Where: `AdminSongPipelineController`, `AdminSongPipelineService`, the admin songs page `frontend/app/(app)/admin/songs/page.tsx` and its detail drawer, the generated API client in `frontend/hooks/generated`.
  - Backend: `POST /api/admin/songs/proposals/accept` taking `songIds`, which in one transaction sets each song's release year to its proposed year and clears the proposal; songs without a proposal and songs in an active game are skipped and reported by id; a matching dismiss endpoint clears proposals without changing years. Admin only.
  - Frontend: a "Proposed year" filter on the song catalog showing current and proposed year side by side, a checkbox per row, select all on the page, "Accept selected" and "Dismiss selected" with a confirmation that states the count, and a toast with accepted and skipped counts.
  - Tests: service unit tests (accept, skip without proposal, skip in active game), MockMvc admin and non-admin access, a real-row integration test that years change and proposals clear, and frontend tests for selection, confirmation and the toast.
  - Depends on: nothing.
- [ ] Owner: run the whole-catalog recheck in production (the recheck page is at `/admin/songs/recheck`), then bulk accept the proposals that are correct and fix the remaining wrong years from the year audit by hand in the song drawer
- [ ] Owner: merge the 12 known duplicate song pairs in production with `POST /api/admin/songs/{keepId}/merge/{dropId}` (the endpoint exists; the duplicate list is in the admin catalog)
- [ ] Add the uniqueness constraints once the duplicates are merged: a unique index on `songs(youtube_id)` and a partial unique index on `pending_imports(youtube_id)` for rows still pending or processing, in a new Flyway migration after V59
  - Where: `backend/src/main/resources/db/migration`, `PendingImportStatus`, `SongCatalogService`, the import services that catch constraint violations.
  - Done when: the migration applies on a database with no duplicates, a concurrent double insert fails with a handled conflict instead of a 500, and an integration test proves that cleanup keeps playlist and alternate-ID links and that the indexes reject concurrent duplicates.
  - Depends on: the Owner merge task above, since the migration fails on a database that still has duplicate pairs.
- [ ] Owner: run the per-tier eligible-song count query from PR 318 against the production database and confirm each tier holds enough verified songs (`sitelinks >= 5`) for the game sizes players use; if a tier is short, import more songs

## Story 57: Gameplay fixes and acceptance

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
- [ ] Owner: two real Chrome windows with system audio, one DJ and one listener who never joined voice, over the course of a whole game, and report the result; an attempt from Firefox and Safari confirms they are shown the cannot-share warning
- [ ] Owner: Cloudflare TURN check. Both credentials are set on core; connect two devices on different networks with forced relay and confirm voice and the song stream still arrive. Add backend integration coverage if the HTTP-boundary tests leave gaps.

## Story 7: Production hosting

Azure Container Apps hosts core and AI in one EU environment. Vercel hosts the frontend. Core stays single-replica because game and STOMP state are process-local. The whole-deployment ceiling is $20/month. The Azure subscription moved from the free trial to pay-as-you-go on 2026-11-06 after the trial subscription was disabled and both apps stopped; they recovered and the production smoke test passes.

- [x] Restrict the new YouTube API key to the YouTube Data API; the exposed key is deleted
- [ ] Owner: after the keep-awake deploy, confirm on production with core at 0 minimum replicas that a queue of about 100 songs finishes with no page open, and that core scales back to 0 afterwards
- [ ] Owner: add Azure cost anomaly alerts and a $12 shutdown Action Group that stops both Container Apps; the Log Analytics daily cap (0.25 GB, 30-day retention) and the $20 budget with email alerts are in place. An agent can write the script in `scripts/azure` once the Owner confirms what the action group does
  - Depends on: the hosting decision (A-H1) in the audit fixes.
- [ ] Owner: cost-control test, running the alerts and shutdown against an isolated resource group
- [x] Load test core and AI: a repeatable script in `scripts/loadtest` that opens N concurrent games of 4 to 8 players (login, group, session, STOMP, placements and bets, voice and song signaling) and reports CPU, memory, WebSocket count and game-action latency; set the container resource limits from the result, and add an active-game admission limit in core with a tested busy response (HTTP 503 with a clear message when a session is started over the limit)
- [x] Compare the C1-only JIT setting against the default under the same load test and keep the one that meets the latency target; both Azure apps run one always-on replica. Depends on: the load test above
- [x] Verify Vercel root frontend, production branch main, domain, API origin, and shared auth cookies
- [ ] Owner: confirm password-reset email arrives in production from the real sender domain (Google login, signup, verification, login, and the Resend domain and sender are working)
- [x] Add HTTP liveness/readiness probes to both apps
- [x] Deployment smoke test script `scripts/smoke-test-production.sh` that checks the health endpoints, the HTTPS API, a WSS STOMP connect, and the protected-route `session_hint` redirect; run it against production and record the result. Its core-reaches-AI check no longer tests AI reachability, see the deferred audit task below
- [ ] Owner: production two-device acceptance of login, import, a full game, reconnect, voice, DJ audio, and results; do it after the audio check merges
- [x] Plan the move to one Hetzner server: write the deployment (compose file, reverse proxy with TLS, secrets) into `docs/ARCHITECTURE.md` and `scripts`, rehearse it in isolation, and prepare DNS cutover and rollback. Owner: the Hetzner account and the cutover date
- [x] Owner: decide whether production deployments require GitHub environment reviewers

## Story 8: Production databases

Both Neon projects are provisioned. Core owns schema migrations; AI connects only to the transactional database.

- [x] Inspect both production Flyway histories (core ends at V59 in the repo), core pgvector and indexes, and the analytics tables, and record any drift
- [x] Verify intended TLS URLs and service boundaries, including deployed AI access to core and no browser credentials or AI access to analytics
- [x] Measure the first request after Neon's idle suspend and change pool settings only if the wake time breaks a request
- [ ] Owner: configure Neon storage and compute notifications. Then document the backup export (point-in-time restore window, a scheduled logical dump) in `docs/DEV_SETUP.md` and rehearse restoring both databases into an isolated project; this is the restore test the Release 3 sign-off refers to
- [x] Owner: decide whether the songs in the development database enter production; if yes, an agent performs only an approved catalog-only import. Decided: no, production starts with a fresh catalog

## Release 2: Site basics

- [x] Shared public footer for the landing, legal, credits, about and contact pages with links to Privacy, Terms, Copyright, Credits, About, Contact, and GitHub; replace the plain-text spans in `frontend/app/(marketing)/(landing)/page.tsx`. Tests: the links render and point to public routes.
- [x] Contact page `/contact` with the project mailbox, a link to GitHub issues, and how to report abuse or a wrong song year. Depends on: the Owner decision task in Release 1.
- [x] About page `/about`: what hittiguess is, how a round works in four sentences, that it is free, open source and has no ads or trackers, and who builds it. Tests: renders, linked from the footer.
- [x] 404 and error pages: `not-found.tsx`, `error.tsx` and `global-error.tsx` in `frontend/app`, styled with the design tokens in both themes, offering a way home or to login, with `global-error.tsx` reporting to Sentry. Tests: an unknown route shows the 404 page, a thrown render error shows the error page.
- [x] SEO metadata: `metadata` in the root layout (title template, description, `metadataBase` from the production URL, canonical URL, theme color) and per-page titles and descriptions for the landing and public pages; authenticated app routes and invite links are `noindex`. Currently no page exports metadata.
- [x] `sitemap.ts` and `robots.ts` in `frontend/app`: list the public pages, disallow the app routes, invite links and `/admin`, and point to the sitemap. Test the generated output.
- [x] Open Graph and Twitter share images: `opengraph-image` and `twitter-image` at 1200x630 with the logo and tagline, plus `openGraph` and `twitter` metadata; invite links get a generic preview. The brand assets are in `logo-export/` on the owner's machine (untracked); an agent without them asks the Owner to commit the needed files first. Depends on: the SEO metadata task.
- [x] Favicon and app icon set: `frontend/app` already has `icon.svg`, `favicon.ico` and `apple-icon.png`; add a web app manifest with 192 and 512 pixel icons (one maskable), `theme-color`, and check the icons in light and dark tab bars. Source files come from `logo-export/` as above.
- [ ] Owner: email deliverability for the sending domain used by Resend (verification and password reset mail): publish SPF, DKIM and a DMARC policy at the DNS provider, then send test mail to Gmail, Outlook and iCloud accounts and confirm it lands in the inbox
- [x] Email content: verification and reset messages carry the product name, the contact address, a plain-text part, and a note that the message was triggered by a sign-up or reset request. Where: `backend/src/main/java/org/dariusturcu/backend/config/EmailConfig.java` and the email service. Test: the rendered message contains each part.

## Release 3: Security audit

Existing protections to build on: JWT cookie authentication (`JwtAuthenticationFilter`), CSRF tokens with a double-submit cookie, per-endpoint rate limit buckets (`RateLimitingFilter`), `AdminAccessGuard`, STOMP channel, subscription and SEND-destination interceptors, the frontend security headers in `frontend/next.config.ts`, and production start-up guards. The tasks below check each one, add what is missing, and leave a test behind.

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
- [ ] Remove the `GHSA-j78m-9g88-c867` exception: upgrade `jjwt` to a fixed release, delete the entry in `backend/osv-scanner.toml` and run the security checks. If no fixed release exists by 2027-02-01, confirm that core still has no decryption key and move the expiry date.
- [ ] Owner: after the first run of `security-checks.yml`, make its jobs and the code scanning results check required for `main` in the branch protection settings
- [ ] Owner: turn on Dependabot alerts and Dependabot security updates in the repository settings, so a fix for a new advisory arrives as a pull request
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
- [ ] Owner: backups and restore are tracked under Story 8 (the Neon export and isolated restore rehearsal); sign off here that the restore worked and the recovery targets are acceptable before launch

## Release 4: Reliability and operations

Story 7 holds the cost alerts and the cost-control test; the load test, admission limit, metrics and delivery checks are built. The tasks below add what a public launch needs on top of them.

- [ ] Alert rules and an uptime monitor: define alerts for 5xx rate, p95 latency, core or AI container restarts, database connection failures, a stalled pipeline stage, YouTube quota near the daily limit, and LLM spend, plus external uptime checks for the site, the API health endpoint, and a WebSocket connect. Notifications go to the email address on the existing Grafana Cloud and Sentry accounts (`DECISIONS.md`, 2026-12-16). Configure the rules as code or document them in `docs/ARCHITECTURE.md`.
  - Done: the specifications are in `docs/ARCHITECTURE.md`, "Alerts and uptime checks", and core logs a line for a YouTube quota hold and an expired stage lease.
  - Open: create the Azure Monitor, Grafana, and Sentry rules and the uptime checks, approve the Azure alert cost, confirm that Grafana can alert on the latency query, and see one notification arrive.
- [ ] Error tracking verified end to end for the frontend, core, and AI: release tagging, source maps uploaded for the frontend, personal data scrubbing (no default PII, no tokens, no chat text), sampling rates, and one alert rule per service. Test by triggering one error per service in a non-production environment.
  - Done: release tagging, scrubbing, sampling, and frontend source map upload in code. Core and AI errors reach a local stand-in ingest in tests, and a browser error was checked the same way by hand. Core now reports handled 500 errors.
  - Open: set `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, and `SENTRY_PROJECT` on Vercel, trigger one error per service against real non-production Sentry projects, check the release and the readable stack, and create the alert rules.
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
- [ ] Incident runbook `docs/RUNBOOK.md`: restart a service, roll back a deploy, pause the pipeline, rotate each secret, restore a database, disable registration, and where each dashboard lives. Depends on: the tasks above and the rollback task in Release 6.
  - Done: `docs/RUNBOOK.md` is written. Open: check its steps during the rollback and restore rehearsals, and finish the alert task.
- [x] Owner: decide whether a public status page is wanted; if yes, an agent wires it to the uptime checks. Decided: no public status page

## Release 5: Product polish

- [x] Owner: decide the mobile scope for launch. Recorded in `DECISIONS.md` (2026-12-14): playing in the remote mode is desktop only, everything else works on phones.
- [x] Show a notice on phone-sized screens before a remote mode game starts (including on the group invite join page), with the supported browsers, and record the phone scope in `GAME_DESIGN.md`. The phone game screens are story 58 and story 59. Tests: the notice shows at 390 px and not at 1440 px.
  - Remote mode is the current online mode, and its DJ and audio-share flow needs a desktop Chromium or Edge browser, so a phone cannot play it. Add a `PhoneRemoteNotice` component that is hidden at and above the desktop breakpoint and shown below it, with text that remote play needs a desktop browser and names the supported browsers from `GAME_DESIGN.md`. It reuses the existing warning note style. The dismissible browser-support note is a separate Release 5 task.
  - Render the notice on the lobby (`frontend/app/(app)/groups/[groupId]/page.tsx`) and on the group invite join page (`frontend/app/(join)/groups/join/[inviteCode]/page.tsx`). Record the phone-scope sentence in `docs/GAME_DESIGN.md`.
  - Where: core none; `frontend/components/phone-remote-notice.tsx`, the lobby and group join pages, `docs/GAME_DESIGN.md`.
  - Tests: a Vitest that the component carries the phone-only responsive classes and the supported-browser text; a Playwright viewport check that the notice is visible at 390 px and not at 1440 px on the lobby.
- [x] Onboarding: a "How to play" screen reachable from the landing page and the lobby that explains a round, tokens and betting, the DJ role and the audio check, plus a first-run prompt for new accounts that opens it once. Needs a mockup and copy in `FRONTEND_CONTENT.md` first. Tests: the prompt appears once per account and can be dismissed.
- [x] Empty, loading, and error states: audit every list and page (playlists, explore, search, history, groups, import, admin) for all three states using `phantom-empty-state` and the shared alert style, and fix those missing. Tests: each page renders its empty and error state.
- [ ] Accessibility pass: run a keyboard-only walkthrough of sign-up, playlist creation, lobby, a full game, and results. Provide a keyboard alternative for card drag placement, focus trapping and return in dialogs, live regions for phase changes, countdowns, and results, AA contrast in both themes, reduced-motion support everywhere, and names and roles on icon-only buttons. Add axe checks to the Playwright specs for every route and fix findings.
  - Done: axe checks for every route and the new dialogs, contrast, names, focus return, live announcements, reduced motion, keyboard card placement, and keyboard specs on fixtures.
  - Open: a keyboard-only walkthrough of a full game against a running stack, through betting, reveal and results, and a screen reader pass.
- [x] Performance budget: record Lighthouse results for the landing page and lobby on a throttled mobile profile and desktop, set targets (landing LCP under 2.5 s, no layout shift, a JavaScript budget per route), lazy-load the noise filter WebAssembly and Sentry replay code if not already lazy-loaded, and add a bundle-size check to the frontend CI build. Tests: the CI check fails when a budget is exceeded.
- [x] Browser support notice: detect unsupported browsers for voice and screen share (Safari, Firefox, phones) and show the same kind of dismissible note the audio warning uses on sign-up and the lobby, with the supported list from `GAME_DESIGN.md`. Depends on: the mobile decision.

## Release 6: Launch

- [x] Owner: confirm the public domain redirect (`https://www.hittiguess.com` redirects to `https://hittiguess.com`)
- [ ] Owner: confirm the launch date and that the production environment is the one being announced
- [ ] Catalog readiness: a launch needs enough verified songs for new groups. Set the target per tier (for example 300 songs each at Easy, Medium and Hard) with the Owner, import and verify until the counts are met, accept the proposed years, and check that the Explore page has at least a handful of good public playlists. Owner: curate the starter playlists. Depends on: the Catalog accuracy section.
- [x] Landing page copy and structure: hero, how it works in three steps, screenshots, a short FAQ (free, ads, accounts, supported browsers, where the music plays), and calls to action to register, matching the design board. Mobile layout is already in scope for this page. Needs copy in `FRONTEND_CONTENT.md` first. Depends on: the onboarding and mobile tasks.
  - Done: the landing page keeps its look and adds a three step section with screenshots and a five question FAQ. The copy is in `FRONTEND_CONTENT.md`.
- [x] Privacy-friendly analytics: no external analytics script or third-party account is added at launch (owner decision 2026-12-16). Internal first-party analytics stays in scope.
- [x] Marketing assets in a `docs/launch` folder or the owner's own storage: screenshots at 1440x900 in both themes (lobby, round, reveal, results), a 30 to 60 second demo video script and shot list, and the logo kit from `logo-export/`. Owner: record and edit the video. Depends on: the desktop and mobile landing visual pass, which is done.
  - Done: the screenshots, `demo-video.md` and `logo-kit` are in `docs/launch`. The owner records the video.
- [ ] LinkedIn post and launch copy: draft the post, a short announcement for other channels, and a one-paragraph project description in `docs/launch/announcement.md`, in the plain style of the repo. Owner: edit and publish. Depends on: the marketing assets task.
  - Done: drafts are in `docs/launch/announcement.md` and the marketing assets are ready. Open: the owner edits and publishes.
- [ ] Pre-launch checklist `docs/launch/checklist.md`: one line for every task in Releases 1 to 5 with its proof (page URL, test name, or console screenshot), the production smoke test (health, HTTPS API, WSS, login, import, full two-device game with voice and DJ audio, results), a mobile check of the landing page, and a final read-through of the legal pages. Depends on: all other tasks above.
  - Done: `docs/launch/checklist.md` lists every Release 1 to 5 task with its state and proof. Open: the lines marked Open there, the production smoke test, the phone check, and the legal read-through.
- [ ] Rollback plan in `docs/RUNBOOK.md`: how to return core and AI to the previous Azure Container Apps revision, how to promote the previous Vercel deployment, why Flyway migrations are forward-only and the rule that a migration shipped in the launch release must be backward compatible with the previous app version, a database backup taken immediately before launch, and who decides to roll back. Rehearse the backend and frontend rollback once in the isolated environment. Depends on: the hosting decision in the audit fixes, which changes where the backend runs.
  - Done: the plan is in `docs/RUNBOOK.md`. Open: rehearse the backend and frontend rollback once, and take the database dump before launch.
- [ ] Launch-day watch: a short written plan for the first 48 hours (who watches which dashboard, alert thresholds, the registration switch, where feedback arrives) added to the runbook. Owner: staff the watch.
  - Done: the 48 hour plan is in `docs/RUNBOOK.md`. Open: the owner confirms the thresholds and who watches, after the alerts exist.
- [ ] Owner: after launch, review the feedback channel and the issue templates in `.github/ISSUE_TEMPLATE` and decide what goes into the next roadmap round

## Story 60: Native mobile apps, after the public launch

Native apps are an option instead of Flutter (`DECISIONS.md`, 2026-12-14).

- [ ] Owner: after launch, decide the platforms and toolkit for native apps. The Flutter app in `mobile/` is approved for removal (A-L4)
- [ ] Remove the Flutter app, which embeds a YouTube player (A-L4)
  - Where: `mobile/`, `AGENTS.md` stack list, `docs`.
  - Tests: CI passes with no reference to the folder.
- [ ] Give native clients token responses and refresh by body or header, and skip CSRF only for requests that authenticate by header alone
  - Where: core `controller/AuthController`, `config/SecurityConfig`.
  - Depends on: the per device refresh token task (A-M7).
  - Tests: both client types, and that a cookie request without a CSRF token is still refused.
- [ ] Add stable error codes, an API version and a minimum app version
  - Where: core error handling and controllers, `docs/SYSTEM_REFERENCE.md`.
  - Tests: contract tests for the codes and the version answer.
- [ ] Owner: create the store and push accounts, and decide on Google and Apple sign-in for the apps
- [ ] Add ID token sign-in and push notifications, then build the first app screens (join, controller, playlists, add song)
  - Where: core `security`, a new app folder.
  - Depends on: the Owner tasks in this section, the token task and the error code task.
  - Tests: sign-in and notification integration tests and the app's own tests.

## Story 34: Usage analytics, definition required

Core participant history/statistics and analytics difficulty research already exist. Raw analytics retention is 365 days. This story covers internal usage and abuse visibility with no third-party trackers.

- [ ] Confirm event fields against current code. `AnalyticsEventRecorder` and the eight `AnalyticsEventType` values (session start and end, login, failed login, playlist created, song submitted, rate limit exceeded, report submitted) exist, but only abuse-visibility stubs call them; list for each type where it must be written and which fields it carries
- [ ] Implement approved event writes, replace abuse-event stubs, and build internal aggregates/repeated-abuse visibility
- [ ] Define and implement the reviewed notice or consent behavior
- [ ] Integration tests: event records and dashboard/query aggregates

## Deferred work

- [ ] Story 30: after enough real research data exists, train personalized difficulty, schedule retraining, and monitor against the shipped aggregate baseline; test held-out predictions and retraining/staleness detection
- [ ] Story 41: tune source-match confidence using real submissions and route uncertain cases to manual review without rejecting niche tracks; define classifier/review tests with the approved thresholds
- [ ] Story 24: add a gather-boundary per-source timeout and unit tests when the latency budget requires it; request-level timeouts already exist
- [ ] Define curated metadata evidence fields, provenance, retention/refresh, access, and a Ready story with persistence/access/retention tests before populating metadataRaw
- [ ] Optional: removed-item exit motion beyond voice departure, with reduced-motion tests

Genre enrichment and automatic Topic-upload upgrades are dropped. Pattern-based user moderation remains an unscoped future idea after usage/abuse data exists.
