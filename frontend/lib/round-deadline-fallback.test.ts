import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEADLINE_GRACE_MILLISECONDS, DEADLINE_RETRY_MILLISECONDS, MAXIMUM_DEADLINE_REFETCHES, watchRoundDeadline } from "./round-deadline-fallback";

const SESSION_KEY = ["session", 1];
const START_MILLISECONDS = Date.parse("2026-12-15T12:00:00.000Z");
const BETTING_WINDOW_MILLISECONDS = 20_000;
const REVEAL_OFFSET_MILLISECONDS = BETTING_WINDOW_MILLISECONDS * 2;
const PAUSE_WAIT_MILLISECONDS = 40_000;
const STOPPED_WAIT_MILLISECONDS = 20_000;

let currentMilliseconds = START_MILLISECONDS;

function isoAt(offsetMilliseconds: number) {
  return new Date(START_MILLISECONDS + offsetMilliseconds).toISOString();
}

function sessionWithBettingEnd(bettingEndOffset: number, extra: Record<string, unknown> = {}) {
  return { id: 1, currentRound: { id: 7, status: "BETTING", bettingWindowEndsAt: isoAt(bettingEndOffset) }, ...extra };
}

function advance(milliseconds: number) {
  currentMilliseconds += milliseconds;
  vi.advanceTimersByTime(milliseconds);
}

function startWatch(queryClient: QueryClient, refetch: () => void) {
  return watchRoundDeadline({ queryClient, sessionKey: SESSION_KEY, refetch, now: () => currentMilliseconds });
}

beforeEach(() => {
  vi.useFakeTimers();
  currentMilliseconds = START_MILLISECONDS;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("watchRoundDeadline", () => {
  it("refetches once after the deadline and the grace period pass with no event", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(SESSION_KEY, sessionWithBettingEnd(BETTING_WINDOW_MILLISECONDS));
    const refetch = vi.fn();
    const stop = startWatch(queryClient, refetch);

    advance(BETTING_WINDOW_MILLISECONDS + DEADLINE_GRACE_MILLISECONDS - 1);
    expect(refetch).not.toHaveBeenCalled();
    advance(1);

    expect(refetch).toHaveBeenCalledTimes(1);
    stop();
  });

  it("does not refetch when an event moves the session to a new phase before the deadline passes", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(SESSION_KEY, sessionWithBettingEnd(BETTING_WINDOW_MILLISECONDS));
    const refetch = vi.fn();
    const stop = startWatch(queryClient, refetch);

    advance(BETTING_WINDOW_MILLISECONDS);
    queryClient.setQueryData(SESSION_KEY, { id: 1, currentRound: { id: 7, status: "REVEALED", nextRoundStartsAt: isoAt(REVEAL_OFFSET_MILLISECONDS) } });
    advance(DEADLINE_GRACE_MILLISECONDS + 1);

    expect(refetch).not.toHaveBeenCalled();
    stop();
  });

  it("retries on a fixed interval while the deadline stays past and stops after the maximum", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(SESSION_KEY, sessionWithBettingEnd(0));
    const refetch = vi.fn();
    const stop = startWatch(queryClient, refetch);

    advance(DEADLINE_GRACE_MILLISECONDS);
    expect(refetch).toHaveBeenCalledTimes(1);
    advance(DEADLINE_RETRY_MILLISECONDS);
    expect(refetch).toHaveBeenCalledTimes(2);
    advance(DEADLINE_RETRY_MILLISECONDS * MAXIMUM_DEADLINE_REFETCHES);

    expect(refetch).toHaveBeenCalledTimes(MAXIMUM_DEADLINE_REFETCHES);
    stop();
  });

  it("restarts the retry count when a new phase starts", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(SESSION_KEY, sessionWithBettingEnd(0));
    const refetch = vi.fn();
    const stop = startWatch(queryClient, refetch);
    advance(DEADLINE_GRACE_MILLISECONDS + DEADLINE_RETRY_MILLISECONDS * MAXIMUM_DEADLINE_REFETCHES);
    refetch.mockClear();

    queryClient.setQueryData(SESSION_KEY, sessionWithBettingEnd(currentMilliseconds - START_MILLISECONDS + BETTING_WINDOW_MILLISECONDS));
    advance(BETTING_WINDOW_MILLISECONDS + DEADLINE_GRACE_MILLISECONDS);

    expect(refetch).toHaveBeenCalledTimes(1);
    stop();
  });

  it("waits while the game is paused", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(SESSION_KEY, sessionWithBettingEnd(0, { pausedAt: isoAt(0) }));
    const refetch = vi.fn();
    const stop = startWatch(queryClient, refetch);

    advance(PAUSE_WAIT_MILLISECONDS);

    expect(refetch).not.toHaveBeenCalled();
    stop();
  });

  it("does nothing without a cached session and cancels its timer when stopped", () => {
    const queryClient = new QueryClient();
    const refetch = vi.fn();
    const stopEmpty = startWatch(queryClient, refetch);
    queryClient.setQueryData(SESSION_KEY, sessionWithBettingEnd(0));
    stopEmpty();
    advance(STOPPED_WAIT_MILLISECONDS);

    expect(refetch).not.toHaveBeenCalled();
  });
});
