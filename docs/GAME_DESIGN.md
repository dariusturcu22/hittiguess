# GAME_DESIGN.md: Game Rules and Mechanics

## Core concept

Players listen to a song, guess when it was released, and place it on their personal chronological timeline. The game ends at the end of the round in which someone completes their timeline. Every player tied on the most cards wins.

## Groups

Anyone can create a group and becomes its admin. Groups are shared via an invite link or a 4-letter join code, both active at any time. A room group holds up to 16 members and a remote group holds up to 8. A group with more than 8 members cannot switch to remote. A player can belong to only one group at a time. The admin is marked with a crown icon and can promote another member to admin at any time, not only when leaving.

On joining, a player sets a per-group display name and avatar. Both default to their account profile, can be edited, and stay private to that group. Other members only see the per-group identity, never the player's real profile. There is no friends system.

Text chat and voice chat open as soon as the group exists. Voice is a standing room anyone can join or leave freely, not a call someone starts. Chat and voice belong to the group and remain available between games. Only the admin configures game settings (play mode, playlists or difficulty, DJ mode, and win-condition card count). Other members see updates live but cannot edit them.

Only the admin can start a game session. In remote mode, selecting Start game in the lobby opens an audio check first, and the game starts from there. In room mode, Start game begins the session directly (see Semi-remote play mode). A game needs `connected players * target card count * 3` songs, from a difficulty or from playlists, because wrong guesses use up songs too. With fewer songs the lobby warns the admin that the songs could run out, and the game does not start. Once a session starts, the group locks to new members. A group can play multiple sessions over its lifetime; the admin can start another after one finishes.

The admin can remove another member while the group is open. Removal blocks that account from rejoining the same group and closes its sockets after commit. Admin transfer is separate from removal.

A group is deleted if the admin does not start a session within 30 minutes of creation, or within 30 minutes of the previous session ending. If the admin leaves, another member takes over as admin; if nobody remains, the group is deleted. Closing the app does not remove anyone; only leaving explicitly does. Reopening the app returns a player to their active group. A player who left by accident is asked "You left the game. Rejoin?" (or "lobby") on the join screens, and an account also when it opens the app or uses Back. A guest who opens the app goes back to their place at once. A returning browser keeps its seat and never takes a second one.

## Setup and song selection

- Each player starts with 1 card on their personal timeline as a starting anchor, plus 2 tokens.
- The admin selects a difficulty tier (Easy, Medium, Hard) or one or more accessible playlists. The two exclude each other.
- Play mode defaults to room. The admin can switch between room and remote mode anytime before the session starts. Remote mode is offered only to allowlisted accounts.
- DJ mode defaults to rotating, passing the role each round, or can be set to fixed so one player stays DJ all game. DJ mode applies in both room and remote mode. The admin has to choose the player before a fixed DJ can be saved. If that player leaves the lobby, the settings ask for a new choice, and a game that starts without one uses the player who joined first.
- The admin sets the win-condition card count: minimum 5 always, maximum 20 for 2-3 players, maximum 15 for 4 or more players. A game starts with the saved target lowered to the maximum for the players in it.

Confirming a difficulty tier saves Easy, Medium, or Hard without picking songs yet. Starting the session builds a hidden pool of `connected players * target card count * 3` songs. Selection uses prepared global scores in the core service and requires `VERIFIED` songs with at least 5 Wikidata sitelinks. It prefers the saved difficulty tier, widens to the other tiers if short, and then widens to in-scope `VERIFIED` songs with no prepared score. The list is deduplicated by normalized primary artist and title, shuffled, held only for the session, and never saved as a playlist. If the catalog stays too small after widening, Start returns an error stating how many songs are available and how many are needed. Custom mode runs the selected playlists or pasted source through the same deduplication and shuffle, and needs the same number of songs after it.

## Roles

The DJ and the active player are separate roles.

- DJ: opens the real YouTube page or app and plays the song there. Holds no in-app playback controls beyond the link-out action. Playback, pausing, and closing happen on YouTube. The round timers start when the active player locks a placement, with no separate DJ trigger. The DJ does not guess or earn tokens. The DJ can skip a song before the reveal, at most 3 times per game.
- Active player: the player taking the current turn. Listens to the song and places a guess on their own timeline.

## Each turn

A round is one full pass through the active-player rotation. Every player takes one turn before the round number advances. Each turn runs in this order:

