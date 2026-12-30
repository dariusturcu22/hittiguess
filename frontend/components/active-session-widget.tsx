"use client";

import { PictureWithFallback } from "@/components/user-avatar";
import Link from "next/link";
import { ArrowRight, Clock3, Coins, Radio } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";

import { useGetActiveMembership } from "@/hooks/generated/group-management/group-management";
import { useGetActiveSessionForGroup, useGetSession, useReportAudioStatus } from "@/hooks/generated/game-session/game-session";
import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import { useGameSessionRealtime } from "@/hooks/use-game-session-realtime";
import { useTurnSound } from "@/hooks/use-turn-sound";
import { NOT_SHARED_STATUS, OK_STATUS, reportSessionAudioStatusOnUnload } from "@/lib/audio-check";
import { formatClock } from "@/lib/format-clock";
import { AWAITING_PLACEMENT_STATUS, BETTING_STATUS, COUNTDOWN_STATUS, phaseDeadline, REVEALED_STATUS, SCORED_STATUS, secondsUntil } from "@/lib/gameplay-round";
import { pluralize } from "@/lib/pluralize";
import { getSongCaptureId, getSongCaptureStream, subscribeSongCapture } from "@/lib/song-capture";
import type { RoundDTO } from "@/hooks/models/roundDTO";
import type { GameSessionDTO } from "@/hooks/models/gameSessionDTO";
import { GameSessionDTOStatus } from "@/hooks/models/gameSessionDTOStatus";
import { recordServerTime, useServerNow } from "@/lib/server-clock";
import { useIsMobile } from "@/hooks/use-mobile";

const LOCKED_GROUP_STATUS = "LOCKED";
const CLOCK_INTERVAL_MILLISECONDS = 1_000;

function recordSessionClockOffset(session: GameSessionDTO): GameSessionDTO {
  recordServerTime(session.currentRound?.serverTime);
  return session;
}

function phaseDescription(round: RoundDTO | undefined, playerName: string, isOwnTurn: boolean): string {
  if (isOwnTurn) return "Place your card";
  switch (round?.status) {
    case AWAITING_PLACEMENT_STATUS: return `${playerName} is placing a card`;
    case COUNTDOWN_STATUS: return `${playerName} locked their placement`;
    case BETTING_STATUS: return "Betting is open";
    case REVEALED_STATUS:
    case SCORED_STATUS: return "The song is revealed";
    default: return "A round is in progress";
  }
}

