import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameSessionDTO } from "@/hooks/models/gameSessionDTO";
import { formatClock } from "@/lib/format-clock";
import { resetServerClock } from "@/lib/server-clock";
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => isMobile }));
import { ActiveSessionWidget } from "./active-session-widget";
import { phaseDeadline } from "@/lib/gameplay-round";

const CURRENT_USER_ID = 11;
const SESSION_ID = 9;
const OWN_PLAYER_ID = 6;
const ROUND_ID = 30;
const NOW = new Date("2026-10-09T12:00:00Z");
const PHASE_END = "2026-10-09T12:00:10Z";
const SERVER_AHEAD_MILLISECONDS = 30_000;
const PHASE_LENGTH_MILLISECONDS = 10_000;
const ELAPSED_MILLISECONDS = 3_000;
const REMAINING_SECONDS_AFTER_ELAPSING = 7;
const CAPTURE_ID = "capture-tab-one";
const playSound = vi.fn();
const reportAudioStatusSpy = vi.fn();
let capturedStream: MediaStream | null = null;
let capturedId: string | null = null;
const captureListeners = new Set<() => void>();

vi.mock("@/lib/song-capture", () => ({
  getSongCaptureStream: () => capturedStream,
  getSongCaptureId: () => capturedId,
  subscribeSongCapture: (listener: () => void) => {
    captureListeners.add(listener);
    return () => {
      captureListeners.delete(listener);
    };
  },
}));
let isMobile = false;
let pathname = "/playlists";
let groupStatus = "LOCKED";
let session: GameSessionDTO;

vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("@/hooks/generated/group-management/group-management", () => ({ useGetActiveMembership: () => ({ data: { id: 4, status: groupStatus } }) }));
vi.mock("@/hooks/generated/user-management/user-management", () => ({ useGetCurrentUser: () => ({ data: { id: CURRENT_USER_ID } }) }));
vi.mock("@/hooks/use-game-session-realtime", () => ({ useGameSessionRealtime: vi.fn() }));
vi.mock("@/hooks/use-turn-sound", () => ({ useTurnSound: () => playSound }));
vi.mock("@/hooks/generated/game-session/game-session", () => ({
  useGetActiveSessionForGroup: () => ({ data: { id: SESSION_ID } }),
  useReportAudioStatus: () => ({ mutate: reportAudioStatusSpy }),
  useGetSession: (_sessionId: number, options?: { query?: { select?: (session: GameSessionDTO) => GameSessionDTO } }) => ({
    data: options?.query?.select ? options.query.select(session) : session,
  }),
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetServerClock();
  playSound.mockClear();
  reportAudioStatusSpy.mockClear();
  capturedStream = null;
  capturedId = null;
  captureListeners.clear();
  vi.unstubAllGlobals();
  pathname = "/playlists";
  isMobile = false;
  groupStatus = "LOCKED";
  session = { currentRound: { id: ROUND_ID, roundNumber: 2, activePlayerId: OWN_PLAYER_ID, status: "AWAITING_PLACEMENT" }, players: [{ id: OWN_PLAYER_ID, userId: CURRENT_USER_ID, displayName: "Sam", tokenCount: 3 }] };
});
afterEach(() => vi.useRealTimers());

describe("ActiveSessionWidget", () => {
  it("shows the active player, round, own tokens and accessible return link", () => {
    render(<ActiveSessionWidget />);
    const returnLink = screen.getByRole("link", { name: "Return to game in progress" });
    expect(returnLink).toHaveAttribute("href", `/sessions/${SESSION_ID}`);
    expect(returnLink).toHaveTextContent("Place your card");
    expect(returnLink).toHaveTextContent("Round 2");
    expect(returnLink).toHaveTextContent("Your tokens: 3");
    expect(screen.queryByText(/Time left/)).not.toBeInTheDocument();
  });

  it.each([[1, "1 token"], [3, "3 tokens"]])("counts %i on a phone as %s with the time as a clock", (tokenCount, label) => {
    isMobile = true;
    session = { ...session, currentRound: { ...session.currentRound, placementEndsAt: PHASE_END }, players: session.players?.map((player) => ({ ...player, tokenCount })) };
    render(<ActiveSessionWidget />);
    expect(screen.getByRole("link", { name: "Return to game in progress" })).toHaveTextContent(`Place your card · ${label} · 0:10`);
  });

  it("names the other player who places a card", () => {
    session = { ...session, currentRound: { ...session.currentRound, activePlayerId: OWN_PLAYER_ID + 1 }, players: [...(session.players ?? []), { id: OWN_PLAYER_ID + 1, displayName: "Mara" }] };
    render(<ActiveSessionWidget />);
    expect(screen.getByRole("link", { name: "Return to game in progress" })).toHaveTextContent("Mara is placing a card");
  });

  it("offers no old game once the lobby is open again", () => {
    groupStatus = "OPEN";
    render(<ActiveSessionWidget />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(playSound).not.toHaveBeenCalled();
  });

  it.each(["COMPLETED", "ABANDONED"] as const)("offers no game that is %s", (status) => {
    session = { ...session, status };
    render(<ActiveSessionWidget />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("alerts once per own turn and retains that identity across refreshed data and navigation", () => {
    const view = render(<ActiveSessionWidget />);
    expect(screen.getByRole("link", { name: "Your turn. Return to game" })).toHaveAttribute("href", `/sessions/${SESSION_ID}`);
    expect(playSound).toHaveBeenCalledTimes(1);
    session = { ...session, currentRound: { ...session.currentRound } };
    view.rerender(<ActiveSessionWidget />);
    pathname = `/sessions/${SESSION_ID}`;
    view.rerender(<ActiveSessionWidget />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    pathname = "/explore";
    view.rerender(<ActiveSessionWidget />);
    expect(playSound).toHaveBeenCalledTimes(1);
    session.currentRound = { ...session.currentRound, id: ROUND_ID + 1 };
    view.rerender(<ActiveSessionWidget />);
    expect(playSound).toHaveBeenCalledTimes(2);
  });

  it("hides the turn banner once placement locks and counts the current server deadline", () => {
    session.currentRound = { ...session.currentRound, status: "COUNTDOWN", countdownEndsAt: PHASE_END };
    render(<ActiveSessionWidget />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(playSound).not.toHaveBeenCalled();
    expect(screen.getByText("Time left 0:10")).toBeVisible();
    act(() => vi.advanceTimersByTime(3_000));
    expect(screen.getByText("Time left 0:07")).toBeVisible();
  });

  it("counts the phase against the server clock when the browser clock is behind", () => {
    session.currentRound = {
      ...session.currentRound,
      status: "COUNTDOWN",
      serverTime: new Date(NOW.getTime() + SERVER_AHEAD_MILLISECONDS).toISOString(),
      countdownEndsAt: new Date(NOW.getTime() + SERVER_AHEAD_MILLISECONDS + PHASE_LENGTH_MILLISECONDS).toISOString(),
    };
    render(<ActiveSessionWidget />);
    expect(screen.getByText(`Time left ${formatClock(PHASE_LENGTH_MILLISECONDS / 1_000)}`)).toBeVisible();
    act(() => vi.advanceTimersByTime(ELAPSED_MILLISECONDS));
    expect(screen.getByText(`Time left ${formatClock(REMAINING_SECONDS_AFTER_ELAPSING)}`)).toBeVisible();
  });

  it("does not alert spectators or show the widget on the session route", () => {
    session.currentRound = { ...session.currentRound, activePlayerId: OWN_PLAYER_ID + 1 };
    const view = render(<ActiveSessionWidget />);
    expect(playSound).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    pathname = `/sessions/${SESSION_ID}`;
    view.rerender(<ActiveSessionWidget />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("uses only the current phase deadline", () => {
    const round = { placementEndsAt: PHASE_END, countdownEndsAt: "countdown", bettingWindowEndsAt: "betting", nextRoundStartsAt: "next" };
    expect(phaseDeadline({ ...round, status: "AWAITING_PLACEMENT" })).toBe(PHASE_END);
    expect(phaseDeadline({ ...round, status: "COUNTDOWN" })).toBe("countdown");
    expect(phaseDeadline({ ...round, status: "BETTING" })).toBe("betting");
    expect(phaseDeadline({ ...round, status: "REVEALED" })).toBe("next");
    expect(phaseDeadline({ ...round, status: "SCORED" })).toBe("next");
    expect(phaseDeadline(undefined)).toBeUndefined();
  });

  it("reports not shared with captureId when audio share stops while the player is away from the session", () => {
    capturedStream = {} as MediaStream;
    capturedId = CAPTURE_ID;
    session = {
      status: "IN_PROGRESS",
      audioRequiredPlayerIds: [OWN_PLAYER_ID],
      players: [{ id: OWN_PLAYER_ID, userId: CURRENT_USER_ID, audioStatus: "OK" }],
    };
    render(<ActiveSessionWidget />);
    expect(reportAudioStatusSpy).not.toHaveBeenCalled();

    act(() => {
      capturedStream = null;
      capturedId = null;
      captureListeners.forEach((listener) => listener());
    });

    expect(reportAudioStatusSpy).toHaveBeenCalledWith({
      sessionId: SESSION_ID,
      data: { status: "NOT_SHARED", captureId: CAPTURE_ID },
    });
  });

  it("reports nothing from a second tab away from the session when that tab never held capture", () => {
    capturedStream = null;
    capturedId = null;
    session = {
      status: "IN_PROGRESS",
      audioRequiredPlayerIds: [OWN_PLAYER_ID],
      players: [{ id: OWN_PLAYER_ID, userId: CURRENT_USER_ID, audioStatus: "OK" }],
    };
    render(<ActiveSessionWidget />);

    expect(reportAudioStatusSpy).not.toHaveBeenCalled();
  });

  it("does not report not shared again when another tab later brings audioStatus back to OK", () => {
    capturedStream = {} as MediaStream;
    capturedId = CAPTURE_ID;
    session = {
      status: "IN_PROGRESS",
      audioRequiredPlayerIds: [OWN_PLAYER_ID],
      players: [{ id: OWN_PLAYER_ID, userId: CURRENT_USER_ID, audioStatus: "OK" }],
    };
    const view = render(<ActiveSessionWidget />);

    act(() => {
      capturedStream = null;
      capturedId = null;
      captureListeners.forEach((listener) => listener());
    });
    expect(reportAudioStatusSpy).toHaveBeenCalledTimes(1);

    session = {
      status: "IN_PROGRESS",
      audioRequiredPlayerIds: [OWN_PLAYER_ID],
      players: [{ id: OWN_PLAYER_ID, userId: CURRENT_USER_ID, audioStatus: "NOT_SHARED" }],
    };
    view.rerender(<ActiveSessionWidget />);

    session = {
      status: "IN_PROGRESS",
      audioRequiredPlayerIds: [OWN_PLAYER_ID],
      players: [{ id: OWN_PLAYER_ID, userId: CURRENT_USER_ID, audioStatus: "OK" }],
    };
    view.rerender(<ActiveSessionWidget />);

    expect(reportAudioStatusSpy).toHaveBeenCalledTimes(1);
  });

  it("sends a keepalive NOT_SHARED request on pagehide when capturing and sends nothing when not capturing", () => {
    const fetchSpy = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchSpy);
    document.cookie = "XSRF-TOKEN=csrf-secret-value";

    session = {
      status: "IN_PROGRESS",
      audioRequiredPlayerIds: [OWN_PLAYER_ID],
      players: [{ id: OWN_PLAYER_ID, userId: CURRENT_USER_ID, audioStatus: "OK" }],
    };
    const view = render(<ActiveSessionWidget />);

    act(() => {
      window.dispatchEvent(new PageTransitionEvent("pagehide"));
    });
    expect(fetchSpy).not.toHaveBeenCalled();

    act(() => {
      capturedStream = {} as MediaStream;
      capturedId = CAPTURE_ID;
      captureListeners.forEach((listener) => listener());
    });
    view.rerender(<ActiveSessionWidget />);

    act(() => {
      window.dispatchEvent(new PageTransitionEvent("pagehide"));
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      `http://localhost:8080/api/sessions/${SESSION_ID}/audio-status`,
      expect.objectContaining({
        method: "POST",
        keepalive: true,
        credentials: "include",
        headers: expect.objectContaining({
          "Content-Type": "application/json",
          "X-XSRF-TOKEN": "csrf-secret-value",
        }),
        body: JSON.stringify({ status: "NOT_SHARED", captureId: CAPTURE_ID }),
      }),
    );
  });

  it("does not report stopped share from the shell when on the session page", () => {
    pathname = `/sessions/${SESSION_ID}`;
    capturedStream = null;
    session = {
      status: "IN_PROGRESS",
      audioRequiredPlayerIds: [OWN_PLAYER_ID],
      players: [{ id: OWN_PLAYER_ID, userId: CURRENT_USER_ID, audioStatus: "OK" }],
    };
    render(<ActiveSessionWidget />);
    expect(reportAudioStatusSpy).not.toHaveBeenCalled();
  });

  it("does not report stopped share when the user is not a required sharer", () => {
    const otherPlayerId = OWN_PLAYER_ID + 1;
    capturedStream = null;
    session = {
      status: "IN_PROGRESS",
      audioRequiredPlayerIds: [otherPlayerId],
      players: [{ id: OWN_PLAYER_ID, userId: CURRENT_USER_ID, audioStatus: "OK" }],
    };
    render(<ActiveSessionWidget />);
    expect(reportAudioStatusSpy).not.toHaveBeenCalled();
  });

  it("does not report stopped share when the session has ended", () => {
    capturedStream = null;
    session = {
      status: "COMPLETED",
      audioRequiredPlayerIds: [OWN_PLAYER_ID],
      players: [{ id: OWN_PLAYER_ID, userId: CURRENT_USER_ID, audioStatus: "OK" }],
    };
    render(<ActiveSessionWidget />);
    expect(reportAudioStatusSpy).not.toHaveBeenCalled();
  });
});
