"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import { getGetActiveSessionForGroupQueryKey, getGetCurrentRoundLinkOutQueryKey, getGetGuessStateQueryKey, getGetResultsQueryKey, getGetSessionQueryKey } from "@/hooks/generated/game-session/game-session";
import { getGetActiveMembershipQueryKey, getGetGroupQueryKey } from "@/hooks/generated/group-management/group-management";
import type { GameSessionDTO } from "@/hooks/models/gameSessionDTO";
import type { RoundDTO } from "@/hooks/models/roundDTO";
import type { RoundLinkOutDTO } from "@/hooks/models/roundLinkOutDTO";
import type { SessionResultsDTO } from "@/hooks/models/sessionResultsDTO";
import { HISTORY_QUERY_KEY } from "@/hooks/game-history";
import { clearGuestRestoreToken, readGuestRestoreToken } from "@/lib/guest-restore";
import { saveGuestSessionResults } from "@/lib/guest-results";
import type { SongSkipReason } from "@/lib/song-skip";
import type { SessionActionError } from "@/lib/game-actions";
import type { PlacementPreviewMessage, PlacementPreviewPhase } from "@/lib/placement-preview";
import { AWAITING_PLACEMENT_STATUS, isRoundRevealed } from "@/lib/gameplay-round";
import { refetchOnce, writeSnapshot } from "@/lib/query-snapshot";
import { guessResultSchema, parsePayload, sessionActionErrorSchema, sessionEndedEventSchema, sessionRoundEventSchema } from "@/lib/realtime-payloads";
import { createRealtimeTransport, type ConnectionState, type RealtimeTransport } from "@/lib/realtime-transport";
import { watchRoundDeadline } from "@/lib/round-deadline-fallback";
import { recordServerTime } from "@/lib/server-clock";

const SESSION_ROUND_TOPIC = "/topic/sessions";
const SESSION_USER_QUEUE = "/user/queue/sessions";
const ACTION_ERROR_QUEUE_SEGMENT = "/action-error";
const SESSION_APP_DESTINATION = "/app/sessions";
const PREVIEW_ACTION = "preview";
const PLACE_ACTION = "place";
export const PLACEMENT_PREVIEW_EVENT = "PLACEMENT_PREVIEW";
export const GUESS_CORRECT_EVENT = "GUESS_CORRECT";
const GUESS_ACTION = "guess";
const BET_ACTION = "bet";
const SKIP_BETTING_ACTION = "skip-betting";
const SKIP_SONG_ACTION = "skip-song";
export const SONG_SKIPPED_EVENT = "SONG_SKIPPED";
const ROUND_EVENT_PARSE_FAILURE_MESSAGE = "Unable to parse session round event";
const GUESS_RESULT_PARSE_FAILURE_MESSAGE = "Unable to parse guess result";
const SESSION_ENDED_PARSE_FAILURE_MESSAGE = "Unable to parse session ended event";
const ACTION_ERROR_PARSE_FAILURE_MESSAGE = "Unable to parse session action error";
const ACTIVE_SESSION_QUERY_PATTERN = /^\/api\/sessions\/groups\/\d+\/active$/;

export interface SessionRoundEvent {
  type: string;
  sessionId: number;
  session?: GameSessionDTO | null;
  payload?: RoundDTO & { position?: number | null; x?: number; y?: number; phase?: PlacementPreviewPhase; playerId?: number; displayName?: string; artistGuessed?: boolean; titleGuessed?: boolean; roundId?: number; totalArtistsGuessed?: number; totalTitlesGuessed?: number; tokenCount?: number };
}

export interface GuessState {
  roundId?: number;
  artistCount?: number;
  correctArtistCount?: number;
  artistGuessingClosed?: boolean;
  titleGuessed?: boolean;
  titleCorrect?: boolean;
  tokenEarned?: boolean;
}

// Sent only to the player who guessed.
export interface GuessResult {
  roundId?: number;
  artistCorrect?: boolean;
  titleCorrect?: boolean;
  tokenAwarded?: boolean;
  state?: GuessState;
}

// The session's rows are purged the moment it ends, so the ended event is the only place
// a client learns which group's results to show. An abandoned session carries no results.
export interface SessionEnded {
  groupId?: number;
}

export interface SessionEndedEvent {
  payload?: SessionResultsDTO | null;
}

function sessionDestination(sessionId: number, action: string): string {
  return `${SESSION_APP_DESTINATION}/${sessionId}/${action}`;
}

// The link-out answers 409 once the song is revealed, and a link-out cached for the current round stays valid.
function refetchLinkOutForOpenRound(queryClient: QueryClient, sessionId: number) {
  const round = queryClient.getQueryData<GameSessionDTO>(getGetSessionQueryKey(sessionId))?.currentRound;
  if (!round || isRoundRevealed(round.status)) return;
  const linkOutKey = getGetCurrentRoundLinkOutQueryKey(sessionId);
  if (queryClient.getQueryData<RoundLinkOutDTO>(linkOutKey)?.roundId === round.id) return;
  void refetchOnce(queryClient, linkOutKey);
}

