import { act, fireEvent, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SessionTvPage from "./page";
import type { GameSessionDTO } from "@/hooks/models/gameSessionDTO";
import type { GroupDetailDTO } from "@/hooks/models/groupDetailDTO";
import type { SessionResultsDTO } from "@/hooks/models/sessionResultsDTO";

const TV_USER_ID = 104;
const STAGE_WIDTH = 1920;
const STAGE_HEIGHT = 1080;
const RESULTS_VISIBLE_MILLISECONDS = 120_000;

interface ApiState {
  session: GameSessionDTO | undefined;
  sessionErrorStatus: number | undefined;
  group: GroupDetailDTO | undefined;
  hasMembership: boolean;
  results: SessionResultsDTO | undefined;
  nextSessionId: number | undefined;
}

type SessionPoll = (query: { state: { status: string } }) => number | false;

let apiState: ApiState;
let sessionPoll: SessionPoll | undefined;
const replace = vi.fn();
const push = vi.fn();
const leaveGroup = vi.fn();
let roundEventHandler: ((event: unknown) => void) | undefined;
let endedHandler: ((ended: { groupId?: number }) => void) | undefined;

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push }) }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ removeQueries: vi.fn() }) }));
vi.mock("@/hooks/use-group-realtime", () => ({ useGroupRealtime: () => ({}) }));
vi.mock("@/hooks/use-guest-join", () => ({ useGuestSessionRestore: () => ({ isRestoring: false }) }));
vi.mock("@/hooks/generated/user-management/user-management", () => ({
  useGetCurrentUser: () => ({ data: { id: TV_USER_ID, provider: "LOCAL" } }),
}));
vi.mock("@/hooks/generated/group-management/group-management", () => ({
  getGetActiveMembershipQueryKey: () => ["membership"],
  useGetActiveMembership: () => ({ data: apiState.hasMembership ? apiState.group : "", isSuccess: true, isFetching: false }),
  useGetGroup: () => ({ data: apiState.group }),
  useLeaveGroup: () => ({ mutate: leaveGroup, isPending: false }),
}));
vi.mock("@/hooks/generated/game-session/game-session", () => ({
  useGetSession: (_sessionId: number, options: { query: { refetchInterval: SessionPoll } }) => {
    sessionPoll = options.query.refetchInterval;
    return {
      data: apiState.session,
      isError: apiState.sessionErrorStatus !== undefined,
      error: apiState.sessionErrorStatus === undefined ? null : { isAxiosError: true, response: { status: apiState.sessionErrorStatus } },
      refetch: vi.fn(),
    };
  },
  useGetResults: (_groupId: number, options: { query: { enabled: boolean } }) => (options.query.enabled
    ? { data: apiState.results, isError: apiState.results === undefined }
    : { data: undefined, isError: false }),
  useGetActiveSessionForGroup: (_groupId: number, options: { query: { enabled: boolean } }) => ({
    data: options.query.enabled && apiState.nextSessionId !== undefined ? { id: apiState.nextSessionId } : undefined,
  }),
}));
vi.mock("@/hooks/use-game-session-realtime", () => ({
  SONG_SKIPPED_EVENT: "SONG_SKIPPED",
  GUESS_CORRECT_EVENT: "GUESS_CORRECT",
  PLACEMENT_PREVIEW_EVENT: "PLACEMENT_PREVIEW",
  useGameSessionRealtime: (_sessionId: number, onRoundEvent: typeof roundEventHandler, _onGuess: unknown, onEnded: typeof endedHandler) => {
    roundEventHandler = onRoundEvent;
    endedHandler = onEnded;
    return {};
  },
}));
vi.mock("@/lib/server-clock", () => ({
  recordServerTime: () => undefined,
  useServerNow: () => Date.parse("2026-10-30T12:00:00Z"),
}));

const SESSION_PARAMS = Promise.resolve({ sessionId: "1" });

function tvPage() {
  return <Suspense fallback={null}><SessionTvPage params={SESSION_PARAMS} /></Suspense>;
}

async function renderTv() {
  let view: ReturnType<typeof render> | undefined;
  await act(async () => { view = render(tvPage()); });
  if (!view) throw new Error("The page did not render");
  const { container, rerender } = view;
  return { container, update: (change: Partial<ApiState>) => act(async () => { Object.assign(apiState, change); rerender(tvPage()); }) };
}

