"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Client } from "@stomp/stompjs";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import { getGetActiveSessionForGroupQueryKey, getGetCurrentRoundLinkOutQueryKey, getGetGuessStateQueryKey, getGetResultsQueryKey, getGetSessionQueryKey } from "@/hooks/generated/game-session/game-session";
import { getGetActiveMembershipQueryKey, getGetGroupQueryKey } from "@/hooks/generated/group-management/group-management";
import type { GameSessionDTO } from "@/hooks/models/gameSessionDTO";
import type { RoundDTO } from "@/hooks/models/roundDTO";
import { HISTORY_QUERY_KEY } from "@/hooks/game-history";
import type { PlacementPreviewMessage, PlacementPreviewPhase } from "@/lib/placement-preview";
import { refetchOnce, writeSnapshot } from "@/lib/query-snapshot";
import { recordServerTime } from "@/lib/server-clock";

const WEBSOCKET_PATH = "/ws";
const SESSION_ROUND_TOPIC = "/topic/sessions";
const SESSION_USER_QUEUE = "/user/queue/sessions";
const SESSION_APP_DESTINATION = "/app/sessions";
const RECONNECT_DELAY_MILLISECONDS = 3_000;
const PREVIEW_ACTION = "preview";
const PLACE_ACTION = "place";
export const PLACEMENT_PREVIEW_EVENT = "PLACEMENT_PREVIEW";
export const GUESS_CORRECT_EVENT = "GUESS_CORRECT";
const REVEALED_STATUS = "REVEALED";
const SCORED_STATUS = "SCORED";
const GUESS_ACTION = "guess";
const BET_ACTION = "bet";
const SKIP_BETTING_ACTION = "skip-betting";
const ROUND_EVENT_PARSE_FAILURE_MESSAGE = "Unable to parse session round event";
const GUESS_RESULT_PARSE_FAILURE_MESSAGE = "Unable to parse guess result";
const SESSION_ENDED_PARSE_FAILURE_MESSAGE = "Unable to parse session ended event";
const ACTIVE_SESSION_QUERY_PATTERN = /^\/api\/sessions\/groups\/\d+\/active$/;

type ConnectionState = "connecting" | "connected" | "disconnected" | "error";

