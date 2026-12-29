"use client";

import { use, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { TvGame, type TvPlacementPreview } from "@/components/tv/tv-game";
import type { CorrectGuess } from "@/components/tv/tv-model";
import { TvResults } from "@/components/tv/tv-results";
import { TvStage } from "@/components/tv/tv-stage";
import styles from "@/components/tv/tv.module.css";
import { useGetActiveSessionForGroup, useGetResults, useGetSession } from "@/hooks/generated/game-session/game-session";
import { useGetActiveMembership, useGetGroup } from "@/hooks/generated/group-management/group-management";
import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import {
  GUESS_CORRECT_EVENT,
  PLACEMENT_PREVIEW_EVENT,
  SONG_SKIPPED_EVENT,
  useGameSessionRealtime,
  type SessionEnded,
  type SessionRoundEvent,
} from "@/hooks/use-game-session-realtime";
import { useGroupRealtime } from "@/hooks/use-group-realtime";
import { useGuestSessionRestore } from "@/hooks/use-guest-join";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import type { GameSessionDTO } from "@/hooks/models/gameSessionDTO";
import { useSongSkippedNotice } from "@/hooks/use-song-skipped-notice";
import { isTvUser } from "@/lib/lobby-model";
import { NOT_FOUND_HTTP_STATUS, queryErrorStatus } from "@/lib/query-error";
import { recordServerTime } from "@/lib/server-clock";
import { ResultsConfetti } from "../results/results-confetti";

const GROUP_IN_GAME_STATUS = "LOCKED";
// Long enough to read every place. The lobby screen after it shows the code for the next game.
const RESULTS_VISIBLE_MILLISECONDS = 120_000;
// The lobby locks a moment before the next game answers, so the TV asks again until it does.
const NEXT_GAME_POLL_MILLISECONDS = 3_000;
// No event reports a player who drops or returns, so the TV asks for the session again.
const PRESENCE_POLL_MILLISECONDS = 5_000;
const LEAVING_PATH = "/play";

function recordSessionClockOffset(session: GameSessionDTO): GameSessionDTO {
  recordServerTime(session.currentRound?.serverTime);
  return session;
}

export default function SessionTvPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = use(params);
  return <SessionTvScreen key={sessionId} sessionId={Number(sessionId)} />;
}

