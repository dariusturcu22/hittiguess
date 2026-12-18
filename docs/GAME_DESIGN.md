# GAME_DESIGN.md: Game Rules and Mechanics

## Core concept

Players listen to a song, guess when it was released, and place it on their personal chronological timeline. The game ends at the end of the round in which someone completes their timeline. Every player tied on the most cards wins.

## Groups

Anyone can create a group and becomes its admin. Groups are shared via an invite link or a 4-letter join code, both active at any time. A group holds up to 8 members, and a player can belong to only one group at a time. The admin is marked with a crown icon and can promote another member to admin at any time, not only when leaving.

On joining, a player sets a per-group display name and avatar. Both default to their account profile, can be edited, and stay private to that group. Other members only see the per-group identity, never the player's real profile. There is no friends system.

Text chat and voice chat open as soon as the group exists. Voice is a standing room anyone can join or leave freely, not a call someone starts. Chat and voice belong to the group and remain available between games. Only the admin configures game settings (playlists or difficulty, DJ mode, and win-condition card count). Other members see updates live but cannot edit them.

Only the admin can start a game session. Selecting Start game in the lobby opens an audio check first, and the game starts from there. Once a session starts, the group locks to new members. A group can play multiple sessions over its lifetime; the admin can start another after one finishes.

The admin can remove another member while the group is open. Removal blocks that account from rejoining the same group and closes its sockets after commit. Admin transfer is separate from removal.

A group is deleted if the admin does not start a session within 30 minutes of creation, or within 30 minutes of the previous session ending. If the admin leaves, another member takes over as admin; if nobody remains, the group is deleted. Closing the app does not remove anyone; only leaving explicitly does. Reopening the app returns a player to their active group.

## Setup and song selection

- Each player starts with 1 card on their personal timeline as a starting anchor, plus 2 tokens.
- The admin selects a difficulty tier (Easy, Medium, Hard) or Custom (one or more accessible playlists or a pasted playlist source).
- DJ mode defaults to rotating, passing the role each round, or can be set to fixed so one player stays DJ all game. The admin can change this setting anytime before the session starts.
- The admin sets the win-condition card count: minimum 5 always, maximum 20 for 2-3 players, maximum 15 for 4-8 players.

Confirming a difficulty tier saves Easy, Medium, or Hard without picking songs yet. Starting the session builds a hidden pool of `connected players * target card count * 3` songs. Selection uses prepared global scores in the core service and requires `VERIFIED` songs with at least 5 Wikidata sitelinks. It prefers the saved difficulty tier, widens to the other tiers if short, and then widens to in-scope `VERIFIED` songs with no prepared score. The list is deduplicated by normalized primary artist and title, shuffled, held only for the session, and never saved as a playlist. If the catalog stays too small after widening, Start returns an error stating how many songs are available and how many are needed. Custom mode runs the selected playlists or pasted source through the same deduplication and shuffle.

## Roles

The DJ and the active player are separate roles.

- DJ: opens the real YouTube page or app and plays the song there. Holds no in-app playback controls beyond the link-out action. Playback, pausing, and closing happen on YouTube. The round timers start when the active player locks a placement, with no separate DJ trigger. The DJ does not guess or earn tokens.
- Active player: the player taking the current turn. Listens to the song and places a guess on their own timeline.

## Each turn

A round is one full pass through the active-player rotation. Every player takes one turn before the round number advances. Each turn runs in this order:

1. The DJ plays the song on the real YouTube page (remote sessions) or the real YouTube app (in-person sessions).
2. A connected active player has 3 minutes to place a guess before, after, or between cards on their timeline and lock it in. Lock-in plays a sound effect. If the 3-minute deadline expires while connected, the turn skips without marking the player as departed.
3. The active player's remote audio stream cuts off on lock-in, even if the song is still playing for the DJ.
4. A 4-second countdown follows lock-in so other players can prepare to bet. The result of the placement stays hidden until the reveal.
5. A 15-second betting window opens. Every active player who holds a token, except the active player and the DJ, can bet simultaneously on a gap in the active player's timeline other than the active player's chosen gap. Two bettors cannot share a gap, and a player can bet only once per round. If no player holds a token, this window is skipped. Eligible bettors can vote to skip betting; once every eligible bettor has bet or skipped, the window closes early. The DJ cannot bet because the DJ sees the track and knows its release year. The DJ starts with the same tokens as everyone, and they stay unused while the player is DJ. An arbitrary member cannot end betting alone. Placing a bet is concurrency-safe: only the first accepted bet on a gap succeeds, and a failed attempt does not spend the player's token.
6. When the betting window closes, the song reveals automatically with artist, title, and release year. Nobody triggers the reveal manually, including the DJ.
7. Scoring resolves, and the revealed card stays visible for 6 seconds before the next turn:
   - Correct placement: the active player keeps the card. When the song shares a release year with an adjacent card on the timeline, either order is correct. All accepted bets lose their spent tokens.
   - Wrong placement: the game checks the objectively correct gap on the active player's timeline against accepted bets. Equal release years can make multiple gaps correct; the earliest accepted bet on a correct gap wins.
   - Winning bettor: wins the card instead of the active player. The card inserts automatically at its objective position on the winning bettor's own timeline, not at the gap index they bet on. All other bettors lose their spent tokens. A winning bettor receives only the card, never a bonus token.
   - Unclaimed wrong placement: if no accepted bet sits on a correct gap, the card is discarded.
8. Next turn: after scoring resolves, the active-player role passes to the next player automatically. The DJ role stays fixed or rotates per the group setting.

## Earning tokens

During placement before lock-in, the active player can guess the song's title and artists in two fields beside the lock-in button. The title gets one guess. Artists are guessed one at a time: a correct artist locks in and lets the player try another credited artist, a wrong artist ends artist guessing for that turn, and an already-guessed artist cannot be submitted again. Guessing the title plus at least one artist earns 1 token (maximum 1 per turn), spendable on a future bet.

Other players (except the DJ) can guess under the same rules for the leaderboards without earning tokens. Typo tolerance normalizes both the guess and canonical answer (lowercase, strip punctuation, strip diacritics, collapse whitespace) and accepts a Damerau-Levenshtein edit distance of at most 1 regardless of title length; see [DECISIONS.md](DECISIONS.md).

## Winning

Reaching the win-condition card count does not end the game mid-round. The current round finishes so every player due a turn gets one, and the game ends when the round completes. An exhausted song queue also ends the game with current standings, even if nobody reached the target. Every player tied on the most cards wins and shares first place. Results rank players by cards, artists guessed, and titles guessed, with equal values sharing a place.

## Reconnecting, recovery, and retained history

A disconnected player (closed tab or dropped network) stays in the session with their timeline, tokens, and turn order unchanged. Reopening the app prompts them to rejoin their active session.

If the active player is disconnected when their turn starts, or disconnects mid-turn, they have 90 seconds to reconnect. After 90 seconds, their turn skips automatically and they remain in the session with their status unchanged. An explicit leave marks the player `Left`. A placement locked before an explicit leave still resolves and scores normally. A player marked `Left` stays visible with a distinct marker and drops out of future turns and DJ rotation, while cards already on their timeline still count toward final results.

After a backend restart, active sessions retain their cards, tokens, and turn state. Players start disconnected until their sockets return, and timed transitions resume from stored deadlines. A transition that fails is retried until it succeeds, so a game never stalls on a failed timer. Ten minutes with no connected players abandons the session. A player who reconnects before then clears that countdown, and a later drop of everyone starts a fresh 10 minutes.

Normal completion and abandonment save compact participant-only history before temporary session rows are removed. Interrupted games appear in history but never count as competitive wins. History survives group expiry and departure, and later group members cannot read earlier games. The latest normal result per group remains available for export until that group's next normal completion replaces it.

## Playing while away

A player can use other app pages (such as creating a playlist or editing a song) while a group or game session is active without leaving. The session minimizes to a persistent widget showing the active player, round number, and the player's own token count. A countdown appears only when the current phase has a server deadline.