// A correct guess changes one player's totals. The event carries them, so no request follows.
function applyGuessTotals(queryClient: QueryClient, sessionId: number, guess: SessionRoundEvent["payload"]) {
  if (guess?.playerId === undefined) return;
  queryClient.setQueryData<GameSessionDTO>(getGetSessionQueryKey(sessionId), (session) => session && {
    ...session,
    players: session.players?.map((player) => (player.id === guess.playerId
      ? {
          ...player,
          totalArtistsGuessed: guess.totalArtistsGuessed ?? player.totalArtistsGuessed,
          totalTitlesGuessed: guess.totalTitlesGuessed ?? player.totalTitlesGuessed,
          tokenCount: guess.tokenCount ?? player.tokenCount,
        }
      : player)),
  });
}

// The event carries the whole session, so the cache needs no request. The guess state is per player
// and the link-out is for the DJ only, so each refetches once when its round or DJ changes.
function applySessionEvent(queryClient: QueryClient, sessionId: number, roundEvent: SessionRoundEvent) {
  const sessionKey = getGetSessionQueryKey(sessionId);
  const snapshot = roundEvent.session;
  if (!snapshot) {
    void queryClient.invalidateQueries({ queryKey: sessionKey });
    return;
  }
  const previousRound = queryClient.getQueryData<GameSessionDTO>(sessionKey)?.currentRound;
  writeSnapshot(queryClient, sessionKey, snapshot);
  const nextRound = snapshot.currentRound;
  if (nextRound?.id !== previousRound?.id) {
    void queryClient.invalidateQueries({ queryKey: getGetGuessStateQueryKey(sessionId) });
  }
  if (nextRound?.id !== previousRound?.id || nextRound?.djPlayerId !== previousRound?.djPlayerId) {
    refetchLinkOutForOpenRound(queryClient, sessionId);
  }
}

