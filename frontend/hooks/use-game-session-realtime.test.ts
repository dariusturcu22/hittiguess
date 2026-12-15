import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";

import { useGameSessionRealtime } from "./use-game-session-realtime";

let roundMessageHandler: ((message: { body: string }) => void) | undefined;
let endedMessageHandler: ((message: { body: string }) => void) | undefined;

vi.mock("@/hooks/generated/game-session/game-session", () => ({
  getGetSessionQueryKey: (sessionId: number) => ["session", sessionId],
  getGetCurrentRoundLinkOutQueryKey: (sessionId: number) => ["round-link-out", sessionId],
  getGetGuessStateQueryKey: (sessionId: number) => ["guess-state", sessionId],
  getGetActiveSessionForGroupQueryKey: (groupId: number) => [`/api/sessions/groups/${groupId}/active`],
  getGetResultsQueryKey: (groupId: number) => [`/api/sessions/groups/${groupId}/results`],
}));

vi.mock("@/hooks/generated/group-management/group-management", () => ({
  getGetActiveMembershipQueryKey: () => ["active-membership"],
  getGetGroupQueryKey: (groupId: number) => ["group", groupId],
}));

vi.mock("@stomp/stompjs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@stomp/stompjs")>()),
  Client: class {
    constructor(private readonly options: { onConnect: () => void }) {}
    activate() { this.options.onConnect(); }
    deactivate() { return Promise.resolve(); }
    subscribe(destination: string, callback: (message: { body: string }) => void) {
      if (destination.endsWith("/round")) {
        roundMessageHandler = callback;
      }
      if (destination.endsWith("/ended")) {
        endedMessageHandler = callback;
      }
    }
    get connected() { return true; }
    publish() {}
  },
}));

afterEach(() => {
  roundMessageHandler = undefined;
  endedMessageHandler = undefined;
  vi.restoreAllMocks();
});

const ROUND_ID = 7;
const DJ_PLAYER_ID = 2;
const NEW_DJ_PLAYER_ID = 3;

function snapshotOf(roundId: number, status: string, djPlayerId = DJ_PLAYER_ID) {
  return { id: 1, groupId: 4, status: "IN_PROGRESS", players: [], currentRound: { id: roundId, status, djPlayerId } };
}

function wrapperFor(queryClient: QueryClient) {
  return function QueryWrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children);
  };
}

function wrapper({ children }: { children: ReactNode }) {
  return createElement(QueryClientProvider, { client: new QueryClient() }, children);
}

