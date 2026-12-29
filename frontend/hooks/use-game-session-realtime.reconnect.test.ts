import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";

import { DEADLINE_GRACE_MILLISECONDS } from "@/lib/round-deadline-fallback";
import { resetServerClock } from "@/lib/server-clock";
import { useGameSessionRealtime } from "./use-game-session-realtime";

const SESSION_ID = 1;
const ROUND_ID = 7;
const NEXT_ROUND_ID = 8;
const BETTING_WINDOW_MILLISECONDS = 20_000;
const PREVIEW_DESTINATION = `/app/sessions/${SESSION_ID}/preview`;
const IDLE_PREVIEW = { position: null, x: 0.5, y: 0.5, phase: "IDLE" as const };

const mocks = vi.hoisted(() => ({ clients: [] as unknown[] }));

vi.mock("@/lib/axios-instance", () => ({ refreshLoginOnce: vi.fn(async () => {}) }));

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
    connected = false;
    published: { destination: string; body?: string }[] = [];
    deactivateCount = 0;
    constructor(readonly options: { onConnect?: () => void }) { mocks.clients.push(this); }
    activate() {}
    deactivate() { this.deactivateCount += 1; return Promise.resolve(); }
    forceDisconnect() {}
    subscribe() { return { unsubscribe: () => {} }; }
    publish(message: { destination: string; body?: string }) { this.published.push(message); }
    connect() { this.connected = true; this.options.onConnect?.(); }
  },
}));

interface FakeClient {
  published: { destination: string; body?: string }[];
  deactivateCount: number;
  connect: () => void;
}

function latestClient(): FakeClient {
  return mocks.clients.at(-1) as FakeClient;
}

function wrapperFor(queryClient: QueryClient) {
  return function QueryWrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children);
  };
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  mocks.clients.length = 0;
  resetServerClock();
});

afterEach(() => {
  setVisibility("visible");
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useGameSessionRealtime reconnect behavior", () => {
  it("resends the last placement preview that was sent before the socket opened", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["session", SESSION_ID], { id: SESSION_ID, currentRound: { id: ROUND_ID, status: "AWAITING_PLACEMENT" } });
    const { result } = renderHook(() => useGameSessionRealtime(SESSION_ID), { wrapper: wrapperFor(queryClient) });

    let wasSent = true;
    act(() => {
      wasSent = result.current.previewPlacement(IDLE_PREVIEW);
    });
    expect(wasSent).toBe(false);

    act(() => latestClient().connect());

    expect(latestClient().published).toEqual([{ destination: PREVIEW_DESTINATION, body: JSON.stringify(IDLE_PREVIEW) }]);
  });

  it("does not resend a preview that belongs to an earlier round", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["session", SESSION_ID], { id: SESSION_ID, currentRound: { id: ROUND_ID, status: "AWAITING_PLACEMENT" } });
    const { result } = renderHook(() => useGameSessionRealtime(SESSION_ID), { wrapper: wrapperFor(queryClient) });
    act(() => {
      result.current.previewPlacement(IDLE_PREVIEW);
    });

    queryClient.setQueryData(["session", SESSION_ID], { id: SESSION_ID, currentRound: { id: NEXT_ROUND_ID, status: "AWAITING_PLACEMENT" } });
    act(() => latestClient().connect());

    expect(latestClient().published).toEqual([]);
  });

  it("refetches the session state when the page becomes visible again", () => {
    const queryClient = new QueryClient();
    renderHook(() => useGameSessionRealtime(SESSION_ID), { wrapper: wrapperFor(queryClient) });
    act(() => latestClient().connect());
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");

    act(() => setVisibility("hidden"));
    expect(invalidateQueries).not.toHaveBeenCalled();
    act(() => setVisibility("visible"));

    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["session", SESSION_ID] }, { cancelRefetch: false });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["guess-state", SESSION_ID] }, { cancelRefetch: false });
  });

  it("refetches the session when the phase deadline passes with no event", () => {
    vi.useFakeTimers();
    const queryClient = new QueryClient();
    const bettingEndsAt = new Date(Date.now() + BETTING_WINDOW_MILLISECONDS).toISOString();
    queryClient.setQueryData(["session", SESSION_ID], { id: SESSION_ID, currentRound: { id: ROUND_ID, status: "BETTING", bettingWindowEndsAt: bettingEndsAt } });
    renderHook(() => useGameSessionRealtime(SESSION_ID), { wrapper: wrapperFor(queryClient) });
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");

    act(() => {
      vi.advanceTimersByTime(BETTING_WINDOW_MILLISECONDS + DEADLINE_GRACE_MILLISECONDS);
    });

    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["session", SESSION_ID] }, { cancelRefetch: false });
  });

  it("closes its socket when the hook unmounts", () => {
    const { unmount } = renderHook(() => useGameSessionRealtime(SESSION_ID), { wrapper: wrapperFor(new QueryClient()) });

    unmount();

    expect(latestClient().deactivateCount).toBe(1);
  });
});
