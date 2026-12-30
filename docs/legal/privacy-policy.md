# Privacy Policy

Last updated: 2026-12-30

This policy says what hittiguess stores about you, why, for how long, and what you can do about it. hittiguess is a multiplayer music guessing game.

## Who is responsible

Darius Turcu runs hittiguess as an individual and is the data controller. Contact: contact@hittiguess.com.

## Age

You must be at least 16 to use hittiguess. Sign-up asks you to confirm that you meet this age.

## What is stored

### Your account

- Username and email address.
- Password, stored only as a hash. A Google account has no password here.
- For Google sign-in, your Google account identifier and the address of your Google profile picture.
- A profile picture that you upload, your ready-made character, and which picture you chose to show.
- If you turn on two-step sign-in: an encrypted secret and hashed backup codes.
- The date the account was created, sign-in protection counters, whether the first-run guide was closed, whether an administrator removed a provider profile picture, and whether an administrator has suspended the account, muted its chat or marked it as a test account.
- Which version of the Terms of Service and Privacy Policy you accepted, and when.
- Hashes of the tokens that keep you signed in, verify your email address and reset your password.

### Playlists and songs

- Playlists you create or join, with their name, description, color, cover picture and invite code.
- Your membership of each playlist: your permissions, your display name and your picture there.
- Playlists you save, and bans from a playlist.
- Songs you add: title, artists, release year, YouTube video ID and related details.
- Playlist imports: the videos in the import, their progress and your username.
- How many song lookups you used on each day.

### Groups and games

- Your membership of a group: your display name and picture there.
- Text chat messages in a group.
- The state of a running game, and the latest results of the group.
- Game history: the display name, result and counts of each player, with the date and settings of the game.
- To count how many people play, hittiguess saves a random ID on your device. The server keeps a scrambled copy of it with the game history. The ID is not made from your name or your device details.
- Song statistics: whether a turn placed a card correctly and how many title and artist guesses were right. The record holds a random player identifier in place of your account. A separate table links that identifier to your account.

### Guests

A guest joins the in-room games of one lobby by a code and has no account. hittiguess creates a temporary record with the name and the picture the guest picks, the group, a hashed restore token and the time of a removal. The record is deleted when the guest leaves an open lobby, when the host removes the guest from an open lobby, and when the lobby closes. After a game, the lobby closes if no new game starts within 30 minutes. A guest who is removed or leaves during a game is deleted when the game ends.

Some data about a guest's game stays after that. The guest's name stays in the game history of the other players. Song statistics and internal events about the game stay for their normal periods.

### Reports and moderation

- A song report: your account, your message, a suggested year and sources.
- A song confirmation: your account and the song.
- A report about a playlist, an account or a chat message: your account, your message and a copy of the reported text. The reported person does not see who reported. Only administrators see reports.
- Administrator actions, including takedowns: the administrator, the action, the target, the time and, for a takedown, the removed name or title and the reason.
- A copyright or abuse notice that you send by email stays in the project mailbox.

### Technical data

- The IP address of each request, used to limit request rates and to protect sign-in. The application holds these counters in memory.
- Server logs, traces, metrics and error reports. They can contain account identifiers and usernames. The hosting providers also record requests, including IP addresses.
- Internal events such as sign-ins, failed sign-ins, game starts and game ends. Most name an account by its identifier. A failed sign-in records no name.

## Voice and song audio

Voice chat runs directly between the browsers of the people in a group. hittiguess does not record or store it. In the remote play mode, which only allowed accounts can use, the DJ's browser captures the song audio and sends it directly to the other players. hittiguess does not record or store it. When a direct connection fails, Cloudflare relays the audio without storing it. In a direct connection, the other participants' browsers can see your IP address. In-room games have no voice chat in the app.

If you turn on the moving sound bars, your browser uses the microphone to measure how loud the room is. The sound is not recorded and does not leave your device.

## Why the data is used

hittiguess uses the data to run accounts, playlists and games, to show results and history, to set song difficulty, to limit abuse and handle reports, and to find and fix faults. hittiguess has no advertising, sells no data and uses no third-party analytics or tracking service.

Under GDPR, hittiguess processes account, playlist, and game data to perform the service you ask for (contract performance). hittiguess processes rate-limit counters, security logs, moderation records, and error reports to keep the service safe and working (legitimate interest).

## Who receives data

| Provider | What it does | What it receives |
| - | - | - |
| Vercel | Hosts the website | Web requests, including IP addresses |
| Microsoft Azure Container Apps | Hosts the backend | All data that the backend processes, and request logs |
| Neon | Hosts the databases | The stored data |
| Cloudflare | Helps browsers connect and relays audio | IP addresses and relayed audio |
| Resend | Sends account email | Your email address and the message, with its verification or reset link |
| Sentry | Collects error reports and backend traces | Error details and technical request data. Browser traces are disabled |
| Grafana Cloud | Collects logs, traces and metrics | Server logs, which can contain account identifiers and usernames |
| Google | Google sign-in and the YouTube API | Sign-in data when you choose Google. Video and playlist identifiers |
| DeepInfra and OpenAI | Help identify songs | Song and video details such as titles, artists and channel names. No account data |
| MusicBrainz, Discogs, Wikidata and Wikipedia | Song facts | Song titles and artist names |
| YouTube | Plays songs | Your visit to a video page or app, under Google's own terms |

hittiguess uses YouTube API Services. The Google Privacy Policy applies to them: https://www.google.com/policies/privacy. hittiguess never embeds a YouTube player. A song opens on YouTube's own page or app.