1. The DJ plays the song on the real YouTube page (remote sessions) or the real YouTube app (in-person sessions).
2. A connected active player has 3 minutes to place a guess before, after, or between cards on their timeline and lock it in. Lock-in plays a sound effect. If the 3-minute deadline expires while connected, the turn skips without marking the player as departed.
3. The active player's remote audio stream cuts off on lock-in, even if the song is still playing for the DJ.
4. A 4-second countdown follows lock-in so other players can prepare to bet. The result of the placement stays hidden until the reveal.
5. A 30-second betting window opens. Every active player who holds a token, except the active player and the DJ, can bet simultaneously on a gap in the active player's timeline other than the active player's chosen gap. Two bettors cannot share a gap, and a player can bet only once per round. If no player holds a token, this window is skipped. Eligible bettors can vote to skip betting; once every eligible bettor has bet, skipped or left, the window closes early. The DJ cannot bet because the DJ sees the track and knows its release year. The DJ starts with the same tokens as everyone, and they stay unused while the player is DJ. An arbitrary member cannot end betting alone. Placing a bet is concurrency-safe: only the first accepted bet on a gap succeeds, and a failed attempt does not spend the player's token.
6. When the betting window closes, the song reveals automatically with artist, title, and release year. Nobody triggers the reveal manually, including the DJ.
7. Scoring resolves, and the revealed card stays visible for 6 seconds before the next turn:
   - Correct placement: the active player keeps the card. When the song shares a release year with an adjacent card on the timeline, either order is correct. All accepted bets lose their spent tokens.
   - Wrong placement: the game checks the objectively correct gap on the active player's timeline against accepted bets. Equal release years can make multiple gaps correct; the earliest accepted bet on a correct gap wins.
   - Winning bettor: wins the card instead of the active player. The card inserts automatically at its objective position on the winning bettor's own timeline, not at the gap index they bet on. All other bettors lose their spent tokens. A winning bettor receives only the card, never a bonus token.
   - Unclaimed wrong placement: if no accepted bet sits on a correct gap, the card is discarded.
8. Next turn: after scoring resolves, the active-player role passes to the next player automatically. The DJ role stays fixed or rotates per the group setting.

### Skipping a song

Only the DJ of the current round can skip. A skip is allowed at any time before the reveal, also after lock-in during the countdown or betting. It is not allowed while the game is paused.

- The same player keeps the turn and gets a new unused song with a fresh 3-minute timer. The DJ and the round number stay the same.
- The skipped song does not come back in that game.
- Bets are cancelled and their tokens return. Guesses on the skipped song are cleared, and tokens and artist or title tallies earned from them are taken back.
- Other players see "Song skipped. New song coming up." with no title and no year.
- A game has 3 skips in total.
- The DJ picks a reason: Broken link, Not suitable, or Song was leaked. The song goes to the admin review queue with that reason.
- When no unused song is left, the game ends.

## Earning tokens

A player can collect any number of tokens. There is no maximum. The only use of a token is a bet. Tokens never buy a card, unlike the three-tokens rule of the original game, and unused tokens do not count at the end.

During placement before lock-in, the active player can guess the song's title and artists in two fields beside the lock-in button. The title gets one guess. Artists are guessed one at a time: a correct artist locks in and lets the player try another credited artist, a wrong artist ends artist guessing for that turn, and an already-guessed artist cannot be submitted again. Guessing the title plus at least one artist earns 1 token (maximum 1 per turn), spendable on a future bet.

Other players (except the DJ) can guess under the same rules for the leaderboards without earning tokens. Typo tolerance normalizes both the guess and canonical answer (lowercase, strip punctuation, strip diacritics, collapse whitespace) and accepts a Damerau-Levenshtein edit distance of at most 1 regardless of title length. A part of a title in round or square brackets is optional: a title guess may include it or leave it out. See [DECISIONS.md](DECISIONS.md).

## Winning

Reaching the win-condition card count does not end the game mid-round. The current round finishes so every player due a turn gets one, and the game ends when the round completes. An exhausted song queue also ends the game with current standings, even if nobody reached the target. Every player tied on the most cards wins and shares first place. Results rank players by cards, artists guessed, and titles guessed, with equal values sharing a place. The places after a tie are skipped, so two players in first place are followed by third place. A board where nobody guessed has no leader.

## Reconnecting, recovery, and retained history

A disconnected player (closed tab or dropped network) stays in the session with their timeline, tokens, and turn order unchanged. Reopening the app prompts them to rejoin their active session.

