# VISION.md: Product Vision

## What is this?

`hittiguess` is a Hitster-inspired multiplayer music game. Players hear a song, guess when it was released, and place it in chronological order on their personal timeline. Each turn follows one loop: hear a song, guess the year, place the card, and win or lose a token.

The library covers both widely recognized mainstream music and obscure or niche tracks. Playlists can focus on either side or mix both.

## Who is it for?

Friend groups. The game is built for playing with people you know, not strangers online. It works both at in-person gatherings and remotely.

## Open source, not a business

This is not a commercial product, and there is no monetization plan now or later. It is built for friends and family rather than to chase users or ad revenue. Reaching 100 to 200 active users within that circle is a complete success. Because a public launch is planned, the app meets public-product standards (legal pages, security review, monitoring) while staying free, open source, and free of ads or trackers.

There are no ads, no third-party trackers, and no selling user data. First-party analytics are wanted to improve the product for players.

Infrastructure cost stays low by design. The deployment targets $0/month across all services and tolerates roughly $20/month total if justified. If usage outgrows that capacity, the response is to balance the game, cap concurrent sessions, or queue players rather than buy more infrastructure.

## What does "done" look like?

A working multiplayer game with these capabilities:

1. A player creates a group and shares an invite link or join code. Friends join live, text and voice chat work immediately, and the admin can run as many sessions as the group wants; once a session ends, only the final results are kept.
2. Each round has an active player and a DJ for playback. The DJ opens the real YouTube page or app, never an embedded player inside the game.
3. The active player guesses where the song fits on their timeline. Other players can bet a token on their own guess after lock-in.
4. Scoring works accurately, the DJ role can be fixed or rotating per group settings, and the game ends with a winner.
5. Playlists span genres, moods, and eras with verified release years.
6. Users submit songs by pasting a link or searching by artist, title, or keyword, while the pipeline matches YouTube sources and verifies metadata automatically.
7. Built-in group voice and text chat work before, during, and between games without a separate app.
8. The UI is clean and fast on desktop; mobile support is a goal, though it does not yet match desktop.
9. Physical cards can be printed, cut out, and scanned for hybrid physical and digital play.

## What makes this different?

- Broad music coverage: mainstream and niche music receive equal support.
- AI-assisted metadata pipeline: multi-source verification (YouTube, MusicBrainz, Discogs, Wikidata) synthesized by an LLM, paired with community reporting to catch errors.
- Policy-compliant online multiplayer: playback uses official YouTube pages and APIs by construction, and group voice and text chat are built in.
- Community-maintained database: players submit songs, report incorrect years, and add sources so the database improves through play.

## Production standards

External integrations use official APIs and respect licenses. The project includes privacy and terms drafts, GDPR account controls (settings, data export, deletion), and production observability. Public launch waits on publishing the legal pages, completing the remaining security audit items, and configuring monitoring alerts.

## Groups and game sessions

A group is the persistent space friends share. A game session is the round-by-round play inside it, ephemeral except for retained history and results export. Every group member is a full player, with no spectating and no joining a session in progress. See `GAME_DESIGN.md` for rules and timers, and `ARCHITECTURE.md` for technical design.
