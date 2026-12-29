"use client";

import { use, type CSSProperties } from "react";

import { useGetSession } from "@/hooks/generated/game-session/game-session";
import { SONG_SKIPPED_EVENT, useGameSessionRealtime, type SessionRoundEvent } from "@/hooks/use-game-session-realtime";
import { useSongSkippedNotice } from "@/hooks/use-song-skipped-notice";
import { SongSkippedNotice } from "@/components/gameplay/skip-song";
import { SONG_SKIPPED_NOTICE_TEXT } from "@/lib/song-skip";
import { buildSessionBoardModel } from "@/lib/session-board-model";
import { isRoundRevealed, secondsUntil } from "@/lib/gameplay-round";
import { formatClock } from "@/lib/format-clock";
import { useServerNow } from "@/lib/server-clock";
import { SongCard } from "@/components/gameplay/song-card";
import { HIDDEN_CARD_SIZE_VARIABLE, MysteryCard, PlayerAvatar } from "@/components/gameplay/game-pieces";

const FIXED_DJ_MODE = "FIXED";
const AWAITING_PLACEMENT_STATUS = "AWAITING_PLACEMENT";
const BETTING_STATUS = "BETTING";
const COUNTDOWN_STATUS = "COUNTDOWN";
const CLOCK_TICK_MILLISECONDS = 1_000;
// Follows the screen, so a long timeline leaves room for the player row below it.
const TV_TIMELINE_CARD_SIZE = "min(160px, 8.5vw, 15vh)";
const TV_HIDDEN_CARD_SIZE = "112px";

// The TV is a display only. It never shows the hidden song of the current turn, no
// controls, no guess fields, and no link-out. It reads the same session state the
// players read and renders the board for the room to watch.
export default function SessionTvPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId: sessionIdParam } = use(params);
  const sessionId = Number(sessionIdParam);
  const sessionQuery = useGetSession(sessionId, { query: { retry: false } });
  const session = sessionQuery.data;
  const groupId = session?.groupId;
  const { isNoticeVisible, showNotice } = useSongSkippedNotice();
  const handleRoundEvent = (event: SessionRoundEvent) => {
    if (event.type === SONG_SKIPPED_EVENT) showNotice();
  };
  useGameSessionRealtime(sessionId, handleRoundEvent, () => {}, () => {}, groupId, () => {}, () => {});

  const board = buildSessionBoardModel({ session });
  const { currentRound, roundStatus, players, activePlayer, djPlayer, roundNumber } = board;
  const isTimed = roundStatus === AWAITING_PLACEMENT_STATUS || roundStatus === BETTING_STATUS || roundStatus === COUNTDOWN_STATUS;
  const now = useServerNow(isTimed ? CLOCK_TICK_MILLISECONDS : 0, false);
  const isRevealed = isRoundRevealed(roundStatus);

  const colorIndexOf = (playerId?: number) => Math.max(0, players.findIndex((candidate) => candidate.id === playerId));

  const competitors = players.filter((player) => session?.djMode !== FIXED_DJ_MODE || player.id !== djPlayer?.id);

  const deadline = roundStatus === BETTING_STATUS ? currentRound?.bettingWindowEndsAt : currentRound?.placementEndsAt;
  const secondsLeft = deadline ? secondsUntil(deadline, now) : undefined;
  const timelineCards = [...(activePlayer?.timeline ?? [])].sort((first, second) => (first.position ?? 0) - (second.position ?? 0));

  let turnTitle = "Get ready";
  if (roundStatus === BETTING_STATUS) turnTitle = "Betting";
  else if (activePlayer?.displayName) turnTitle = `${activePlayer.displayName}'s turn`;

  const outcomeText = currentRound?.placementCorrect ? "Correct" : "Wrong";
  const phaseAnnouncement = isRevealed ? `Round ${roundNumber}. ${outcomeText}` : `Round ${roundNumber}. ${turnTitle}`;

  if (!session) return <main className="flex h-full min-h-0 flex-col items-center justify-center gap-4 overflow-hidden p-10 text-center">
    {sessionQuery.isError ? <>
      <p role="alert" className="text-sm text-muted-foreground">Couldn&apos;t load this game.</p>
      <button type="button" onClick={() => void sessionQuery.refetch()} className="rounded-full bg-primary px-5 py-2.5 font-display text-xs text-primary-foreground">Try again</button>
    </> : <p role="status" className="text-sm text-muted-foreground">Loading game...</p>}
  </main>;

  return <main className="relative flex h-full min-h-0 flex-col overflow-hidden p-10">
    <header className="flex items-center justify-between gap-4">
      <h1 className="font-display text-[32px] text-foreground [text-shadow:3px_3px_0_var(--text-shadow-on-page)]">{`Round ${roundNumber}`}</h1>
      <div className="inline-flex items-center gap-3 rounded-full border-2 border-peach bg-card px-6 py-2.5 font-display text-[20px] text-primary">
        <span>{turnTitle}</span>
        {secondsLeft !== undefined ? <b className="font-sans tabular-nums text-foreground">{formatClock(secondsLeft)}</b> : null}
      </div>
      {djPlayer?.displayName ? <div className="inline-flex items-center gap-2.5 rounded-full border-2 border-border bg-card px-5 py-2.5 font-display text-[15px] text-card-foreground">
        <span className="text-muted-foreground">DJ</span>
        <PlayerAvatar name={djPlayer.displayName} avatarUrl={djPlayer.avatarUrl} colorIndex={colorIndexOf(djPlayer.id)} className="size-7 text-xs" />
        <span>{djPlayer.displayName}</span>
      </div> : <span className="w-24" />}
    </header>
    <span role="status" aria-live="polite" className="sr-only">{isNoticeVisible ? SONG_SKIPPED_NOTICE_TEXT : phaseAnnouncement}</span>
    <SongSkippedNotice isVisible={isNoticeVisible} className="top-28" />

    <section className="flex min-h-0 flex-1 flex-col items-center justify-center gap-8 overflow-y-auto" aria-label="Table">
      {!isRevealed && currentRound ? <div style={{ [HIDDEN_CARD_SIZE_VARIABLE]: TV_HIDDEN_CARD_SIZE } as CSSProperties}>
        <MysteryCard size="hidden" />
      </div> : null}
      {isRevealed ? <div className="inline-flex items-center gap-3 rounded-full border-2 border-border bg-card px-6 py-3 font-display text-[18px] text-card-foreground">
        {outcomeText}
      </div> : null}
      {timelineCards.length > 0 ? <div className="flex flex-wrap items-center justify-center gap-5" style={{ ["--card-size" as string]: TV_TIMELINE_CARD_SIZE }}>
        {timelineCards.map((card) => (
          <SongCard key={card.songId ?? card.position} artist={card.artist} title={card.title} year={card.releaseYear} color={card.color} />
        ))}
      </div> : <p className="text-lg text-muted-foreground">The timeline appears when the round starts.</p>}
    </section>

    <footer className="flex flex-wrap items-center gap-3" aria-label="Players">
      {competitors.map((player) => (
        <PlayerAvatar key={player.id} name={player.displayName} avatarUrl={player.avatarUrl} colorIndex={colorIndexOf(player.id)} className="size-11 text-sm" />
      ))}
    </footer>
  </main>;
}