// The TV is a display only. It reads the session that every player reads, which leaves out the hidden song.
function SessionTvScreen({ sessionId }: { sessionId: number }) {
  const router = useRouter();
  const guestRestore = useGuestSessionRestore();
  const isAuthReady = !guestRestore.isRestoring;
  const prefersReducedMotion = usePrefersReducedMotion();
  const [preview, setPreview] = useState<TvPlacementPreview | null>(null);
  const [guesses, setGuesses] = useState<CorrectGuess[]>([]);
  const [endedGroupId, setEndedGroupId] = useState<number | null>(null);
  const [isAbandoned, setIsAbandoned] = useState(false);
  const [wasTv, setWasTv] = useState(false);
  const { isNoticeVisible, showNotice } = useSongSkippedNotice();

  const sessionQuery = useGetSession(sessionId, {
    query: {
      enabled: isAuthReady,
      retry: false,
      select: recordSessionClockOffset,
      refetchInterval: (query) => (query.state.status === "error" ? false : PRESENCE_POLL_MILLISECONDS),
    },
  });
  const membershipQuery = useGetActiveMembership({ query: { enabled: isAuthReady, retry: false } });
  const currentUserQuery = useGetCurrentUser({ query: { enabled: isAuthReady } });
  const session = sessionQuery.data;
  const memberGroupId = membershipQuery.data ? membershipQuery.data.id : undefined;
  const groupId = endedGroupId ?? session?.groupId ?? memberGroupId;
  const groupQuery = useGetGroup(groupId ?? 0, { query: { enabled: isAuthReady && groupId !== undefined, retry: false } });
  const group = groupQuery.data;
  const isTv = isTvUser(group, currentUserQuery.data?.id);
  if (isTv && !wasTv) setWasTv(true);

  // A finished session is deleted, so a missing session with a known group means that the game is over.
  const isSessionGone = sessionQuery.isError && queryErrorStatus(sessionQuery.error) === NOT_FOUND_HTTP_STATUS;
  const isGameOver = endedGroupId !== null || (isSessionGone && groupId !== undefined);
  const resultsQuery = useGetResults(groupId ?? 0, { query: { enabled: isGameOver && !isAbandoned && groupId !== undefined, retry: false } });
  const nextSessionQuery = useGetActiveSessionForGroup(groupId ?? 0, {
    query: { enabled: isGameOver && group?.status === GROUP_IN_GAME_STATUS, retry: false, staleTime: 0, refetchInterval: NEXT_GAME_POLL_MILLISECONDS },
  });

  const handleRoundEvent = useCallback((event: SessionRoundEvent) => {
    if (event.type === PLACEMENT_PREVIEW_EVENT) {
      setPreview({ roundId: event.payload?.roundId, position: event.payload?.position ?? null });
    } else if (event.type === GUESS_CORRECT_EVENT && event.payload) {
      const { payload } = event;
      setGuesses((current) => [...current.filter((guess) => guess.roundId === payload.roundId), payload]);
    } else if (event.type === SONG_SKIPPED_EVENT) {
      setGuesses([]);
      setPreview(null);
      showNotice();
    }
  }, [showNotice]);
  const handleSessionEnded = useCallback((ended: SessionEnded) => {
    if (ended.groupId === undefined) setIsAbandoned(true);
    else setEndedGroupId(ended.groupId);
  }, []);
  useGameSessionRealtime(isAuthReady && !isGameOver ? sessionId : 0, handleRoundEvent, undefined, handleSessionEnded, groupId);
  useGroupRealtime(groupId ?? 0, isAuthReady && groupId !== undefined, false);

  const lobbyPath = groupId === undefined ? LEAVING_PATH : `/groups/${groupId}`;
  const isMembershipLost = membershipQuery.isSuccess && !membershipQuery.isFetching && !membershipQuery.data;
  const isTvNoLonger = wasTv && group !== undefined && !isTv;
  const nextSessionId = nextSessionQuery.data ? nextSessionQuery.data.id : undefined;
  const hasNextGame = isGameOver && group?.status === GROUP_IN_GAME_STATUS && nextSessionId !== undefined && nextSessionId !== sessionId;
  const hasNoResults = isGameOver && resultsQuery.isError;
  const areResultsVisible = isGameOver && resultsQuery.data !== undefined;

  let destination: string | null = null;
  if (isMembershipLost) destination = LEAVING_PATH;
  else if (isTvNoLonger || isAbandoned || hasNoResults) destination = lobbyPath;
  else if (hasNextGame) destination = `/sessions/${nextSessionId}/tv`;
  useEffect(() => {
    if (destination !== null) router.replace(destination);
  }, [destination, router]);

  useEffect(() => {
    if (!areResultsVisible) return;
    const returnTimer = window.setTimeout(() => router.replace(lobbyPath), RESULTS_VISIBLE_MILLISECONDS);
    return () => window.clearTimeout(returnTimer);
  }, [areResultsVisible, lobbyPath, router]);

  const leavingGroupId = isTv ? groupId : undefined;
  if (areResultsVisible && resultsQuery.data) {
    return <TvResults groupId={leavingGroupId} results={resultsQuery.data} isAnimated={!prefersReducedMotion} decoration={<ResultsConfetti />} />;
  }
  if (session && !isGameOver) {
    return <TvGame session={session} preview={preview} guesses={guesses} isSkipNoticeVisible={isNoticeVisible} groupId={leavingGroupId} />;
  }
  const hasFailed = sessionQuery.isError && !isSessionGone;
  return (
    <TvStage groupId={leavingGroupId} sceneKey="message">
      <div className={styles.message}>
        {hasFailed ? (
          <>
            <p role="alert">Couldn&apos;t load this game.</p>
            <button type="button" onClick={() => void sessionQuery.refetch()} className={styles.button}>Try again</button>
          </>
        ) : <p role="status">Loading game...</p>}
      </div>
    </TvStage>
  );
}