If the player's turn starts while they are on another page, a sound plays once for that turn and a clickable banner returns them to the game. Reconnecting does not repeat the alert. Browser sound playback requires a prior keyboard or pointer interaction.

## Interaction and animation

Timeline placement uses drag-and-drop. Dragging a card between two existing cards opens the gap without overlap, and the layout settles once dropped.

The artist and title guess box shows immediate animated feedback on submission. Earning a token animates a token dropping into the active player's pile. A correct partial guess or spectator guess shows success feedback without a token animation, and an incorrect guess shows distinct feedback. Reduced-motion preferences disable drop and shake animations.

Voice chat renders as a 76px right-hand sidebar with no collapse control, shown on the group lobby and session pages. Outside the call, it lists who is in the call with the same avatars and speaking rings above the join-call button. Once a player joins the call, the rail stays visible everywhere until they leave, including during the minimized away state. It displays vertically stacked circular per-group avatars (with initial fallback), names underneath, speaking indicator rings (microphone activity only, excluding shared song audio), and mute/deafen overlays. Mute and deafen states sync over the existing voice peer connections and reset when a member leaves. When a member leaves, remaining avatars animate smoothly into the gap.

Text chat renders as a semi-transparent overlay in the bottom-left corner, toggled by a keybind or button, showing plain username-and-message lines with no threading.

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

Chromium browsers on macOS and Linux can share a single tab's audio, which the app does not use. New groups start in rotating DJ mode. Voice and text chat remain available from group creation onward; see [ARCHITECTURE.md](ARCHITECTURE.md) for the technical implementation.

Online play needs a desktop browser. The DJ shares the song's audio through screen capture, which a phone browser cannot do, so online play is desktop only (`DECISIONS.md`, 2026-12-14). On a phone a visitor can set up a group and change settings, but cannot DJ or hear the song. The lobby and the group invite join page show a notice on phone-sized screens that names the supported desktop browsers.

## Audio check

Selecting Start game in the lobby moves the group into an audio check visible to every member. Members can still join or leave, which updates who must share; game settings stay locked.

- Rotating mode requires every connected player to share and pass the test, because everyone DJs equally often. Any player whose browser cannot share blocks start and sees instructions to open the game in Chrome or Edge on Windows or Mac.
- Fixed mode requires only the selected DJ to share and pass; other players wait.
- The host can switch a rotating check to a fixed DJ chosen from players whose share has passed. A fixed DJ never takes a guessing turn.
- If nobody in the group can share, the game cannot start, and the only exit is Back to lobby, which cancels the check.

Each required player shares their entire screen with system audio once. The test monitors the shared track's level and passes once it stays above threshold for half a second. A share with no audio track fails immediately with instructions to enable Share system audio. A share with no sound for 20 seconds displays "No audio detected" while continuing to listen. Because the game tab's own audio is excluded, the test asks the player to play external audio such as a song on YouTube. Status updates live for everyone. Start game stays disabled until every required player passes, enforced by the server as well.

## Stopped share

If a required share stops mid-game (clicking Stop sharing, closing the shared screen, reloading the page, or a required DJ disconnecting past a 10-second grace period), the game pauses for everyone with `"<name> stopped sharing, waiting for them to share again"`. That player receives the share prompt and audio test inline, and the game resumes once the test passes, restarting the current phase timer. Placement and betting pause while stopped.

Rotating mode requires every remaining share-capable player; fixed mode requires only its DJ. If a player leaves, they drop from the requirement and any pause waiting on them resumes. If a fixed DJ leaves, the role passes for the rest of the game to a remaining share-capable player not taking the current turn (preferring one who already passed; otherwise the game pauses until their share passes). If nobody remaining can share, the DJ role rotates as before and the game continues without shared audio.

## Semi-remote play mode (one room)

At the public launch the app offers room mode to every group. The online remote mode stays available only to allowlisted accounts and is not promoted.