function turnSession(round: Record<string, unknown> = {}): GameSessionDTO {
  return {
    id: 1,
    groupId: 2,
    playMode: "ROOM",
    djMode: "ROTATING",
    winConditionCardCount: 10,
    currentRoundNumber: 4,
    players: [
      { id: 10, userId: 101, displayName: "Darius", turnOrder: 0, tokenCount: 2, status: "ACTIVE", timeline: [
        { songId: 1, artist: "Adele", title: "Hello", releaseYear: 1970, color: "f9e2af", position: 0 },
        { songId: 2, artist: "Toto", title: "Africa", releaseYear: 2000, color: "f9e2af", position: 1 },
      ] },
      { id: 20, userId: 102, displayName: "Lena", turnOrder: 1, status: "ACTIVE", timeline: [] },
      { id: 30, userId: 103, displayName: "Theo", turnOrder: 2, status: "ACTIVE", timeline: [] },
    ],
    currentRound: { id: 5, roundNumber: 4, turnNumber: 4, activePlayerId: 10, djPlayerId: 20, status: "AWAITING_PLACEMENT", placementEndsAt: "2026-10-30T12:02:28Z", bets: [], ...round },
  } as GameSessionDTO;
}

const RESULTS = {
  groupId: 2,
  cardCountRanking: [{ playerId: 10, displayName: "Darius", cardCount: 10, rank: 1 }, { playerId: 30, displayName: "Theo", cardCount: 10, rank: 1 }, { playerId: 20, displayName: "Lena", cardCount: 4, rank: 3 }],
  mostArtistsGuessed: [],
  mostTitlesGuessed: [],
} as SessionResultsDTO;

const TV_GROUP = {
  id: 2,
  status: "LOCKED",
  tvMemberId: 40,
  members: [{ id: 1, userId: 101, displayName: "Darius" }, { id: 40, userId: TV_USER_ID, displayName: "Living room" }],
} as GroupDetailDTO;

const timelineOrder = () => screen.getAllByRole("listitem")
  .filter((item) => item.hasAttribute("data-moving-key"))
  .map((item) => item.getAttribute("data-moving-key"));