Other users see your username, display names, pictures, public playlists, chat messages in a shared group and game results. A Google profile picture loads from Google's servers in the browser of the person who sees it.

## Transfers outside your country

Several providers in the table are based outside Romania, including in the United States, so data can be processed outside Romania and the European Economic Area. US-based providers (Vercel, Neon, Cloudflare, Resend, Sentry, Google, OpenAI, and DeepInfra) rely on Standard Contractual Clauses or the EU-US Data Privacy Framework where applicable.

## How long data is kept

| Data | Kept for |
| - | - |
| Account, playlists, saved playlists, song lookup counts | Until you delete the account, or delete or leave the playlist |
| Account whose email address was never verified | 7 days, then deleted. A suspended account is not deleted this way |
| Sign-in tokens | 7 days, or 30 days with "Remember me", then deleted |
| Password reset token | 1 hour, or until used, then deleted |
| Email verification token | 24 hours, then deleted |
| Group, its members, chat messages and latest results | Until the group is deleted. A group expires 30 minutes after it is created or its game ends, unless a game starts |
| Guest record | Until the guest leaves, is removed or the lobby closes, as described above |
| Game history | Until every account in that game is deleted |
| Catalog songs | No fixed limit. A song stays after the account that added it is deleted, without a link to the account |
| Video durations from YouTube | Refreshed or cleared within 29 days |
| Finished playlist imports and finished song processing runs | 30 days |
| Internal events and song statistics for single turns | 365 days. Totals per song, which name no player, have no limit |
| Open content report | Until an administrator reviews it |
| Closed content report | 90 days after it is closed |
| Song reports and confirmations | Song reports are reviewed and removed after 2 years. Confirmations stay until deleted with your account |
| Administrator action records, including takedowns | 2 years |
| Copyright and abuse notices in the mailbox | 3 years |
| Server logs, traces and error reports | 30 days at the providers |
| Rate limit and sign-in counters | In memory, for minutes |

Expired records are removed by scheduled jobs, so removal can happen some time after the period ends.

## Your choices and rights

- **See and export your data.** Use the download action in Settings (`GET /api/users/me/export`).
- **Correct your data.** Change your username, email address and picture in Settings (`PATCH /api/users/me`).
- **Delete your account.** Use the delete action in Settings (`DELETE /api/users/me`). Leave any running game first.
- **Suspended accounts.** A suspended account can still export and delete its data. Sign in on the login page with your password and second step, or with Google, and follow the choices shown there.
- **Object or restrict processing.** You can object to or ask to restrict processing based on legitimate interest, and you can complain to the Romanian data protection authority (ANSPDCP, https://www.dataprotection.ro).
- **Anything else.** Write to contact@hittiguess.com.

When you delete your account:

- Your account, chat messages, saved playlists, tokens and two-step data are deleted.
- Playlists where you are the only member are deleted. A shared playlist that you own passes to another member.
- Songs you added stay in the catalog without your name.
- Game history shows "Deleted player" in place of your name, and the copy of your random ID there is deleted. A game with no remaining account is deleted.
- The link between your account and your song statistics is deleted. Internal events that name your account are deleted, including a game event that also names other players.
- Your song reports stay without your account.
- Content reports stay, including reports about your account, until the periods above remove them.
- Administrator action records stay.
- Records of your playlist imports keep your username until they are removed after 30 days. The latest results of a group keep your display name until the group is deleted.

## Cookies and browser storage

All cookies and storage keys below are strictly necessary to run the service or to keep a choice that you made, except `hittiguess-player-id`, which counts how many people play. No advertising or analytics cookies are set.

### Cookies

| Name | Purpose | Lifetime |
| - | - | - |
| `access_token` | Signed sign-in token, HTTP-only | 15 minutes |
| `refresh_token` | Gets a new access token, HTTP-only, sent only to `/auth` | 7 days, or 30 days with "Remember me" |
| `session_hint` | Tells the website that a session exists, holds no secret | As long as the refresh token |
| `XSRF-TOKEN` | Protects against forged requests | Browser session |
| `sidebar_state` | Keeps the sidebar open or closed | 7 days |
| `oauth2_auth_request` | Protects Google sign-in, HTTP-only | 180 seconds |

### Local storage (stays until you clear it)

- `theme`: light, dark or system.
- `hittiguess-microphone-device-id`, `hittiguess-speaker-device-id`: chosen audio devices.
- `hittiguess-microphone-volume`, `hittiguess-speaker-volume`, `hittiguess-song-volume`: volume levels.
- `hittiguess-noise-gate-sensitivity`, `hittiguess-rnnoise-enabled`: noise settings.
- `hittiguess-muted-chat-players`: the player identifiers whose chat messages this browser hides. An administrator can also mute an account's chat, which is stored with the account.
- `hittiguess-guest-restore-token`: lets a guest rejoin after a page reload.
- `hittiguess-player-id`: a random ID that counts how many people play. It is created when you play a game.
- `hittiguess-active-playlist-import`: the playlist import in progress.

### Session storage (lasts while the tab is open)

- `hittiguess-round-intro-seen-[sessionId]`: the round intro was shown.
- `hittiguess.audioShareWarningDismissed`: a closed audio sharing notice.
- `hittiguess.browserSupportNoticeDismissed.[issue]`: a closed browser support notice.
- `hittiguess-guest-results-[sessionId]`: a guest's results after the game.
- `bulk-import-progress-events`, `bulk-import-connection-state`: import progress.

Error reporting with Sentry sets no cookie, stores nothing in the browser and records no session replay.

## Changes

This policy changes when the app's use of data changes. The date at the top shows the latest version.