The group admin chooses room mode in the lobby settings. Room mode has no audio check, audio pause, or screen sharing. The rest of the app, including playlists, chat, and voice, works as before.

- The device that starts the lobby is the TV by default. The TV is a display and not a player, and it is not counted as a member. The host plays by joining with the 4-letter code from their own phone or laptop with their account, so the same account on two devices causes no conflict. The TV shows every player's timeline, the active player, a small tag with the DJ's name, the turn timer, and the reveal, with the same game screens as online play and only the inapplicable controls removed. It never shows the song title, artist, release year, or placement result before the reveal.
- Every other member joins by the 4-letter code on any device: phone, tablet, or laptop. Controller screens exist for desktop too. There is no paired device and no pairing code.
- The DJ is a player. The DJ rotates by default or stays fixed, set in the host's game settings exactly as in online play. The DJ opens each song on the real YouTube page or app and plays it out loud for the room. The DJ never places a card, never guesses, and never bets.
- Every other player takes turns, guesses, and bets. The active player moves their card on the same full-size timeline as online play, up to 20 cards, with no miniature cards, and presses Lock in. The artist and title guess fields sit under the timeline. On a phone, Lock in sits directly under the timeline and the guess fields sit at the bottom of the page.
- Betting on a controller uses the normal timeline. During the 15-second betting window a player moves a token into a gap and then presses Lock in. The player can move the token freely before locking, and a locked token is final. The first player to lock a token into a gap takes that gap, as in the board game. Skip bet sits under Lock in. A winning bettor's token is spent and the winner gets only the card, as in online play. Tokens, scoring, and the win condition are the same as online play. Online play keeps its own rule: a token is placed the moment it is dropped, with no Lock in step.
- Guests can join a room game by the 4-letter code with no account. See the guest play rules in `DECISIONS.md` (2026-12-18). Guests choose a name and a ready-made picture, cannot use playlists, history or uploads, and can use chat.
- Room mode holds 2 to 8 players, the group limit.
- A disconnected active player keeps their cards and turn order. After 90 seconds their turn skips without marking them `Left`, and they can rejoin their next turn. An explicit leave marks them `Left`, but a placement locked before leaving still scores. If the DJ is offline, the active player's screen also shows the YouTube link.

## Ads

YouTube ads play unmodified, and the DJ has no in-app control to signal when they end. The active player listens and places their guess when ready, so the countdown and betting timers start from lock-in rather than playback start.

## Song source quality

Playback uses the song's stored primary YouTube upload. Alternate uploads of the same recording map to the same catalog song. Automatic Topic-upload searches and upgrade suggestions are dropped.

## Data quality

An incorrect year on a card breaks the game for all players. Players can report a wrong year with a message, their suggested year, and one or more sources.

After the combined LLM precheck identifies and classifies a submission, exact agreement among MusicBrainz, Discogs, and Wikidata locks the year without Wikipedia extraction or year reconciliation. Otherwise Wikipedia is consulted too, and the earliest year reported by at least two sources becomes the verified year; a later year never outvotes it. Anything else lands at `NEEDS_REVIEW`. When no source has an answer, the video's upload year is proposed for review, and `MANUAL_ENTRY` applies only when no upload year exists either. Admin-seeded songs follow the same rules and never skip verification.

A genuinely new `VERIFIED` song enters the shared catalog as soon as the pipeline finishes, even if a user only requested details and never clicked Add. Playlist membership requires a separate explicit action. Unverified previews wait for submission, while background imports and admin processing follow their own persistence rules. Recognized alternate uploads reuse the existing song instead of creating a duplicate catalog entry.

Shared-song edits require an editable status (`UNVERIFIED` or `MANUAL_ENTRY`) and write access to every playlist containing that song.

## Future game mode ideas, not currently scoped

None of these modes have a story in `PROJECT_STATE.md`. Genre enrichment and genre game modes are dropped; see [DECISIONS.md](DECISIONS.md).

- Decade Challenge: songs only from a specific decade.
- Underground Mode: only songs below a certain mainstream threshold.
- Speed Round: shorter clip, faster guessing timer.