describe("SessionTvPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiState = { session: turnSession(), sessionErrorStatus: undefined, group: TV_GROUP, hasMembership: true, results: undefined, nextSessionId: undefined };
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(STAGE_WIDTH);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(STAGE_HEIGHT);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("shows a loading state before the game arrives", async () => {
    apiState.session = undefined;
    await renderTv();

    expect(screen.getByText("Loading game...")).toBeVisible();
  });

  it("asks for the session again to show who dropped or returned, and stops after an error", async () => {
    await renderTv();

    expect(sessionPoll?.({ state: { status: "success" } })).toBe(5_000);
    expect(sessionPoll?.({ state: { status: "error" } })).toBe(false);
  });

  it("shows an error with a retry when the game cannot be loaded", async () => {
    apiState.session = undefined;
    apiState.sessionErrorStatus = 500;
    await renderTv();

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load this game.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  it("shows the round, the turn, the clock, the DJ and every player", async () => {
    await renderTv();

    expect(screen.getByText("Round 4")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Darius's turn" })).toBeVisible();
    expect(screen.getByRole("timer")).toHaveTextContent("2:28");
    expect(screen.getByText("DJ Lena")).toBeVisible();
    expect(screen.getByRole("list", { name: "Players" }).children).toHaveLength(3);
    expect(screen.queryByText("Living room")).toBeNull();
  });

  it("shows the hidden card and nothing about its song", async () => {
    const { container } = await renderTv();

    expect(screen.getByRole("img", { name: "Hidden card" })).toBeVisible();
    expect(container.querySelectorAll("article")).toHaveLength(2);
    expect(container.querySelector("iframe, video, audio")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("moves the hidden card to where the player holds it", async () => {
    await renderTv();
    expect(timelineOrder()).toEqual(["1", "2", "hidden"]);

    act(() => roundEventHandler?.({ type: "PLACEMENT_PREVIEW", payload: { roundId: 5, position: 1 } }));
    expect(timelineOrder()).toEqual(["1", "hidden", "2"]);

    act(() => roundEventHandler?.({ type: "PLACEMENT_PREVIEW", payload: { roundId: 4, position: 0 } }));
    expect(timelineOrder()).toEqual(["1", "2", "hidden"]);
  });

  it("shows correct guesses of this round only", async () => {
    await renderTv();
    act(() => roundEventHandler?.({ type: "GUESS_CORRECT", payload: { roundId: 5, playerId: 30, displayName: "Theo", artistGuessed: true } }));

    expect(screen.getByRole("list", { name: "Correct guesses" })).toHaveTextContent("Theogot the artist");
    act(() => roundEventHandler?.({ type: "GUESS_CORRECT", payload: { roundId: 4, playerId: 20, displayName: "Lena", titleGuessed: true } }));
    expect(screen.getByRole("list", { name: "Correct guesses" })).not.toHaveTextContent("Lena");
  });

  it("shows each bet at its place", async () => {
    apiState.session = turnSession({ status: "BETTING", placedPosition: 0, bettingWindowEndsAt: "2026-10-30T12:00:18Z", bets: [{ playerId: 30, position: 2 }] });
    const { container } = await renderTv();

    expect(screen.getByRole("heading", { name: "Place your bets" })).toBeVisible();
    expect(screen.getByRole("timer")).toHaveTextContent("0:18");
    expect(timelineOrder()).toEqual(["hidden", "1", "2"]);
    expect([...container.querySelectorAll("[data-gap]")].map((gap) => gap.getAttribute("data-kind"))).toEqual(["blank", "blank", "free", "bet"]);
    expect(screen.getByText("Bet by Theo")).toBeInTheDocument();
  });

  it("shows the song and who gets the card at the reveal", async () => {
    apiState.session = turnSession({ status: "REVEALED", placedPosition: 0, placementCorrect: false, revealedArtist: "Nirvana", revealedTitle: "Lithium", revealedYear: 1991, bets: [{ playerId: 30, position: 1 }] });
    await renderTv();

    expect(screen.getByRole("heading", { name: "Wrong" })).toBeVisible();
    expect(screen.getByText("Theo gets the card")).toBeVisible();
    expect(screen.getByText("Nirvana")).toBeVisible();
    expect(screen.queryByRole("timer")).toBeNull();
  });

  it("announces a skipped song without naming it", async () => {
    const { container } = await renderTv();
    act(() => roundEventHandler?.({ type: "SONG_SKIPPED" }));

    expect(screen.getByRole("status")).toHaveTextContent("Song skipped. New song coming up.");
    expect(container.querySelector("[data-tv-notice]")).toHaveTextContent("Song skipped. New song coming up.");
  });

  it("shows the results after the game and goes back to the lobby later", async () => {
    vi.useFakeTimers();
    const { update } = await renderTv();
    apiState.results = RESULTS;
    act(() => endedHandler?.({ groupId: 2 }));
    await update({ session: undefined, sessionErrorStatus: 404, group: { ...TV_GROUP, status: "OPEN" } });

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Darius and Theo win");
    expect(replace).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(RESULTS_VISIBLE_MILLISECONDS); });
    expect(replace).toHaveBeenCalledWith("/groups/2");
  });

  it("shows the results after a reload when the game is already over", async () => {
    Object.assign(apiState, { session: undefined, sessionErrorStatus: 404, results: RESULTS, group: { ...TV_GROUP, status: "OPEN" } });
    await renderTv();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Darius and Theo win");
  });

  it("follows the next game", async () => {
    Object.assign(apiState, { session: undefined, sessionErrorStatus: 404, results: RESULTS, group: { ...TV_GROUP, status: "OPEN" } });
    const { update } = await renderTv();
    await update({ group: TV_GROUP, nextSessionId: 7 });

    expect(replace).toHaveBeenCalledWith("/sessions/7/tv");
  });

  it("goes back to the lobby after an abandoned game", async () => {
    await renderTv();
    act(() => endedHandler?.({}));

    expect(replace).toHaveBeenCalledWith("/groups/2");
  });

  it("goes back to the lobby when it is no longer the TV", async () => {
    const { update } = await renderTv();
    await update({ group: { ...TV_GROUP, tvMemberId: undefined } });

    expect(replace).toHaveBeenCalledWith("/groups/2");
  });

  it("leaves when it is removed from the lobby", async () => {
    const { update } = await renderTv();
    await update({ hasMembership: false });

    expect(replace).toHaveBeenCalledWith("/play");
  });

  it("asks before it leaves the lobby", async () => {
    await renderTv();
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(leaveGroup).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Stay" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Leave the lobby" }));

    expect(leaveGroup).toHaveBeenCalledWith({ groupId: 2 }, expect.anything());
  });
});