describe("useGameSessionRealtime", () => {
  it("refetches session, guess state, and round link-out on connect", () => {
    const queryClient = new QueryClient();
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");

    renderHook(() => useGameSessionRealtime(1), {
      wrapper: ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: queryClient }, children),
    });

    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["session", 1] }, { cancelRefetch: false });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["guess-state", 1] }, { cancelRefetch: false });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["round-link-out", 1] }, { cancelRefetch: false });
  });

  it("refetches results on connect when the game is completed", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["session", 1], { id: 1, groupId: 4, status: "COMPLETED" });
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");

    renderHook(() => useGameSessionRealtime(1, undefined, undefined, undefined, 4), {
      wrapper: ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: queryClient }, children),
    });

    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["/api/sessions/groups/4/results"] });
  });

  it("uses the latest event callback without replacing the subscription", () => {
    const initialCallback = vi.fn();
    const latestCallback = vi.fn();
    const queryClient = new QueryClient();
    const view = renderHook(({ callback }) => useGameSessionRealtime(1, callback), {
      wrapper: ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: queryClient }, children),
      initialProps: { callback: initialCallback },
    });
    const subscribedHandler = roundMessageHandler;
    view.rerender({ callback: latestCallback });
    expect(roundMessageHandler).toBe(subscribedHandler);
    roundMessageHandler?.({ body: JSON.stringify({ type: "ROUND_STARTED", sessionId: 1 }) });
    expect(initialCallback).not.toHaveBeenCalled();
    expect(latestCallback).toHaveBeenCalledOnce();
  });

  it("forwards a guess-locked event immediately", () => {
    const onRoundEvent = vi.fn();
    renderHook(() => useGameSessionRealtime(1, onRoundEvent), { wrapper });

    roundMessageHandler?.({ body: JSON.stringify({ type: "GUESS_LOCKED", sessionId: 1, payload: { activePlayerId: 4 } }) });

    expect(onRoundEvent).toHaveBeenCalledWith({ type: "GUESS_LOCKED", sessionId: 1, payload: { activePlayerId: 4 } });
  });

  it("forwards a placement preview without refetching the session", () => {
    const onRoundEvent = vi.fn();
    const queryClient = new QueryClient();
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    renderHook(() => useGameSessionRealtime(1, onRoundEvent), {
      wrapper: ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: queryClient }, children),
    });

    invalidateQueries.mockClear();
    roundMessageHandler?.({ body: JSON.stringify({ type: "PLACEMENT_PREVIEW", sessionId: 1, payload: { roundId: 3, activePlayerId: 4, position: 2 } }) });

    expect(onRoundEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "PLACEMENT_PREVIEW" }));
    expect(invalidateQueries).not.toHaveBeenCalled();
  });

  it("writes the session snapshot of a round event into the cache without refetching it", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["session", 1], snapshotOf(ROUND_ID, "AWAITING_PLACEMENT"));
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    renderHook(() => useGameSessionRealtime(1), { wrapper: wrapperFor(queryClient) });
    invalidateQueries.mockClear();
    const betting = snapshotOf(ROUND_ID, "BETTING");

    roundMessageHandler?.({ body: JSON.stringify({ type: "BETTING_OPENED", sessionId: 1, payload: betting.currentRound, session: betting }) });

    expect(queryClient.getQueryData(["session", 1])).toEqual(betting);
    expect(invalidateQueries).not.toHaveBeenCalledWith({ queryKey: ["session", 1] });
    expect(invalidateQueries).not.toHaveBeenCalledWith({ queryKey: ["guess-state", 1] });
    expect(invalidateQueries).not.toHaveBeenCalledWith({ queryKey: ["round-link-out", 1] });
  });

  it("refetches the guess state and the link-out once when a new round starts", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["session", 1], snapshotOf(ROUND_ID, "SCORED"));
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    renderHook(() => useGameSessionRealtime(1), { wrapper: wrapperFor(queryClient) });
    invalidateQueries.mockClear();
    const nextRound = snapshotOf(ROUND_ID + 1, "AWAITING_PLACEMENT");
    const nextRoundEvent = { type: "ROUND_STARTED", sessionId: 1, payload: nextRound.currentRound, session: nextRound };

    roundMessageHandler?.({ body: JSON.stringify(nextRoundEvent) });
    roundMessageHandler?.({ body: JSON.stringify({ ...nextRoundEvent, type: "NEXT_ROUND" }) });

    expect(invalidateQueries.mock.calls.filter(([filters]) => filters?.queryKey?.[0] === "guess-state")).toHaveLength(1);
    expect(invalidateQueries.mock.calls.filter(([filters]) => filters?.queryKey?.[0] === "round-link-out")).toHaveLength(1);
  });

  it("refetches the link-out when the DJ changes in the same round", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["session", 1], snapshotOf(ROUND_ID, "AWAITING_PLACEMENT"));
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    renderHook(() => useGameSessionRealtime(1), { wrapper: wrapperFor(queryClient) });
    invalidateQueries.mockClear();
    const newDj = snapshotOf(ROUND_ID, "AWAITING_PLACEMENT", NEW_DJ_PLAYER_ID);

    roundMessageHandler?.({ body: JSON.stringify({ type: "PLAYER_LEFT", sessionId: 1, payload: newDj.currentRound, session: newDj }) });

    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["round-link-out", 1] });
    expect(invalidateQueries).not.toHaveBeenCalledWith({ queryKey: ["guess-state", 1] });
  });

  it("does not refresh the DJ link-out once the song is revealed", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["session", 1], snapshotOf(ROUND_ID, "COUNTDOWN"));
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    renderHook(() => useGameSessionRealtime(1), { wrapper: wrapperFor(queryClient) });
    invalidateQueries.mockClear();
    const revealed = snapshotOf(ROUND_ID + 1, "REVEALED");

    roundMessageHandler?.({ body: JSON.stringify({ type: "REVEAL_TRIGGERED", sessionId: 1, payload: revealed.currentRound, session: revealed }) });

    expect(invalidateQueries).not.toHaveBeenCalledWith({ queryKey: ["round-link-out", 1] });
  });

  it("refetches the session when an event arrives without a snapshot", () => {
    const queryClient = new QueryClient();
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    renderHook(() => useGameSessionRealtime(1), { wrapper: wrapperFor(queryClient) });
    invalidateQueries.mockClear();

    roundMessageHandler?.({ body: JSON.stringify({ type: "BETTING_OPENED", sessionId: 1 }) });

    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["session", 1] });
  });

  it("does not refetch anything for a correct guess", () => {
    const queryClient = new QueryClient();
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    renderHook(() => useGameSessionRealtime(1), { wrapper: wrapperFor(queryClient) });
    invalidateQueries.mockClear();

    roundMessageHandler?.({ body: JSON.stringify({ type: "GUESS_CORRECT", sessionId: 1, payload: { roundId: ROUND_ID, playerId: 4 } }) });

    expect(invalidateQueries).not.toHaveBeenCalled();
  });

  it("hands the ended event's group to the page and clears the dead session's cached lookups", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["/api/sessions/groups/4/active"], { id: 1 });
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    const onSessionEnded = vi.fn();
    renderHook(() => useGameSessionRealtime(1, undefined, undefined, onSessionEnded), {
      wrapper: ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: queryClient }, children),
    });

    endedMessageHandler?.({ body: JSON.stringify({ type: "SESSION_ENDED", sessionId: 1, payload: { groupId: 4 } }) });

    expect(onSessionEnded).toHaveBeenCalledWith({ groupId: 4 });
    expect(queryClient.getQueryData(["/api/sessions/groups/4/active"])).toBeUndefined();
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["group", 4] });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["active-membership"] });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["game-history"] });
  });
});
