import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";

import { Client } from "@stomp/stompjs";

import { useGameSessionRealtime } from "./use-game-session-realtime";

let roundMessageHandler: ((message: { body: string }) => void) | undefined;
let endedMessageHandler: ((message: { body: string }) => void) | undefined;
let actionErrorMessageHandler: ((message: { body: string }) => void) | undefined;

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
    forceDisconnect() {}
    subscribe(destination: string, callback: (message: { body: string }) => void) {
      if (destination.endsWith("/round")) {
        roundMessageHandler = callback;
      }
      if (destination.endsWith("/ended")) {
        endedMessageHandler = callback;
      }
      if (destination.endsWith("/action-error")) {
        actionErrorMessageHandler = callback;
      }
      return { unsubscribe() {} };
    }
    get connected() { return true; }
    publish() {}
  },
}));

afterEach(() => {
  roundMessageHandler = undefined;
  endedMessageHandler = undefined;
  actionErrorMessageHandler = undefined;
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
  it("refetches session and guess state on connect, and the link-out once the session shows an open round", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["session", 1], snapshotOf(ROUND_ID, "AWAITING_PLACEMENT"));
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");

    renderHook(() => useGameSessionRealtime(1), { wrapper: wrapperFor(queryClient) });

    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["session", 1] }, { cancelRefetch: false });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["guess-state", 1] }, { cancelRefetch: false });
    await waitFor(() => expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["round-link-out", 1] }, { cancelRefetch: false }));
  });

  it("leaves the link-out alone on connect while the session shows no round", async () => {
    const queryClient = new QueryClient();
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");

    renderHook(() => useGameSessionRealtime(1), { wrapper: wrapperFor(queryClient) });
    await waitFor(() => expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["session", 1] }, { cancelRefetch: false }));

    expect(invalidateQueries).not.toHaveBeenCalledWith({ queryKey: ["round-link-out", 1] }, { cancelRefetch: false });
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

  it.each([
    "not json",
    JSON.stringify(null),
    JSON.stringify({ sessionId: 1 }),
    JSON.stringify({ type: "PLAYER_LEFT", sessionId: 1, session: { currentRound: "none" } }),
    JSON.stringify({ type: "PLACEMENT_PREVIEW", sessionId: 1, payload: { position: "first" } }),
  ])("warns and ignores a malformed round event %s", (body) => {
    const onRoundEvent = vi.fn();
    const queryClient = new QueryClient();
    queryClient.setQueryData(["session", 1], snapshotOf(ROUND_ID, "AWAITING_PLACEMENT"));
    renderHook(() => useGameSessionRealtime(1, onRoundEvent), { wrapper: wrapperFor(queryClient) });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    roundMessageHandler?.({ body });

    expect(warn).toHaveBeenCalledOnce();
    expect(onRoundEvent).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(["session", 1])).toEqual(snapshotOf(ROUND_ID, "AWAITING_PLACEMENT"));
  });

  it("accepts the null fields the server sends for absent values", () => {
    const onRoundEvent = vi.fn();
    const queryClient = new QueryClient();
    const waitingSession = { id: 1, groupId: 4, status: "IN_PROGRESS", players: [], currentRound: null, pausedAt: null };
    renderHook(() => useGameSessionRealtime(1, onRoundEvent), { wrapper: wrapperFor(queryClient) });

    roundMessageHandler?.({ body: JSON.stringify({ type: "PLAYER_LEFT", sessionId: 1, payload: null, session: waitingSession }) });

    expect(onRoundEvent).toHaveBeenCalledOnce();
    expect(queryClient.getQueryData(["session", 1])).toEqual(waitingSession);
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

    expect(
      invalidateQueries.mock.calls.filter(([filters]) => {
        const [firstKey] = filters?.queryKey ?? [];
        return firstKey === "guess-state";
      }),
    ).toHaveLength(1);
    expect(
      invalidateQueries.mock.calls.filter(([filters]) => {
        const [firstKey] = filters?.queryKey ?? [];
        return firstKey === "round-link-out";
      }),
    ).toHaveLength(1);
  });

  it("publishes a skip with its reason and fetches the link-out for the replacement round", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["session", 1], snapshotOf(ROUND_ID, "AWAITING_PLACEMENT"));
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    const publish = vi.spyOn(Client.prototype, "publish");
    const { result } = renderHook(() => useGameSessionRealtime(1), { wrapper: wrapperFor(queryClient) });
    invalidateQueries.mockClear();
    const replacement = snapshotOf(ROUND_ID + 1, "AWAITING_PLACEMENT");

    act(() => {
      result.current.skipSong("BROKEN_LINK");
    });
    roundMessageHandler?.({ body: JSON.stringify({ type: "SONG_SKIPPED", sessionId: 1, payload: replacement.currentRound, session: replacement }) });

    expect(publish).toHaveBeenCalledWith(expect.objectContaining({
      destination: "/app/sessions/1/skip-song",
      body: JSON.stringify({ reason: "BROKEN_LINK" }),
    }));
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["round-link-out", 1] }, { cancelRefetch: false });
  });

  it("refetches the link-out when the DJ changes in the same round", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["session", 1], snapshotOf(ROUND_ID, "AWAITING_PLACEMENT"));
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    renderHook(() => useGameSessionRealtime(1), { wrapper: wrapperFor(queryClient) });
    invalidateQueries.mockClear();
    const newDj = snapshotOf(ROUND_ID, "AWAITING_PLACEMENT", NEW_DJ_PLAYER_ID);

    roundMessageHandler?.({ body: JSON.stringify({ type: "PLAYER_LEFT", sessionId: 1, payload: newDj.currentRound, session: newDj }) });

    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["round-link-out", 1] }, { cancelRefetch: false });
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

  it("keeps the link-out cached for the current round when the DJ changes", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["session", 1], snapshotOf(ROUND_ID, "AWAITING_PLACEMENT"));
    queryClient.setQueryData(["round-link-out", 1], { roundId: ROUND_ID });
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    renderHook(() => useGameSessionRealtime(1), { wrapper: wrapperFor(queryClient) });
    invalidateQueries.mockClear();
    const newDj = snapshotOf(ROUND_ID, "AWAITING_PLACEMENT", NEW_DJ_PLAYER_ID);

    roundMessageHandler?.({ body: JSON.stringify({ type: "PLAYER_LEFT", sessionId: 1, payload: newDj.currentRound, session: newDj }) });

    expect(invalidateQueries).not.toHaveBeenCalledWith(expect.objectContaining({ queryKey: ["round-link-out", 1] }), expect.anything());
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

  it("updates the cached player totals from a correct guess without a request", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["session", 1], { id: 1, players: [{ id: 4, totalArtistsGuessed: 0, totalTitlesGuessed: 0, tokenCount: 0 }, { id: 5, tokenCount: 2 }] });
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    renderHook(() => useGameSessionRealtime(1), { wrapper: wrapperFor(queryClient) });
    invalidateQueries.mockClear();

    roundMessageHandler?.({ body: JSON.stringify({ type: "GUESS_CORRECT", sessionId: 1, payload: { roundId: ROUND_ID, playerId: 4, totalArtistsGuessed: 2, totalTitlesGuessed: 1, tokenCount: 1 } }) });

    expect(queryClient.getQueryData(["session", 1])).toEqual({ id: 1, players: [{ id: 4, totalArtistsGuessed: 2, totalTitlesGuessed: 1, tokenCount: 1 }, { id: 5, tokenCount: 2 }] });
    expect(invalidateQueries).not.toHaveBeenCalled();
  });

  it("keeps the action publishers stable across rerenders", () => {
    const initialCallback = vi.fn();
    const latestCallback = vi.fn();
    const view = renderHook(({ callback }) => useGameSessionRealtime(1, callback), {
      wrapper: wrapperFor(new QueryClient()),
      initialProps: { callback: initialCallback },
    });
    const initialPublishers = view.result.current;

    view.rerender({ callback: latestCallback });

    expect(view.result.current.previewPlacement).toBe(initialPublishers.previewPlacement);
    expect(view.result.current.placeCard).toBe(initialPublishers.placeCard);
    expect(view.result.current.submitGuess).toBe(initialPublishers.submitGuess);
    expect(view.result.current.placeBet).toBe(initialPublishers.placeBet);
    expect(view.result.current.skipBetting).toBe(initialPublishers.skipBetting);
  });

  it("forwards a rejected action error to the page", () => {
    const onActionError = vi.fn();
    renderHook(() => useGameSessionRealtime(1, undefined, undefined, undefined, undefined, onActionError), { wrapper });

    actionErrorMessageHandler?.({ body: JSON.stringify({ action: "guess", message: "The title was already guessed this round" }) });

    expect(onActionError).toHaveBeenCalledWith({ action: "guess", message: "The title was already guessed this round" });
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

describe("useGameSessionRealtime link-out requests", () => {
  const SESSION_ID = 1;
  const EARLIER_ROUND_ID = ROUND_ID - 1;
  const REVEALED_CONFLICT = "link-out refused after the reveal";

  function setUpDjView(serverRound: { id: number; status: string }) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
    const server = { round: serverRound };
    const linkOutRequests: number[] = [];
    const isOpen = () => server.round.status !== "REVEALED" && server.round.status !== "SCORED";
    const view = renderHook(() => {
      useGameSessionRealtime(SESSION_ID);
      const sessionQuery = useQuery({ queryKey: ["session", SESSION_ID], queryFn: async () => snapshotOf(server.round.id, server.round.status) });
      const currentStatus = sessionQuery.data?.currentRound.status;
      useQuery({
        queryKey: ["round-link-out", SESSION_ID],
        enabled: currentStatus !== undefined && currentStatus !== "REVEALED" && currentStatus !== "SCORED",
        queryFn: async () => {
          linkOutRequests.push(server.round.id);
          if (!isOpen()) throw new Error(REVEALED_CONFLICT);
          return { roundId: server.round.id };
        },
      });
    }, { wrapper: wrapperFor(queryClient) });
    return { queryClient, server, linkOutRequests, view };
  }

  async function resync() {
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  }

  async function settle(linkOutRequests: number[], expectedRequestCount: number) {
    await waitFor(() => expect(linkOutRequests).toHaveLength(expectedRequestCount));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  }

  it("sends no link-out request when a connect refetch finds the current round's link-out cached", async () => {
    const { linkOutRequests } = setUpDjView({ id: ROUND_ID, status: "AWAITING_PLACEMENT" });
    await settle(linkOutRequests, 1);

    await resync();
    await settle(linkOutRequests, 1);

    expect(linkOutRequests).toEqual([ROUND_ID]);
  });

  it("sends no link-out request while the round is revealed and scored", async () => {
    const { server, linkOutRequests } = setUpDjView({ id: ROUND_ID, status: "COUNTDOWN" });
    await settle(linkOutRequests, 1);

    for (const status of ["REVEALED", "SCORED"]) {
      server.round = { id: ROUND_ID, status };
      const snapshot = snapshotOf(ROUND_ID, status);
      act(() => roundMessageHandler?.({ body: JSON.stringify({ type: "ROUND_UPDATE", sessionId: SESSION_ID, payload: snapshot.currentRound, session: snapshot }) }));
      await resync();
    }
    await settle(linkOutRequests, 1);

    expect(linkOutRequests).toEqual([ROUND_ID]);
  });

  it("sends one link-out request for a new round when the link-out cached belongs to an earlier round", async () => {
    const { queryClient, server, linkOutRequests } = setUpDjView({ id: EARLIER_ROUND_ID, status: "AWAITING_PLACEMENT" });
    await settle(linkOutRequests, 1);

    server.round = { id: ROUND_ID, status: "AWAITING_PLACEMENT" };
    const nextRound = snapshotOf(ROUND_ID, "AWAITING_PLACEMENT");
    const nextRoundEvent = { type: "ROUND_STARTED", sessionId: SESSION_ID, payload: nextRound.currentRound, session: nextRound };
    act(() => roundMessageHandler?.({ body: JSON.stringify(nextRoundEvent) }));
    act(() => roundMessageHandler?.({ body: JSON.stringify({ ...nextRoundEvent, type: "NEXT_ROUND" }) }));
    await settle(linkOutRequests, 2);

    expect(linkOutRequests).toEqual([EARLIER_ROUND_ID, ROUND_ID]);
    expect(queryClient.getQueryData(["round-link-out", SESSION_ID])).toEqual({ roundId: ROUND_ID });
  });

  it("saves guest results and cancels the session query instead of removing it on ended", () => {
    window.localStorage.setItem("hittiguess-guest-restore-token", "guest-token");
    window.sessionStorage.clear();
    try {
      const queryClient = new QueryClient();
      const cancelQueries = vi.spyOn(queryClient, "cancelQueries");
      const removeQueries = vi.spyOn(queryClient, "removeQueries");
      const onSessionEnded = vi.fn();
      const results = {
        groupId: 4,
        cardCountRanking: [{ playerId: 1, displayName: "Guesty", cardCount: 2, rank: 1 }],
        mostArtistsGuessed: [],
        mostTitlesGuessed: [],
      };

      renderHook(() => useGameSessionRealtime(1, undefined, undefined, onSessionEnded, 4), {
        wrapper: wrapperFor(queryClient),
      });
      act(() => {
        endedMessageHandler?.({ body: JSON.stringify({ type: "SESSION_ENDED", payload: results }) });
      });

      expect(cancelQueries).toHaveBeenCalledWith({ queryKey: ["session", 1] });
      expect(removeQueries).not.toHaveBeenCalledWith({ queryKey: ["session", 1] });
      expect(window.localStorage.getItem("hittiguess-guest-restore-token")).toBeNull();
      expect(JSON.parse(window.sessionStorage.getItem("hittiguess-guest-results-1") ?? "null")).toEqual(results);
      expect(onSessionEnded).toHaveBeenCalledWith({ groupId: 4 });
    } finally {
      window.localStorage.clear();
      window.sessionStorage.clear();
    }
  });
});