export function useGameSessionRealtime(
  sessionId: number,
  onRoundEvent?: (event: SessionRoundEvent) => void,
  onGuessResult?: (result: GuessResult) => void,
  onSessionEnded?: (ended: SessionEnded) => void,
  groupId?: number,
  onActionError?: (error: SessionActionError) => void,
  onResync?: () => void,
) {
  const queryClient = useQueryClient();
  const onRoundEventReference = useRef(onRoundEvent);
  const onGuessResultReference = useRef(onGuessResult);
  const onSessionEndedReference = useRef(onSessionEnded);
  const onActionErrorReference = useRef(onActionError);
  const onResyncReference = useRef(onResync);
  const groupIdReference = useRef(groupId);
  useEffect(() => {
    onRoundEventReference.current = onRoundEvent;
    onGuessResultReference.current = onGuessResult;
    onSessionEndedReference.current = onSessionEnded;
    onActionErrorReference.current = onActionError;
    onResyncReference.current = onResync;
    groupIdReference.current = groupId;
  });
  const transportReference = useRef<RealtimeTransport | null>(null);
  const lastPreviewReference = useRef<{ preview: PlacementPreviewMessage; roundId: number | undefined } | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>("connecting");
  const hasValidSessionId = Number.isInteger(sessionId) && sessionId > 0;

  useEffect(() => {
    if (!hasValidSessionId) {
      return;
    }

    const transport = createRealtimeTransport();
    const sessionKey = getGetSessionQueryKey(sessionId);

    function refetchSessionState() {
      const sessionRefetch = refetchOnce(queryClient, sessionKey);
      void refetchOnce(queryClient, getGetGuessStateQueryKey(sessionId));
      void sessionRefetch.then(() => refetchLinkOutForOpenRound(queryClient, sessionId));
    }

    transport.onStateChange(() => setConnectionState(transport.getConnectionState()));
    transport.onResync(() => {
      onResyncReference.current?.();
      refetchSessionState();
      const cachedSession = queryClient.getQueryData<GameSessionDTO>(sessionKey);
      const effectiveGroupId = groupIdReference.current ?? cachedSession?.groupId;
      if (effectiveGroupId !== undefined && cachedSession?.status === "COMPLETED") {
        void queryClient.invalidateQueries({ queryKey: getGetResultsQueryKey(effectiveGroupId) });
      }
    });
    // A preview sent before the socket opened never reached the spectators, so the last one goes out again.
    transport.onConnect(() => {
      const lastPreview = lastPreviewReference.current;
      const currentRound = queryClient.getQueryData<GameSessionDTO>(sessionKey)?.currentRound;
      if (!lastPreview || lastPreview.roundId !== currentRound?.id || currentRound?.status !== AWAITING_PLACEMENT_STATUS) return;
      transport.publish(sessionDestination(sessionId, PREVIEW_ACTION), JSON.stringify(lastPreview.preview));
    });
    transport.subscribe(`${SESSION_ROUND_TOPIC}/${sessionId}/round`, (message) => {
      let roundEvent: SessionRoundEvent | undefined;
      try {
        roundEvent = parsePayload(message.body, sessionRoundEventSchema);
        recordServerTime(roundEvent.payload?.serverTime);
        onRoundEventReference.current?.(roundEvent);
      } catch (parseError) {
        console.warn(ROUND_EVENT_PARSE_FAILURE_MESSAGE, parseError);
      }
      // A placement preview leaves the session unchanged.
      if (!roundEvent || roundEvent.type === PLACEMENT_PREVIEW_EVENT) return;
      if (roundEvent.type === GUESS_CORRECT_EVENT) applyGuessTotals(queryClient, sessionId, roundEvent.payload);
      else applySessionEvent(queryClient, sessionId, roundEvent);
    });
    transport.subscribe(`${SESSION_USER_QUEUE}/${sessionId}/guess-result`, (message) => {
      try {
        onGuessResultReference.current?.(parsePayload(message.body, guessResultSchema));
      } catch (parseError) {
        console.warn(GUESS_RESULT_PARSE_FAILURE_MESSAGE, parseError);
      }
    });
    transport.subscribe(`${SESSION_USER_QUEUE}/${sessionId}${ACTION_ERROR_QUEUE_SEGMENT}`, (message) => {
      try {
        onActionErrorReference.current?.(parsePayload(message.body, sessionActionErrorSchema));
      } catch (parseError) {
        console.warn(ACTION_ERROR_PARSE_FAILURE_MESSAGE, parseError);
      }
    });
    transport.subscribe(`${SESSION_ROUND_TOPIC}/${sessionId}/ended`, (message) => {
      let endedPayload: SessionResultsDTO | undefined;
      try {
        endedPayload = parsePayload(message.body, sessionEndedEventSchema).payload ?? undefined;
      } catch (parseError) {
        console.warn(SESSION_ENDED_PARSE_FAILURE_MESSAGE, parseError);
      }
      const endedGroupId = endedPayload?.groupId ?? undefined;
      const isGuestSession = readGuestRestoreToken() !== null;
      const hasResultsSnapshot = endedGroupId !== undefined && Array.isArray(endedPayload?.cardCountRanking);
      if (isGuestSession && hasResultsSnapshot && endedPayload) {
        saveGuestSessionResults(sessionId, endedPayload);
        clearGuestRestoreToken();
      }
      if (isGuestSession && hasResultsSnapshot) {
        void queryClient.cancelQueries({ queryKey: sessionKey });
      } else {
        queryClient.removeQueries({ queryKey: sessionKey });
      }
      if (hasResultsSnapshot && endedPayload) {
        queryClient.setQueryData(getGetResultsQueryKey(endedGroupId), endedPayload);
      }
      if (endedGroupId !== undefined) {
        queryClient.removeQueries({ queryKey: getGetActiveSessionForGroupQueryKey(endedGroupId) });
        if (!isGuestSession) {
          if (!hasResultsSnapshot) {
            void queryClient.invalidateQueries({ queryKey: getGetResultsQueryKey(endedGroupId) });
          }
          void queryClient.invalidateQueries({ queryKey: getGetGroupQueryKey(endedGroupId) });
        }
      } else {
        queryClient.removeQueries({ predicate: (query) => ACTIVE_SESSION_QUERY_PATTERN.test(String(query.queryKey.at(0) ?? "")) });
      }
      if (!isGuestSession) {
        void queryClient.invalidateQueries({ queryKey: getGetActiveMembershipQueryKey() });
        void queryClient.invalidateQueries({ queryKey: HISTORY_QUERY_KEY });
      }
      onSessionEndedReference.current?.({ groupId: endedGroupId });
    });

    const stopDeadlineWatch = watchRoundDeadline({ queryClient, sessionKey, refetch: refetchSessionState });
    transportReference.current = transport;
    transport.activate();

    return () => {
      transportReference.current = null;
      stopDeadlineWatch();
      void transport.close();
    };
  }, [hasValidSessionId, queryClient, sessionId]);

  const publish = useCallback((action: string, body?: Record<string, unknown>) => {
    const transport = transportReference.current;
    if (!transport) {
      return false;
    }
    return transport.publish(sessionDestination(sessionId, action), body ? JSON.stringify(body) : undefined);
  }, [sessionId]);

  const previewPlacement = useCallback((preview: PlacementPreviewMessage) => {
    const roundId = queryClient.getQueryData<GameSessionDTO>(getGetSessionQueryKey(sessionId))?.currentRound?.id;
    lastPreviewReference.current = { preview, roundId };
    return publish(PREVIEW_ACTION, { ...preview });
  }, [publish, queryClient, sessionId]);

  const placeCard = useCallback((position: number) => publish(PLACE_ACTION, { position }), [publish]);
  const submitGuess = useCallback((guessedArtist: string, guessedTitle: string) => publish(GUESS_ACTION, { guessedArtist, guessedTitle }), [publish]);
  const placeBet = useCallback((position: number) => publish(BET_ACTION, { position }), [publish]);
  const skipBetting = useCallback(() => publish(SKIP_BETTING_ACTION), [publish]);

  const skipSong = useCallback((reason: SongSkipReason) => publish(SKIP_SONG_ACTION, { reason }), [publish]);

  return {
    connectionState: hasValidSessionId ? connectionState : "disconnected",
    previewPlacement,
    placeCard,
    submitGuess,
    placeBet,
    skipBetting,
    skipSong,
  };
}