If the active player is disconnected when their turn starts, or disconnects mid-turn, they have 90 seconds to reconnect. After 90 seconds, their turn skips automatically and they remain in the session with their status unchanged. An explicit leave marks the player `Left`. A placement locked before an explicit leave still resolves and scores normally. The admin can remove a player during a game from the players list. A removed player is marked `Left` the same way, cannot read the game any more, and cannot rejoin the group. A player marked `Left` stays visible with a distinct marker and drops out of future turns and DJ rotation, while cards already on their timeline still count toward final results.

After a backend restart, active sessions retain their cards, tokens, and turn state. Players start disconnected until their sockets return, and timed transitions resume from stored deadlines. A transition that fails is retried until it succeeds, so a game never stalls on a failed timer. Ten minutes with no connected players abandons the session. A player who reconnects before then clears that countdown, and a later drop of everyone starts a fresh 10 minutes.

Normal completion and abandonment save compact participant-only history before temporary session rows are removed. Interrupted games appear in history but never count as competitive wins. History survives group expiry and departure, and later group members cannot read earlier games. The latest normal result per group remains available for export until that group's next normal completion replaces it.

## Playing while away

A player can use other app pages (such as creating a playlist or editing a song) while a group or game session is active without leaving. The session minimizes to a persistent widget showing the active player, round number, and the player's own token count. A countdown appears only when the current phase has a server deadline.

If the player's turn starts while they are on another page, a sound plays once for that turn and a clickable banner returns them to the game. Reconnecting does not repeat the alert. Browser sound playback requires a prior keyboard or pointer interaction.

## Interaction and animation

Timeline placement uses drag-and-drop. Dragging a card between two existing cards opens the gap without overlap, and the layout settles once dropped.

The artist and title guess box shows immediate animated feedback on submission. Earning a token animates a token dropping into the active player's pile. A correct partial guess or spectator guess shows success feedback without a token animation, and an incorrect guess shows distinct feedback. Reduced-motion preferences disable drop and shake animations.

Voice chat renders as a 76px right-hand sidebar with no collapse control, shown on the group lobby and session pages. Outside the call, it lists who is in the call with the same avatars and speaking rings above the join-call button. Once a player joins the call, the rail stays visible everywhere until they leave, including during the minimized away state. It displays vertically stacked circular per-group avatars (with initial fallback), names underneath, speaking indicator rings (microphone activity only, excluding shared song audio), and mute/deafen overlays. Mute and deafen states sync over the existing voice peer connections and reset when a member leaves. When a member leaves, remaining avatars animate smoothly into the gap.

Text chat renders as a semi-transparent overlay in the bottom-left corner, toggled by a keybind or button, showing plain username-and-message lines with no threading. A player can mute another player in chat, which hides that player's messages for them alone until they unmute. An admin can mute an account's chat for everyone: the account still reads chat and plays, and cannot send.

## Online play

- The DJ opens the real YouTube page in a new browser tab for remote sessions, or the real YouTube app for in-person sessions, never an embedded player.
- For remote sessions, that browser tab's system audio is captured through WebRTC and streamed to other players.
- Non-DJ players never see a YouTube embed or app, only the game UI.
- Reveal runs automatically when the betting window closes; nobody triggers it manually.
- Every DJ shares their audio once during the pre-game audio check and keeps that share running until the game ends. The share also stops when the player leaves the game or the group, at logout, and when the page unloads. An empty active-group answer counts as no group. DJ turns display "Open on YouTube to play" right away, and the running share's audio reaches other players only while that player is the DJ and the song is still hidden. YouTube opens in a new tab. Captured song audio travels on separate peer connections from voice so every player receives it without joining voice chat. Every player's card bars follow the DJ's audio, never a microphone.
- Browsers that cannot share song audio act as DJ only when no other player can, and see a dismissible warning in the lobby and game screen (listeners also see a warning when the DJ cannot share).
- Capture requests the entire screen with system audio because the YouTube tab does not exist yet when the share starts, and uses `restrictOwnAudio` so other players' voices playing in the game tab are not fed back into the song stream.