export function ActiveSessionWidget() {
  const pathname = usePathname();
  const isMobile = useIsMobile();
  const membershipQuery = useGetActiveMembership({ query: { retry: false } });
  const currentUserQuery = useGetCurrentUser();
  const groupId = membershipQuery.data?.id ?? 0;
  const isGroupInGame = membershipQuery.data?.status === LOCKED_GROUP_STATUS;
  const sessionQuery = useGetActiveSessionForGroup(groupId, { query: { enabled: isGroupInGame, retry: false, staleTime: 0 } });
  // A phone that missed the end of the game still has that game in its cache.
  const sessionId = isGroupInGame ? sessionQuery.data?.id : undefined;
  const sessionDetailsQuery = useGetSession(sessionId ?? 0, { query: { enabled: sessionId !== undefined, retry: false, select: recordSessionClockOffset } });
  const currentRound = sessionDetailsQuery.data?.currentRound;
  const players = sessionDetailsQuery.data?.players;
  const activePlayer = players?.find((player) => player.id === currentRound?.activePlayerId);
  const ownPlayer = players?.find((player) => player.userId === currentUserQuery.data?.id);
  const isAway = sessionId !== undefined && !pathname.startsWith(`/sessions/${sessionId}`);
  useGameSessionRealtime(isAway ? sessionId ?? 0 : 0);
  const now = useServerNow(isAway ? CLOCK_INTERVAL_MILLISECONDS : 0);
  const isOwnTurn = ownPlayer?.id !== undefined && ownPlayer.id === currentRound?.activePlayerId && currentRound?.status === AWAITING_PLACEMENT_STATUS;
  const turnKey = sessionId !== undefined && currentRound?.id !== undefined ? `${sessionId}:${currentRound.id}` : undefined;
  const notifiedTurnsReference = useRef(new Set<string>());
  const playTurnSound = useTurnSound();
  const deadline = phaseDeadline(currentRound);
  const captureStream = useSyncExternalStore(subscribeSongCapture, getSongCaptureStream, () => null);
  const captureId = useSyncExternalStore(subscribeSongCapture, getSongCaptureId, () => null);
  const heldCaptureReference = useRef<{ hasHeld: boolean; captureId: string | null }>({ hasHeld: false, captureId: null });
  const { mutate: reportAudioStatus } = useReportAudioStatus();
  const sessionStatus = sessionDetailsQuery.data?.status;
  const isRequiredSharer = ownPlayer?.id !== undefined && (sessionDetailsQuery.data?.audioRequiredPlayerIds ?? []).includes(ownPlayer.id);
  const hasEnded = sessionStatus === GameSessionDTOStatus.COMPLETED || sessionStatus === GameSessionDTOStatus.ABANDONED;

  useEffect(() => {
    if (captureStream !== null) {
      heldCaptureReference.current = { hasHeld: true, captureId };
      return;
    }
    if (!heldCaptureReference.current.hasHeld) return;
    if (isAway && sessionId !== undefined && sessionDetailsQuery.data === undefined) return;
    const lostCaptureId = heldCaptureReference.current.captureId;
    heldCaptureReference.current = { hasHeld: false, captureId: null };
    if (!isAway || !sessionId || hasEnded || !isRequiredSharer || ownPlayer?.audioStatus !== OK_STATUS) return;
    reportAudioStatus({
      sessionId,
      data: lostCaptureId ? { status: NOT_SHARED_STATUS, captureId: lostCaptureId } : { status: NOT_SHARED_STATUS },
    });
  }, [captureId, captureStream, hasEnded, isAway, isRequiredSharer, ownPlayer?.audioStatus, reportAudioStatus, sessionDetailsQuery.data, sessionId]);

  useEffect(() => {
    if (!sessionId || hasEnded || !isRequiredSharer || ownPlayer?.audioStatus !== OK_STATUS || captureStream === null) return;
    function handlePageHide() {
      if (!sessionId) return;
      reportSessionAudioStatusOnUnload(sessionId, NOT_SHARED_STATUS, captureId);
    }
    window.addEventListener("pagehide", handlePageHide);
    return () => window.removeEventListener("pagehide", handlePageHide);
  }, [captureId, captureStream, hasEnded, isRequiredSharer, ownPlayer?.audioStatus, sessionId]);

  useEffect(() => {
    if (!isAway || !isOwnTurn || !turnKey || notifiedTurnsReference.current.has(turnKey)) return;
    notifiedTurnsReference.current.add(turnKey);
    playTurnSound();
  }, [isAway, isOwnTurn, playTurnSound, turnKey]);

  if (!isAway || !sessionId || hasEnded) return null;
  const sessionPath = `/sessions/${sessionId}`;
  if (isMobile) {
    return <>
      {isOwnTurn ? <div role="status" aria-live="polite"><Link href={sessionPath} aria-label="Your turn. Return to game" className="fixed left-1/2 top-5 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full border-[3px] border-border bg-primary px-5 py-2.5 font-display text-xs text-primary-foreground shadow-[4px_4px_0_var(--shadow-color)]">Your turn! <span className="text-[10px]">Return to game</span><ArrowRight className="size-4" /></Link></div> : null}
      <Link href={sessionPath} aria-label="Return to game in progress" className="fixed inset-x-0 bottom-[calc(var(--app-bottom-bar-height)+env(safe-area-inset-bottom))] z-40 flex items-center gap-3 border-t-2 border-primary bg-card px-4 py-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary font-display text-sm text-primary-foreground"><PictureWithFallback pictureUrls={[ownPlayer?.avatarUrl]} fallback={ownPlayer?.displayName?.trim().charAt(0).toUpperCase() ?? "?"} /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12px] font-bold text-card-foreground">{isOwnTurn ? "Your turn" : "Game in progress"}</span>
          <span className="block truncate text-[11px] text-muted-foreground">{phaseDescription(currentRound, activePlayer?.displayName ?? "A player", isOwnTurn)} · {pluralize(ownPlayer?.tokenCount ?? 0, "token")}{deadline ? ` · ${formatClock(secondsUntil(deadline, now))}` : ""}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 py-2 font-display text-[11px] text-primary-foreground">Return</span>
      </Link>
    </>;
  }
  return <>
    {isOwnTurn ? <div role="status" aria-live="polite"><Link href={sessionPath} aria-label="Your turn. Return to game" className="fixed left-1/2 top-5 z-50 flex -translate-x-1/2 items-center gap-4 rounded-full border-[3px] border-border bg-primary px-6 py-3 font-display text-primary-foreground shadow-[4px_4px_0_var(--shadow-color)]">Your turn! <span className="text-xs">Return to game</span><ArrowRight className="size-4" /></Link></div> : null}
    <Link href={sessionPath} aria-label="Return to game in progress" className="fixed bottom-4 right-4 z-40 w-[min(310px,calc(100vw-2rem))] rounded-[16px] border-[3px] border-border bg-card p-5 shadow-[6px_6px_0_rgba(0,0,0,0.3)] transition-transform hover:-translate-y-1 sm:bottom-10 sm:right-10">
      <span className="flex items-center gap-2"><Radio className="size-3 text-green" /><span className="font-bold text-[13px] text-card-foreground">Game in progress</span></span>
      <span className="mt-3 block text-[13px] text-muted-foreground">{phaseDescription(currentRound, activePlayer?.displayName ?? "A player", isOwnTurn)}</span>
      <span className="mt-2 flex items-center gap-2 text-[13px] font-display text-blue"><Clock3 className="size-[18px]" />Round {currentRound?.roundNumber ?? ""}</span>
      <span className="mt-2 flex items-center gap-2 text-xs text-card-foreground"><Coins className="size-4 text-warning-ink" />Your tokens: {ownPlayer?.tokenCount ?? 0}</span>
      {deadline ? <span className="mt-2 block text-xs tabular-nums text-muted-foreground">Time left {formatClock(secondsUntil(deadline, now))}</span> : null}
      <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 font-display text-xs text-primary-foreground">Return to game <ArrowRight className="size-4" /></span>
    </Link>
  </>;
}