export interface SessionRoundEvent {
  type: string;
  sessionId: number;
  session?: GameSessionDTO | null;
  payload?: RoundDTO & { position?: number | null; x?: number; y?: number; phase?: PlacementPreviewPhase; playerId?: number; displayName?: string; artistGuessed?: boolean; titleGuessed?: boolean; roundId?: number };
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

interface SessionEndedEvent {
  payload?: { groupId?: number } | null;
}

function websocketUrl(): string {
  const apiUrl = new URL(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080");
  apiUrl.protocol = apiUrl.protocol === "https:" ? "wss:" : "ws:";
  apiUrl.pathname = WEBSOCKET_PATH;
  apiUrl.search = "";
  return apiUrl.toString();
}

function sessionDestination(sessionId: number, action: string): string {
  return `${SESSION_APP_DESTINATION}/${sessionId}/${action}`;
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
  const isLinkOutOpen = nextRound?.status !== REVEALED_STATUS && nextRound?.status !== SCORED_STATUS;
  if (isLinkOutOpen && (nextRound?.id !== previousRound?.id || nextRound?.djPlayerId !== previousRound?.djPlayerId)) {
    void queryClient.invalidateQueries({ queryKey: getGetCurrentRoundLinkOutQueryKey(sessionId) });
  }
}

export function useGameSessionRealtime(
  sessionId: number,
  onRoundEvent?: (event: SessionRoundEvent) => void,
  onGuessResult?: (result: GuessResult) => void,
  onSessionEnded?: (ended: SessionEnded) => void,
  groupId?: number,
) {
  const queryClient = useQueryClient();
  const onRoundEventReference = useRef(onRoundEvent);
  const onGuessResultReference = useRef(onGuessResult);
  const onSessionEndedReference = useRef(onSessionEnded);
  const groupIdReference = useRef(groupId);
  useEffect(() => {
    onRoundEventReference.current = onRoundEvent;
    onGuessResultReference.current = onGuessResult;
    onSessionEndedReference.current = onSessionEnded;
    groupIdReference.current = groupId;
  });
  const clientReference = useRef<Client | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>("connecting");
  const hasValidSessionId = Number.isInteger(sessionId) && sessionId > 0;

  useEffect(() => {
    if (!hasValidSessionId) {
      return;
    }

    const client = new Client({
      brokerURL: websocketUrl(),
      reconnectDelay: RECONNECT_DELAY_MILLISECONDS,
      onConnect: () => {
        setConnectionState("connected");
        refetchOnce(queryClient, getGetSessionQueryKey(sessionId));
        refetchOnce(queryClient, getGetGuessStateQueryKey(sessionId));
        refetchOnce(queryClient, getGetCurrentRoundLinkOutQueryKey(sessionId));
        const cachedSession = queryClient.getQueryData<GameSessionDTO>(getGetSessionQueryKey(sessionId));
        const effectiveGroupId = groupIdReference.current ?? cachedSession?.groupId;
        if (effectiveGroupId !== undefined && cachedSession?.status === "COMPLETED") {
          void queryClient.invalidateQueries({ queryKey: getGetResultsQueryKey(effectiveGroupId) });
        }
        client.subscribe(`${SESSION_ROUND_TOPIC}/${sessionId}/round`, (message) => {
          let roundEvent: SessionRoundEvent | undefined;
          try {
            roundEvent = JSON.parse(message.body) as SessionRoundEvent;
            recordServerTime(roundEvent.payload?.serverTime);
            onRoundEventReference.current?.(roundEvent);
          } catch (parseError) {
            console.warn(ROUND_EVENT_PARSE_FAILURE_MESSAGE, parseError);
          }
          // A placement preview and a correct guess leave the session unchanged.
          if (roundEvent && roundEvent.type !== PLACEMENT_PREVIEW_EVENT && roundEvent.type !== GUESS_CORRECT_EVENT) {
            applySessionEvent(queryClient, sessionId, roundEvent);
          }
        });
        client.subscribe(`${SESSION_USER_QUEUE}/${sessionId}/guess-result`, (message) => {
          try {
            onGuessResultReference.current?.(JSON.parse(message.body) as GuessResult);
          } catch (parseError) {
            console.warn(GUESS_RESULT_PARSE_FAILURE_MESSAGE, parseError);
          }
        });
        client.subscribe(`${SESSION_ROUND_TOPIC}/${sessionId}/ended`, (message) => {
          let endedGroupId: number | undefined;
          try {
            endedGroupId = (JSON.parse(message.body) as SessionEndedEvent).payload?.groupId ?? undefined;
          } catch (parseError) {
            console.warn(SESSION_ENDED_PARSE_FAILURE_MESSAGE, parseError);
          }
          queryClient.removeQueries({ queryKey: getGetSessionQueryKey(sessionId) });
          if (endedGroupId !== undefined) {
            queryClient.removeQueries({ queryKey: getGetActiveSessionForGroupQueryKey(endedGroupId) });
            void queryClient.invalidateQueries({ queryKey: getGetResultsQueryKey(endedGroupId) });
            void queryClient.invalidateQueries({ queryKey: getGetGroupQueryKey(endedGroupId) });
          } else {
            queryClient.removeQueries({ predicate: (query) => ACTIVE_SESSION_QUERY_PATTERN.test(String(query.queryKey.at(0) ?? "")) });
          }
          void queryClient.invalidateQueries({ queryKey: getGetActiveMembershipQueryKey() });
          void queryClient.invalidateQueries({ queryKey: HISTORY_QUERY_KEY });
          onSessionEndedReference.current?.({ groupId: endedGroupId });
        });
      },
      onWebSocketClose: () => setConnectionState("disconnected"),
      onWebSocketError: () => setConnectionState("error"),
      onStompError: () => setConnectionState("error"),
    });

    clientReference.current = client;
    client.activate();

    return () => {
      clientReference.current = null;
      void client.deactivate();
    };
  }, [hasValidSessionId, queryClient, sessionId]);

  const publish = useCallback((action: string, body?: Record<string, unknown>) => {
    const client = clientReference.current;
    if (!client?.connected) {
      return false;
    }
    client.publish({
      destination: sessionDestination(sessionId, action),
      body: body ? JSON.stringify(body) : undefined,
    });
    return true;
  }, [sessionId]);

  return {
    connectionState: hasValidSessionId ? connectionState : "disconnected",
    previewPlacement: (preview: PlacementPreviewMessage) => publish(PREVIEW_ACTION, { ...preview }),
    placeCard: (position: number) => publish(PLACE_ACTION, { position }),
    submitGuess: (guessedArtist: string, guessedTitle: string) => publish(GUESS_ACTION, { guessedArtist, guessedTitle }),
    placeBet: (position: number) => publish(BET_ACTION, { position }),
    skipBetting: () => publish(SKIP_BETTING_ACTION),
  };
}