| Browser and platform | Shares the song | Source |
| --- | --- | --- |
| Chrome, Edge, Opera, Brave, Vivaldi on Windows | Yes, system audio | [MDN data](https://github.com/mdn/browser-compat-data/blob/main/api/MediaDevices.json), Chrome 74+ |
| Chromium browsers on ChromeOS | Yes, system audio | same |
| Chrome and Edge on macOS 141 or newer | Likely yes, system audio on macOS 14.2 or newer (one developer's test, not an official note; older macOS shares nothing and triggers the no-audio error) | [Pipe](https://blog.addpipe.com/getdisplaymedia-allows-capturing-the-screen-with-system-sounds-on-chrome-on-macos/) |
| Chromium browsers on macOS before 141 | No, tab audio only | MDN data |
| Chromium browsers on Linux | No, tab audio only | MDN data |
| Firefox, any platform | No, audio capture not implemented | [Bugzilla 1541425](https://bugzilla.mozilla.org/show_bug.cgi?id=1541425) |
| Safari on macOS | No, screen share has no audio track | [WebKit 186294](https://bugs.webkit.org/show_bug.cgi?id=186294), MDN data |
| Phones and tablets (iOS, iPadOS including desktop mode, Android) | No | MDN data, `getDisplayMedia` is missing or has no audio |

Chromium browsers on macOS and Linux can share a single tab's audio, which the app does not use. New groups start in remote play mode with rotating DJ mode. Voice and text chat remain available from group creation onward; see [ARCHITECTURE.md](ARCHITECTURE.md) for the technical implementation.

Online play needs a desktop browser. The DJ shares the song's audio through screen capture, which a phone browser cannot do, so online play is desktop only (`DECISIONS.md`, 2026-12-14). On a phone a visitor can set up a group and change settings, but cannot DJ or hear the song. The lobby and the group invite join page show a notice on phone-sized screens that names the supported desktop browsers. The lobby folds it to one line. Sign-up tells a desktop browser that cannot share song audio that it cannot DJ online, and sign-up and the remote lobby tell a browser without microphone capture or WebRTC that voice chat does not work. Room games show none of these notes.

## Audio check

Selecting Start game in the lobby in remote mode moves the group into an audio check visible to every member. Members can still join or leave, which updates who must share; game settings stay locked.

- Rotating mode requires every connected player to share and pass the test, because everyone DJs equally often. Any player whose browser cannot share blocks start and sees instructions to open the game in Chrome or Edge on Windows or Mac.
- Fixed mode requires only the selected DJ to share and pass; other players wait.
- The host can switch a rotating check to a fixed DJ chosen from players whose share has passed. A fixed DJ never takes a guessing turn. A fixed DJ is not a competitor: results, rankings, the winner, game history, statistics and the in-game player count leave them out. They are still shown as DJ. A player who takes the role over after having turns of their own stays in the results.
- If nobody in the group can share, the game cannot start, and the only exit is Back to lobby, which cancels the check.

Each required player shares their entire screen with system audio once. The test monitors the shared track's level and passes once it stays above threshold for half a second. A share with no audio track fails immediately with instructions to enable Share system audio. A share with no sound for 20 seconds displays "No audio detected" while continuing to listen. Because the game tab's own audio is excluded, the test asks the player to play external audio such as a song on YouTube. Status updates live for everyone. Start game stays disabled until every required player passes, enforced by the server as well.

## Stopped share

If a required share stops mid-game (clicking Stop sharing, closing the shared screen, reloading the page, or a required DJ disconnecting past a 10-second grace period), the game pauses for everyone with `"<name> stopped sharing, waiting for them to share again"`. That player receives the share prompt and audio test inline, and the game resumes once the test passes, restarting the current phase timer. Placement and betting pause while stopped.

Rotating mode requires every remaining share-capable player; fixed mode requires only its DJ. If a player leaves, they drop from the requirement and any pause waiting on them resumes. If a fixed DJ leaves, the role passes for the rest of the game to a remaining share-capable player not taking the current turn (preferring one who already passed; otherwise the game pauses until their share passes). If nobody remaining can share, the DJ role rotates as before and the game continues without shared audio.

## Semi-remote play mode (one room)

At the public launch the app offers room mode to every group. The online remote mode stays available only to allowlisted accounts and is not promoted.

New groups start in room mode. The admin can still pick room or remote in the lobby settings. Room mode has no audio check, audio pause, screen sharing, or voice rail, so the lobby and the invite page show no desktop-only notice for a room group and no voice sidebar. Players are in the same room, so they talk in person. The admin also sets DJ mode, rotating or fixed, for a room game. Playlists and chat work as before.

- Room play needs no TV. The host can turn on `Show the game on a TV` in the lobby settings and choose which joined member is the TV. The TV is an account or a guest on any device with a browser. It joins with the 4-letter code like everybody else.
- The TV is a member of the lobby and not a player. It never gets a turn, is never the DJ, and never guesses or bets. It is not in the results, the history or the statistics. It does not count for the minimum of 2 players, the maximum of 16, the songs that a game needs or the range of cards to win. A lobby with a TV can hold 17 members.
- The host cannot be the TV, because the TV has no controls and the host starts the game. The host role never moves to the TV. The fixed DJ cannot be the TV. Remote play has no TV, so a change to remote play turns it off. The TV cannot be turned off while 17 members are in the lobby.
- The host changes the TV between games only. When the TV leaves or is removed, TV mode turns off and the game goes on. A lost connection of the TV never pauses or ends a game. If everybody else leaves the lobby, TV mode turns off and that member becomes the host.
- The chosen device opens the TV screens by itself: the lobby with the code and the players, each turn, the bets, the reveal, the results, and the next game. The results stay for 2 minutes, then the lobby comes back.
- The active player drags their card into place on their own phone and taps Lock in. The TV shows where the player holds the card and never moves cards.
- The TV shows the active player's timeline, the turn timer, the bets, who guessed the artist or the title, every player's card and token count, and the reveal. The server never sends it the song title, artist, release year or placement result before the reveal.
- The DJ screen never shows the song's card (artist, title, year or color), in any mode.
- Each round has a DJ player, rotating by default or fixed. The DJ opens the song on the real YouTube page or app from their own phone and plays it out loud for the room. The DJ never places a card, guesses, or bets, and keeps the starting tokens unused. The DJ screen shows the link-out and no place, guess, bet, or Lock in controls. Room mode has no screen share, so the DJ only runs the song.
- The active player enters title and artist guesses on their phone. Other players place bets from their phones during the 30-second betting window. Tokens, scoring, and the win condition are the same as online play.
- Guests can join a room game by the 4-letter code with no account. See the guest play rules in `DECISIONS.md` (2026-12-18). Guests choose a name and a ready-made picture, which shows wherever their avatar shows, cannot use playlists, history or uploads, and can use chat. After a game a guest stays in the lobby with the same name and picture and can play again. The guest is deleted when they leave, when the host removes them, or when the lobby closes.
- Room mode holds 2 to 16 players, the DJ included. The TV does not count as a player.
- A disconnected active player keeps their cards and turn order. After 90 seconds their turn skips without marking them `Left`, and they can rejoin their next turn. An explicit leave marks them `Left`, but a placement locked before leaving still scores.

## Ads

YouTube ads play unmodified, and the DJ has no in-app control to signal when they end. The active player listens and places their guess when ready, so the countdown and betting timers start from lock-in rather than playback start.

## Song source quality

Playback uses the song's stored primary YouTube upload. Alternate uploads of the same recording map to the same catalog song. Automatic Topic-upload searches and upgrade suggestions are dropped.

## Data quality

An incorrect year on a card breaks the game for all players. Players can report a wrong year with a message, their suggested year, and one or more sources.

After the combined LLM precheck identifies and classifies a submission, exact agreement among MusicBrainz, Discogs, and Wikidata locks the year without Wikipedia extraction or year reconciliation. Otherwise Wikipedia is consulted too, and the earliest year reported by at least two sources becomes the verified year; a later year never outvotes it. Anything else lands at `NEEDS_REVIEW`. When no source has an answer, the original release year stated in the video's description is proposed for review, or the upload year when the description states none. `MANUAL_ENTRY` applies only when neither exists. A year taken from the video never replaces a year the song already has. A song with no year shows `No year`, never enters a game and is not printed on cards. Admin-seeded songs follow the same rules and never skip verification.

A genuinely new `VERIFIED` song enters the shared catalog as soon as the pipeline finishes, even if a user only requested details and never clicked Add. Playlist membership requires a separate explicit action. Unverified previews wait for submission, while background imports and admin processing follow their own persistence rules. Recognized alternate uploads reuse the existing song instead of creating a duplicate catalog entry.

Shared-song edits require an editable status (`UNVERIFIED` or `MANUAL_ENTRY`) and write access to every playlist containing that song.

## Future game mode ideas, not currently scoped

None of these modes have a story in `PROJECT_STATE.md`. Genre enrichment and genre game modes are dropped; see [DECISIONS.md](DECISIONS.md).

- Decade Challenge: songs only from a specific decade.
- Underground Mode: only songs below a certain mainstream threshold.
- Speed Round: shorter clip, faster guessing timer.
