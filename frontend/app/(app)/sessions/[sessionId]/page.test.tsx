import { cleanup, act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import GameSessionPage from "./page";

let roundEventHandler: ((event: { type: string; payload?: Record<string, unknown> }) => void) | undefined;
type MockGuessResult = { roundId?: number; artistCorrect?: boolean; titleCorrect?: boolean; tokenAwarded?: boolean; state?: Record<string, unknown> };
let guessResultHandler: ((result: MockGuessResult) => void) | undefined;
let sessionEndedHandler: ((ended: { groupId?: number }) => void) | undefined;
let actionErrorHandler: ((error: { action?: string; message?: string }) => void) | undefined;
let mockGuessState: Record<string, unknown> | undefined;
let mockUnreadChatCount = 0;
const markChatRead = vi.fn();
let mockTvMemberId: number | undefined;
let mockGroupMembers: { id?: number; userId?: number; isAdmin?: boolean; displayName?: string }[] = [];
const removeMemberMutate = vi.fn();
const routerReplace = vi.fn();
const routerPush = vi.fn();
const leaveSessionMutate = vi.fn();
const leaveGroupMutate = vi.fn();
const removeQueries = vi.fn();
const invalidateQueries = vi.fn();
const placeCard = vi.fn(() => true);
const previewPlacement = vi.fn(() => true);
const submitGuess = vi.fn(() => true);
const skipBetting = vi.fn(() => true);
const placeBet = vi.fn(() => true);
const skipSong = vi.fn(() => true);
const SESSION_PARAMS = Promise.resolve({ sessionId: "1" });
const WATCH_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const ACTIVE_USER_ID = 11;
const DJ_USER_ID = 12;
const SPECTATOR_USER_ID = 13;
const BETTING_WINDOW_REMAINING_MILLISECONDS = 9_000;
const REVEAL_HOLD_REMAINING_MILLISECONDS = 4_000;
const CURRENT_ROUND_ID = 30;
const EARLIER_ROUND_ID = 29;

const shareAudio = vi.fn(async () => {});
const changeSharedScreen = vi.fn(async () => {});
const useSessionAudioShareSpy = vi.fn();
const useSongMeshSpy = vi.fn();
const resumePlayback = vi.fn();
const setSongVolume = vi.fn();
const useAudioLevelsSpy = vi.fn<(stream: MediaStream | null) => number[] | undefined>(() => []);
let currentAudioLevels: number[] = [];
const audioLevelsListeners = new Set<() => void>();
const audioLevelsSource = {
  getLevels: () => currentAudioLevels,
  subscribe: (listener: () => void) => {
    audioLevelsListeners.add(listener);
    return () => {
      audioLevelsListeners.delete(listener);
    };
  },
};
function setAudioLevels(levels: number[]) {
  currentAudioLevels = levels;
  for (const listener of Array.from(audioLevelsListeners)) listener();
}
let mockSongVolume = 100;
let mockLinkOutRoundId = CURRENT_ROUND_ID;
let mockIsCapturing = false;
let mockIsPlaybackBlocked = false;
let mockVisualizerStream: MediaStream | null = null;
let mockSessionUpdatedAt = 0;
let resyncHandler: (() => void) | undefined;
let mockConnectionState: "connected" | "disconnected" | "reconnecting" = "connected";

const TIMELINE = [
  { songId: 1, artist: "Natalie Imbruglia", title: "Torn", releaseYear: 1998, color: "89b4fa", position: 0 },
  { songId: 2, artist: "OutKast", title: "Hey Ya!", releaseYear: 2003, color: "a6e3a1", position: 1 },
];

const MID_GAME_SESSION = {
  id: 1,
  groupId: 2,
  currentRoundNumber: 3,
  djMode: "ROTATING",
  winConditionCardCount: 8,
  players: [
    { id: 7, userId: ACTIVE_USER_ID, displayName: "Alex", tokenCount: 0, totalArtistsGuessed: 0, totalTitlesGuessed: 0, turnOrder: 0, status: "ACTIVE", timeline: TIMELINE },
    { id: 8, userId: DJ_USER_ID, displayName: "Sam", tokenCount: 0, totalArtistsGuessed: 0, totalTitlesGuessed: 0, turnOrder: 1, status: "ACTIVE", timeline: [] },
    { id: 9, userId: SPECTATOR_USER_ID, displayName: "Jo", tokenCount: 2, totalArtistsGuessed: 0, totalTitlesGuessed: 0, turnOrder: 2, status: "ACTIVE", timeline: [] },
  ],
  currentRound: {
    id: 30,
    turnNumber: 7,
    roundNumber: 3,
    status: "AWAITING_PLACEMENT",
    activePlayerId: 7,
    djPlayerId: 8,
    bets: [],
  } as Record<string, unknown>,
};

type MockGameSession = Omit<typeof MID_GAME_SESSION, "currentRound"> & { currentRound: Record<string, unknown> | null; difficultyTier?: "EASY" | "MEDIUM" | "HARD" };

let mockSessionData: MockGameSession | null = MID_GAME_SESSION;
let mockSessionIsLoading = false;
let mockSessionError: unknown;
const refetchSession = vi.fn();
const NOT_FOUND_ERROR = { isAxiosError: true, response: { status: 404 } };
const FORBIDDEN_ERROR = { isAxiosError: true, response: { status: 403 } };
const SERVER_ERROR = { isAxiosError: true, response: { status: 500 } };
const TRANSIENT_ERROR = { isAxiosError: true, response: { status: 429 } };
let mockMembership: { id: number } | undefined = { id: 2 };
let mockMembershipIsLoading = false;
let mockCurrentUserId = ACTIVE_USER_ID;

function withRound(round: Record<string, unknown>): MockGameSession {
  return { ...MID_GAME_SESSION, currentRound: { ...MID_GAME_SESSION.currentRound, ...round } };
}

const guestRestoreState = vi.hoisted(() => ({ isRestoring: false }));
const useGroupRealtimeSpy = vi.hoisted(() => vi.fn());
const useGameSessionRealtimeSpy = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/use-guest-join", () => ({
  useGuestSessionRestore: () => ({ isRestoring: guestRestoreState.isRestoring }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: routerReplace, push: routerPush }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ setQueryData: vi.fn(), getQueryData: () => mockGuessState, invalidateQueries, removeQueries }),
}));

vi.mock("@/hooks/generated/game-session/game-session", () => ({
  useGetCurrentRoundLinkOut: (_sessionId: number, options: { query: { enabled: boolean } }) => ({
    data: options.query.enabled ? { roundId: mockLinkOutRoundId, watchUrl: WATCH_URL } : undefined,
    isLoading: false,
  }),
  useGetSession: () => ({
    data: mockSessionData,
    isLoading: mockSessionIsLoading,
    isError: !mockSessionData || mockSessionError !== undefined,
    error: mockSessionData ? mockSessionError : (mockSessionError ?? NOT_FOUND_ERROR),
    refetch: refetchSession,
    dataUpdatedAt: mockSessionUpdatedAt,
  }),
  useGetGuessState: () => ({ data: mockGuessState }),
  useLeaveSession: () => ({ mutate: leaveSessionMutate, isPending: false }),
  getGetSessionQueryKey: (sessionId: number) => [`/api/sessions/${sessionId}`],
  getGetGuessStateQueryKey: (sessionId: number) => [`/api/sessions/${sessionId}/guess-state`],
  getGetResultsQueryKey: (groupId: number) => [`/api/sessions/groups/${groupId}/results`],
  getGetCurrentRoundLinkOutQueryKey: (sessionId: number) => [`/api/sessions/${sessionId}/link-out`],
}));

vi.mock("@/hooks/generated/group-management/group-management", () => ({
  useRemoveMember: () => ({ mutate: removeMemberMutate, isPending: false }),
  useGetActiveMembership: () => ({ data: mockMembership, isLoading: mockMembershipIsLoading }),
  getGetActiveMembershipQueryKey: () => ["/api/groups/active"],
  getGetGroupQueryKey: (groupId: number) => [`/api/groups/${groupId}`],
  useLeaveGroup: () => ({ mutate: leaveGroupMutate, isPending: false }),
  useGetGroup: () => ({ data: { members: mockGroupMembers, tvMemberId: mockTvMemberId, playlists: [{ id: 5, name: "Midnight Radio", color: "cba6f7", songCount: 32, previewYoutubeIds: [] }] } }),
}));

vi.mock("@/hooks/generated/user-management/user-management", () => ({
  useGetCurrentUser: () => ({ data: { id: mockCurrentUserId } }),
}));

vi.mock("@/hooks/use-group-realtime", () => ({
  useGroupRealtime: (...args: unknown[]) => {
    useGroupRealtimeSpy(...args);
    return { connectionState: "connected", sendChat: vi.fn(() => true), unreadChatCount: mockUnreadChatCount, markChatRead };
  },
}));

vi.mock("@/hooks/use-song-mesh", () => ({
  useSongMesh: (options: Record<string, unknown>) => {
    useSongMeshSpy(options);
    return {
      isCapturing: mockIsCapturing,
      isPlaybackBlocked: mockIsPlaybackBlocked,
      resumePlayback,
      visualizerStream: mockVisualizerStream,
      isSignalConnected: true,
    };
  },
}));

vi.mock("@/hooks/use-session-audio-share", () => ({
  useSessionAudioShare: (options: Record<string, unknown>) => {
    useSessionAudioShareSpy(options);
    return {
      isCapturing: mockIsCapturing,
      level: 0,
      hasPassed: false,
      isSilent: false,
      shareErrorMessage: null,
      shareErrorKind: null,
      share: shareAudio,
      changeSharedScreen,
    };
  },
}));

vi.mock("@/hooks/use-audio-levels", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/use-audio-levels")>();
  return {
    ...actual,
    useAudioLevels: (stream: MediaStream | null) => {
      currentAudioLevels = useAudioLevelsSpy(stream) ?? [];
      return audioLevelsSource;
    },
  };
});

vi.mock("@/hooks/use-audio-devices", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/use-audio-devices")>();
  return {
    ...actual,
    useAudioDevices: () => ({ songVolume: mockSongVolume, setSongVolume }),
  };
});

vi.mock("@/lib/lock-in-sound", () => ({
  playLockInSound: vi.fn(),
}));

vi.mock("@/hooks/use-game-session-realtime", () => ({
  PLACEMENT_PREVIEW_EVENT: "PLACEMENT_PREVIEW",
  GUESS_CORRECT_EVENT: "GUESS_CORRECT",
  SONG_SKIPPED_EVENT: "SONG_SKIPPED",
  useGameSessionRealtime: (
    sessionIdArg: number,
    handler: (event: { type: string }) => void,
    onGuessResult: (result: MockGuessResult) => void,
    onSessionEnded: (ended: { groupId?: number }) => void,
    groupIdArg?: number,
    onActionError?: (error: { action?: string; message?: string }) => void,
    onResync?: () => void,
  ) => {
    useGameSessionRealtimeSpy(sessionIdArg, groupIdArg);
    roundEventHandler = handler;
    guessResultHandler = onGuessResult;
    sessionEndedHandler = onSessionEnded;
    actionErrorHandler = onActionError;
    resyncHandler = onResync;
    return {
      connectionState: mockConnectionState,
      placeCard,
      previewPlacement,
      placeBet,
      skipBetting,
      submitGuess,
      skipSong,
    };
  },
}));

vi.mock("@/components/group-chat-overlay", () => ({
  GroupChatOverlay: () => <aside aria-label="Chat" />,
}));

vi.mock("@/components/gameplay/game-pieces", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/gameplay/game-pieces")>();
  const { createElement } = await import("react");
  type MysteryCardProps = Parameters<typeof actual.MysteryCard>[0];
  return {
    ...actual,
    MysteryCard: ({ levelsSource, ...rest }: MysteryCardProps) => createElement(
      "div",
      { "data-audio-levels": levelsSource?.getLevels().join(",") ?? "" },
      createElement(actual.MysteryCard, { ...rest, levelsSource }),
    ),
  };
});

const TIMELINE_TRACK_BOUNDS = { left: 100, top: 200, width: 1000, height: 200, right: 1100, bottom: 400, x: 100, y: 200, toJSON: () => ({}) };

// jsdom reports no layout, so the card size sits at its minimum and the dragged card floats 0.7 card sizes above the pointer.
// The test window is 1024px wide, so cards have their tablet size.
const TEST_WINDOW_CARD_SIZE_PIXELS = 168;
const PHONE_CARD_SIZE_PIXELS = 132;
const DRAGGED_CARD_LIFT_PIXELS = TEST_WINDOW_CARD_SIZE_PIXELS * 0.7;
const POINTER_START = { clientX: 600, clientY: 350 };
const POINTER_MOVED = { clientX: 700, clientY: 400 };
const EXPECTED_START_Y = (POINTER_START.clientY - DRAGGED_CARD_LIFT_PIXELS - TIMELINE_TRACK_BOUNDS.top) / TIMELINE_TRACK_BOUNDS.height;
const EXPECTED_MOVED_X = (POINTER_MOVED.clientX - TIMELINE_TRACK_BOUNDS.left) / TIMELINE_TRACK_BOUNDS.width;
const EXPECTED_MOVED_Y = (POINTER_MOVED.clientY - DRAGGED_CARD_LIFT_PIXELS - TIMELINE_TRACK_BOUNDS.top) / TIMELINE_TRACK_BOUNDS.height;
const POSITION_PRECISION_DIGITS = 4;
const EMPTY_BOUNDS = { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) };
const FIRST_CARD_BOUNDS = { left: 200, top: 220, width: 100, height: 100, right: 300, bottom: 320, x: 200, y: 220, toJSON: () => ({}) };
const SECOND_CARD_BOUNDS = { left: 500, top: 220, width: 100, height: 100, right: 600, bottom: 320, x: 500, y: 220, toJSON: () => ({}) };
const IDLE_CARD_NAME = "Your card. Choose a timeline position.";
const PLACED_CARD_NAME = "Your card, placed but not locked. Drag it to move it";

function mockTimelineTrackBounds() {
  return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.matches("[data-timeline-track]")) return TIMELINE_TRACK_BOUNDS as DOMRect;
    return EMPTY_BOUNDS as DOMRect;
  });
}

// Card centers at 250 and 550, so a pointer at x=400 targets gap 1 and x=700 targets gap 2.
function mockTimelineGeometry() {
  return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.matches("[data-timeline-track]")) return TIMELINE_TRACK_BOUNDS as DOMRect;
    if (this.matches("[data-timeline-card]")) {
      const cards = Array.from(document.querySelectorAll("[data-timeline-card]"));
      const cardIndex = cards.indexOf(this);
      if (cardIndex === 0) return FIRST_CARD_BOUNDS as DOMRect;
      if (cardIndex === 1) return SECOND_CARD_BOUNDS as DOMRect;
    }
    return EMPTY_BOUNDS as DOMRect;
  });
}

const DEFAULT_WINDOW_SIZE = { width: window.innerWidth, height: window.innerHeight };
const PHONE_WINDOW_SIZE = { width: 390, height: 844 };
const COMPACT_WINDOW_SIZE = { width: 195, height: 422 };

function setWindowSize({ width, height }: { width: number; height: number }) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
}

afterEach(() => setWindowSize(DEFAULT_WINDOW_SIZE));

async function renderPage() {
  let view: ReturnType<typeof render> | undefined;
  await act(async () => {
    view = render(<GameSessionPage params={SESSION_PARAMS} />);
  });
  return view!;
}

describe("GameSessionPage", () => {
  beforeAll(() => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36");
  });

  beforeEach(() => {
    placeCard.mockClear();
    previewPlacement.mockClear();
    submitGuess.mockClear();
    skipBetting.mockClear();
    placeBet.mockReset();
    placeBet.mockReturnValue(true);
    skipSong.mockClear();
    mockConnectionState = "connected";
    mockSessionUpdatedAt = 0;
    shareAudio.mockClear();
    changeSharedScreen.mockClear();
    useSessionAudioShareSpy.mockClear();
    useSongMeshSpy.mockClear();
    resumePlayback.mockClear();
    setSongVolume.mockClear();
    useAudioLevelsSpy.mockClear();
    audioLevelsListeners.clear();
    currentAudioLevels = [];
    roundEventHandler = undefined;
    guessResultHandler = undefined;
    sessionEndedHandler = undefined;
    actionErrorHandler = undefined;
    mockGuessState = undefined;
    routerReplace.mockClear();
    routerPush.mockClear();
    refetchSession.mockClear();
    leaveSessionMutate.mockReset();
    leaveGroupMutate.mockReset();
    removeQueries.mockClear();
    invalidateQueries.mockClear();
    mockSessionData = MID_GAME_SESSION;
    mockSessionIsLoading = false;
    mockSessionError = undefined;
    mockMembership = { id: 2 };
    mockMembershipIsLoading = false;
    mockCurrentUserId = ACTIVE_USER_ID;
    mockSongVolume = 100;
    mockLinkOutRoundId = CURRENT_ROUND_ID;
    mockIsCapturing = false;
    mockIsPlaybackBlocked = false;
    mockVisualizerStream = null;
    mockUnreadChatCount = 0;
    mockGroupMembers = [];
    mockTvMemberId = undefined;
    markChatRead.mockClear();
    window.sessionStorage.clear();
  });

  it("keeps the phone awake during a game", async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const request = vi.fn().mockResolvedValue({ released: false, release });
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request } });
    try {
      await renderPage();
      await waitFor(() => expect(request).toHaveBeenCalledWith("screen"));
    } finally {
      cleanup();
      Reflect.deleteProperty(navigator, "wakeLock");
    }
    await waitFor(() => expect(release).toHaveBeenCalled());
  });

  it("shows the round and the turn status without the playlist in the header", async () => {
    await renderPage();

    expect(screen.getByRole("heading", { name: "Round 3" })).toBeVisible();
    expect(screen.getByText("Your turn")).toBeVisible();
    expect(screen.queryByText("Midnight Radio")).toBeNull();
    expect(screen.queryByText("32 songs")).toBeNull();
  });

  it("labels the large timeline as the viewer's own on their turn and shows no strip", async () => {
    await renderPage();

    expect(document.querySelector("[data-timeline-owner]")).toHaveTextContent("Your timeline");
    expect(screen.queryByRole("region", { name: "Your timeline" })).toBeNull();
  });

  it("shows a viewer their own cards under another player's timeline", async () => {
    mockCurrentUserId = SPECTATOR_USER_ID;
    const ownTimeline = [{ songId: 3, artist: "Blondie", title: "Atomic", releaseYear: 1979, color: "f5c2e7", position: 0 }];
    mockSessionData = { ...MID_GAME_SESSION, players: MID_GAME_SESSION.players.map((player) => (player.userId === SPECTATOR_USER_ID ? { ...player, timeline: ownTimeline } : player)) };

    await renderPage();

    expect(document.querySelector("[data-timeline-owner]")).toHaveTextContent("Alex's timeline");
    const strip = screen.getByRole("region", { name: "Your timeline" });
    expect(within(strip).getByText("1979")).toBeVisible();
    expect(within(strip).getByText("1/8")).toBeVisible();
  });

  it.each([["the DJ", DJ_USER_ID], ["someone outside the game", 99]])("shows no strip to %s", async (_viewer, userId) => {
    mockCurrentUserId = userId;

    await renderPage();

    expect(screen.queryByRole("region", { name: "Your timeline" })).toBeNull();
  });

  it("announces the phase in the status region", async () => {
    await renderPage();

    expect(screen.getAllByRole("status").some((region) => region.textContent === "Place your card. Target: 8 cards. Everyone finishes the round.")).toBe(true);
  });

  it("counts the turn timer down while the card is being placed", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mockSessionData = { ...MID_GAME_SESSION, currentRound: { ...MID_GAME_SESSION.currentRound, placementEndsAt: new Date(Date.now() + 90_500).toISOString() } };
      await renderPage();
      expect(screen.getByText("1:31")).toBeVisible();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(3_000);
      });

      expect(screen.getByText("1:28")).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders timeline cards with their artist, year, and title", async () => {
    await renderPage();

    expect(screen.getByText("Natalie Imbruglia")).toBeVisible();
    expect(screen.getByText("1998")).toBeVisible();
    expect(screen.getByText("Torn")).toBeVisible();
  });

  it("places the card with the keyboard, previews the gap, and locks it in", async () => {
    await renderPage();

    fireEvent.keyDown(screen.getByRole("button", { name: "Your card. Choose a timeline position." }), { key: "Enter" });
    expect(await screen.findByRole("button", { name: "Lock in answer" })).toBeVisible();
    expect(screen.getByText("Your turn")).toBeVisible();

    fireEvent.keyDown(screen.getByRole("button", { name: PLACED_CARD_NAME }), { key: "ArrowLeft" });
    await waitFor(() => expect(previewPlacement).toHaveBeenLastCalledWith({ position: 1, phase: "DROPPED" }));

    fireEvent.click(screen.getByRole("button", { name: "Lock in answer" }));
    expect(placeCard).toHaveBeenCalledWith(1);
  });

  it("drops the card on a gap without locking it and waits for Lock in", async () => {
    const rectSpy = mockTimelineGeometry();
    try {
      await renderPage();

      fireEvent.pointerDown(screen.getByRole("button", { name: IDLE_CARD_NAME }), { clientX: 400, clientY: 350 });
      fireEvent.pointerMove(window, { clientX: 400, clientY: 350 });
      fireEvent.pointerUp(window, { clientX: 400, clientY: 350 });

      expect(await screen.findByRole("button", { name: "Lock in answer" })).toBeVisible();
      expect(placeCard).not.toHaveBeenCalled();
      expect(screen.getByText("Your turn")).toBeVisible();
      expect(screen.getByRole("status")).toHaveTextContent("Placed between Torn (1998) and Hey Ya! (2003). You can still drag it to a different spot.");
      expect(screen.getByRole("region", { name: "Game stage" }).textContent).not.toContain("Placed between");
      expect(screen.getByRole("button", { name: PLACED_CARD_NAME })).toBeVisible();
      await waitFor(() => expect(previewPlacement).toHaveBeenLastCalledWith({ position: 1, phase: "DROPPED" }));

      fireEvent.click(screen.getByRole("button", { name: "Lock in answer" }));
      expect(placeCard).toHaveBeenCalledWith(1);
    } finally {
      rectSpy.mockRestore();
    }
  });

  it("drags a placed card to another gap and keeps it there after releasing away from the timeline", async () => {
    const rectSpy = mockTimelineGeometry();
    try {
      await renderPage();

      fireEvent.keyDown(screen.getByRole("button", { name: IDLE_CARD_NAME }), { key: "Enter" });
      const placedCard = await screen.findByRole("button", { name: PLACED_CARD_NAME });
      fireEvent.pointerDown(placedCard, { clientX: 700, clientY: 350 });
      fireEvent.pointerMove(window, { clientX: 400, clientY: 350 });
      fireEvent.pointerUp(window, { clientX: 400, clientY: 350 });
      await waitFor(() => expect(previewPlacement).toHaveBeenLastCalledWith({ position: 1, phase: "DROPPED" }));

      fireEvent.pointerDown(screen.getByRole("button", { name: PLACED_CARD_NAME }), { clientX: 400, clientY: 350 });
      fireEvent.pointerMove(window, { clientX: -50, clientY: -100 });
      fireEvent.pointerUp(window, { clientX: -50, clientY: -100 });
      expect(await screen.findByRole("button", { name: PLACED_CARD_NAME })).toBeVisible();
      expect(screen.getByText("Your turn")).toBeVisible();

      fireEvent.click(screen.getByRole("button", { name: "Lock in answer" }));
      expect(placeCard).toHaveBeenCalledWith(1);
    } finally {
      rectSpy.mockRestore();
    }
  });

  it("returns a dragged card from the hand when the release misses the timeline", async () => {
    const rectSpy = mockTimelineGeometry();
    try {
      await renderPage();

      fireEvent.pointerDown(screen.getByRole("button", { name: IDLE_CARD_NAME }), { clientX: 400, clientY: 350 });
      fireEvent.pointerMove(window, { clientX: -50, clientY: -100 });
      fireEvent.pointerUp(window, { clientX: -50, clientY: -100 });

      expect(screen.getByRole("button", { name: IDLE_CARD_NAME })).toBeVisible();
      expect(screen.queryByRole("button", { name: "Lock in answer" })).toBeNull();
      expect(placeCard).not.toHaveBeenCalled();
    } finally {
      rectSpy.mockRestore();
    }
  });

  it("returns the placed card to the hand with Escape and focuses the hand card", async () => {
    await renderPage();

    fireEvent.keyDown(screen.getByRole("button", { name: IDLE_CARD_NAME }), { key: "Enter" });
    const placedCard = await screen.findByRole("button", { name: PLACED_CARD_NAME });
    placedCard.focus();
    fireEvent.keyDown(placedCard, { key: "Escape" });

    expect(screen.queryByRole("button", { name: "Lock in answer" })).toBeNull();
    expect(placeCard).not.toHaveBeenCalled();
    const handCard = screen.getByRole("button", { name: IDLE_CARD_NAME });
    expect(handCard).toBeVisible();
    await waitFor(() => expect(document.activeElement).toBe(handCard));
  });

  it("cancels a placement drag with Escape without dropping the card", async () => {
    await renderPage();

    fireEvent.pointerDown(screen.getByRole("button", { name: IDLE_CARD_NAME }), POINTER_START);
    fireEvent.pointerMove(window, POINTER_MOVED);
    expect(document.querySelector("[data-dragged-placement-card]")).not.toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });

    expect(document.querySelector("[data-dragged-placement-card]")).toBeNull();
    expect(screen.queryByRole("button", { name: "Lock in answer" })).toBeNull();
    expect(screen.getByRole("button", { name: IDLE_CARD_NAME })).toBeVisible();
    expect(placeCard).not.toHaveBeenCalled();
  });

  it("ends a placement drag when the time to place runs out", async () => {
    const { rerender } = await renderPage();
    fireEvent.pointerDown(screen.getByRole("button", { name: IDLE_CARD_NAME }), POINTER_START);
    fireEvent.pointerMove(window, POINTER_MOVED);
    expect(document.querySelector("[data-dragged-placement-card]")).not.toBeNull();

    mockSessionData = withRound({ status: "COUNTDOWN", placedPosition: 1, countdownEndsAt: new Date(Date.now() + 3_000).toISOString() });
    await act(async () => rerender(<GameSessionPage params={SESSION_PARAMS} />));

    expect(document.querySelector("[data-dragged-placement-card]")).toBeNull();
  });

  it("places the card by clicking a gap and moves focus to the placed card", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Place your card between Torn (1998) and Hey Ya! (2003)" }));

    expect(await screen.findByRole("button", { name: "Lock in answer" })).toBeVisible();
    expect(placeCard).not.toHaveBeenCalled();
    await waitFor(() => expect(previewPlacement).toHaveBeenLastCalledWith({ position: 1, phase: "DROPPED" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: PLACED_CARD_NAME })));
  });

  it("moves the dragged card with a GPU transform without a render for each pointer move", async () => {
    const renderCount = { current: 0 };
    await act(async () => {
      render(
        <Profiler id="session-page-drag" onRender={() => { renderCount.current += 1; }}>
          <GameSessionPage params={SESSION_PARAMS} />
        </Profiler>,
      );
    });
    fireEvent.pointerDown(screen.getByRole("button", { name: IDLE_CARD_NAME }), { clientX: 600, clientY: 350 });
    const ghost = document.querySelector<HTMLElement>("[data-dragged-placement-card]");
    expect(ghost).not.toBeNull();
    renderCount.current = 0;

    fireEvent.pointerMove(window, { clientX: 680, clientY: 390 });

    expect(ghost?.style.transform).toContain("680px");
    expect(ghost?.style.transform).toContain("390px");
    expect(renderCount.current).toBe(0);
  });

  it("stops neighbor sway and placed wobble when the user prefers reduced motion", async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    const rectSpy = mockTimelineGeometry();
    try {
      await renderPage();

      fireEvent.pointerDown(screen.getByRole("button", { name: IDLE_CARD_NAME }), { clientX: 400, clientY: 350 });
      fireEvent.pointerMove(window, { clientX: 400, clientY: 350 });
      expect(document.querySelector(".gameplay-sway")).toBeNull();

      fireEvent.pointerUp(window, { clientX: 400, clientY: 350 });
      expect(await screen.findByRole("button", { name: PLACED_CARD_NAME })).toBeVisible();
      expect(document.querySelector(".gameplay-placed-card")).not.toBeNull();
      expect(document.querySelector(".gameplay-placed-wobble")).toBeNull();
    } finally {
      rectSpy.mockRestore();
      window.matchMedia = originalMatchMedia;
    }
  });

  it("publishes the dragged card position as fractions of the timeline box", async () => {
    const rectSpy = mockTimelineTrackBounds();
    try {
      await renderPage();

      fireEvent.pointerDown(screen.getByRole("button", { name: "Your card. Choose a timeline position." }), POINTER_START);
      expect(previewPlacement).toHaveBeenCalledWith({ position: null, x: 0.5, y: expect.closeTo(EXPECTED_START_Y, POSITION_PRECISION_DIGITS), phase: "DRAGGING" });

      fireEvent.pointerMove(window, POINTER_MOVED);
      await waitFor(() => expect(previewPlacement).toHaveBeenLastCalledWith(expect.objectContaining({ x: expect.closeTo(EXPECTED_MOVED_X, POSITION_PRECISION_DIGITS), y: expect.closeTo(EXPECTED_MOVED_Y, POSITION_PRECISION_DIGITS), phase: "DRAGGING" })));
    } finally {
      rectSpy.mockRestore();
    }
  });

  it("clears a placement drag when the pointer is cancelled instead of dropping the card", async () => {
    const rectSpy = mockTimelineTrackBounds();
    try {
      await renderPage();

      fireEvent.pointerDown(screen.getByRole("button", { name: "Your card. Choose a timeline position." }), POINTER_START);
      fireEvent.pointerMove(window, POINTER_MOVED);
      fireEvent.pointerCancel(window, POINTER_MOVED);

      expect(screen.queryByRole("button", { name: "Lock in answer" })).toBeNull();
      expect(screen.getByText("Your turn")).toBeVisible();
      expect(await screen.findByRole("button", { name: "Your card. Choose a timeline position." })).toBeVisible();
    } finally {
      rectSpy.mockRestore();
    }
  });

  it("does not place a bet when the pointer is cancelled", async () => {
    mockSessionData = withRound({ status: "BETTING", placedPosition: 1, bettingWindowEndsAt: new Date(Date.now() + BETTING_WINDOW_REMAINING_MILLISECONDS).toISOString() });
    mockCurrentUserId = SPECTATOR_USER_ID;
    const rectSpy = mockTimelineTrackBounds();
    try {
      await renderPage();
      const tokenDragArea = screen.getByTitle("Drag a token onto the timeline to bet");
      fireEvent.pointerDown(tokenDragArea, { clientX: 300, clientY: 300 });
      fireEvent.pointerMove(window, { clientX: 300, clientY: 300 });
      fireEvent.pointerCancel(window, { clientX: 300, clientY: 300 });

      expect(placeBet).not.toHaveBeenCalled();
      await waitFor(() => expect(previewPlacement).not.toHaveBeenLastCalledWith(expect.objectContaining({ phase: "DROPPED" })));
    } finally {
      rectSpy.mockRestore();
    }
  });

  it("ends a bet drag when the betting time runs out", async () => {
    mockSessionData = withRound({ status: "BETTING", placedPosition: 1, bettingWindowEndsAt: new Date(Date.now() + BETTING_WINDOW_REMAINING_MILLISECONDS).toISOString() });
    mockCurrentUserId = SPECTATOR_USER_ID;
    const rectSpy = mockTimelineTrackBounds();
    try {
      const { rerender } = await renderPage();
      fireEvent.pointerDown(screen.getByTitle("Drag a token onto the timeline to bet"), { clientX: 300, clientY: 300 });
      expect(document.querySelector("[data-dragged-token]")).not.toBeNull();

      mockSessionData = withRound({ status: "REVEALED", placedPosition: 1 });
      await act(async () => rerender(<GameSessionPage params={SESSION_PARAMS} />));

      expect(document.querySelector("[data-dragged-token]")).toBeNull();
    } finally {
      rectSpy.mockRestore();
    }
  });

  it("keeps focus on the dropped card through repeated arrow key moves", async () => {
    await renderPage();

    fireEvent.keyDown(screen.getByRole("button", { name: "Your card. Choose a timeline position." }), { key: "Enter" });
    expect(await screen.findByRole("button", { name: "Lock in answer" })).toBeVisible();
    const droppedCard = screen.getByRole("button", { name: PLACED_CARD_NAME });
    expect(document.activeElement).toBe(droppedCard);

    fireEvent.keyDown(droppedCard, { key: "ArrowLeft" });
    await waitFor(() => expect(previewPlacement).toHaveBeenLastCalledWith({ position: 1, phase: "DROPPED" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: PLACED_CARD_NAME }));

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowLeft" });
    await waitFor(() => expect(previewPlacement).toHaveBeenLastCalledWith({ position: 0, phase: "DROPPED" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: PLACED_CARD_NAME }));

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowRight" });
    await waitFor(() => expect(previewPlacement).toHaveBeenLastCalledWith({ position: 1, phase: "DROPPED" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: PLACED_CARD_NAME }));
  });

  it("scrolls the timeline while a dragged finger rests at the edge", async () => {
    const rectSpy = mockTimelineTrackBounds();
    const frameCallbacks: FrameRequestCallback[] = [];
    const requestFrameSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frameCallbacks.push(callback);
      return frameCallbacks.length;
    });
    const cancelFrameSpy = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    const scrollBySpy = vi.fn();
    const originalScrollBy = HTMLElement.prototype.scrollBy;
    HTMLElement.prototype.scrollBy = scrollBySpy;
    try {
      await renderPage();
      fireEvent.pointerDown(screen.getByRole("button", { name: "Your card. Choose a timeline position." }), POINTER_START);
      fireEvent.pointerMove(window, { clientX: 1090, clientY: 300 });

      const runNextFrames = () => {
        const callbacks = frameCallbacks.splice(0);
        act(() => callbacks.forEach((callback) => callback(0)));
      };
      runNextFrames();
      expect(scrollBySpy).toHaveBeenCalledWith({ left: 14 });
      runNextFrames();
      expect(scrollBySpy).toHaveBeenCalledTimes(2);
    } finally {
      HTMLElement.prototype.scrollBy = originalScrollBy;
      requestFrameSpy.mockRestore();
      cancelFrameSpy.mockRestore();
      rectSpy.mockRestore();
    }
  });

  it("keeps the guess fields next to the lock-in button once the card is dropped", async () => {
    await renderPage();

    fireEvent.keyDown(screen.getByRole("button", { name: "Your card. Choose a timeline position." }), { key: "Enter" });

    expect(await screen.findByRole("button", { name: "Lock in answer" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Guess the artist" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Guess the title" })).toBeVisible();
  });

  it("shows the turn banner for the active player when a round starts", async () => {
    await renderPage();

    act(() => {
      roundEventHandler?.({ type: "ROUND_STARTED" });
    });

    expect(screen.getByRole("status")).toHaveTextContent("Your turn: get ready");
    expect(screen.getByRole("status")).toHaveTextContent("Round 3");
  });

  it.each(["Guess the artist", "Guess the title"])("turns off autocorrect in the field %s", async (name) => {
    await renderPage();

    const field = screen.getByRole("textbox", { name });
    expect(field).toHaveAttribute("autocorrect", "off");
    expect(field).toHaveAttribute("spellcheck", "false");
    expect(field).toHaveAttribute("enterkeyhint", "send");
  });

  it("submits the artist and the title separately with feedback", async () => {
    await renderPage();

    fireEvent.change(screen.getByRole("textbox", { name: "Guess the artist" }), { target: { value: "Beatles" } });
    fireEvent.click(screen.getByRole("button", { name: "Send artist guess" }));
    expect(submitGuess).toHaveBeenLastCalledWith("Beatles", "");

    fireEvent.change(screen.getByRole("textbox", { name: "Guess the title" }), { target: { value: "Yesterday" } });
    fireEvent.click(screen.getByRole("button", { name: "Send title guess" }));
    expect(submitGuess).toHaveBeenLastCalledWith("", "Yesterday");
    expect(screen.getByRole("status")).toHaveTextContent("Checking your guess…");
  });

  it("animates a new token award once without animating a partial correct guess", async () => {
    await renderPage();
    const view = { container: document.body };
    await screen.findByText("Your turn");
    const RESULT_ROUND_ID = 30;
    act(() => guessResultHandler?.({ roundId: RESULT_ROUND_ID, artistCorrect: true, state: { roundId: RESULT_ROUND_ID, tokenEarned: false } }));
    expect(view.container.querySelector(".token-earned-drop")).toBeNull();
    act(() => guessResultHandler?.({ roundId: RESULT_ROUND_ID, titleCorrect: true, tokenAwarded: true, state: { roundId: RESULT_ROUND_ID, tokenEarned: true } }));
    const earnedCoin = view.container.querySelector(".token-earned-drop");
    expect(earnedCoin).not.toBeNull();
    act(() => guessResultHandler?.({ roundId: RESULT_ROUND_ID, titleCorrect: true, tokenAwarded: true, state: { roundId: RESULT_ROUND_ID, tokenEarned: true } }));
    expect(view.container.querySelector(".token-earned-drop")).toBe(earnedCoin);
    act(() => guessResultHandler?.({ roundId: RESULT_ROUND_ID, artistCorrect: false, titleCorrect: false }));
    expect(view.container.querySelector(".incorrect-guess-feedback")).not.toBeNull();
  });

  it("tells the guesser how their artist guess went", async () => {
    await renderPage();

    fireEvent.change(screen.getByRole("textbox", { name: "Guess the artist" }), { target: { value: "Queen" } });
    fireEvent.click(screen.getByRole("button", { name: "Send artist guess" }));
    act(() => {
      guessResultHandler?.({ roundId: 30, artistCorrect: true, titleCorrect: false, state: { roundId: 30, artistCount: 2, correctArtistCount: 1 } });
    });
    expect(screen.getByRole("status")).toHaveTextContent("You got an artist. 1 more credited.");

    fireEvent.change(screen.getByRole("textbox", { name: "Guess the artist" }), { target: { value: "Freddie" } });
    fireEvent.click(screen.getByRole("button", { name: "Send artist guess" }));
    act(() => {
      guessResultHandler?.({ roundId: 30, artistCorrect: false, titleCorrect: false, state: { roundId: 30, artistCount: 2, correctArtistCount: 1, artistGuessingClosed: true } });
    });
    expect(screen.getByRole("status")).toHaveTextContent("Wrong artist. No more artist guesses this round.");
  });

  it("disables the guess fields whose guessing is closed for the round", async () => {
    mockGuessState = { roundId: 30, artistCount: 1, correctArtistCount: 0, artistGuessingClosed: true, titleGuessed: true, titleCorrect: true };
    await renderPage();

    expect(screen.getByRole("textbox", { name: "Guess the artist" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Guess the title" })).toBeDisabled();
    expect(screen.getByPlaceholderText("Title guessed")).toBeVisible();
  });

  it("opens the TV screen on the device chosen as the TV", async () => {
    mockTvMemberId = 50;
    mockGroupMembers = [{ id: 50, userId: mockCurrentUserId, displayName: "Living room" }];
    await renderPage();

    expect(routerReplace).toHaveBeenCalledWith("/sessions/1/tv");
  });

  it("moves to the results screen with the group id when the game ends", async () => {
    await renderPage();

    act(() => {
      sessionEndedHandler?.({ groupId: 2 });
    });

    expect(routerReplace).toHaveBeenCalledWith("/sessions/1/results?group=2");
  });

  it("goes back to the lobby when an ended session was abandoned", async () => {
    await renderPage();

    act(() => {
      sessionEndedHandler?.({});
    });

    expect(routerReplace).toHaveBeenCalledWith("/groups/2");
  });

  it("stays on the way to the lobby when an abandoned session then becomes missing", async () => {
    let view: ReturnType<typeof render> | undefined;
    await act(async () => {
      view = render(<GameSessionPage params={SESSION_PARAMS} />);
    });

    act(() => {
      sessionEndedHandler?.({});
    });
    mockSessionError = NOT_FOUND_ERROR;
    await act(async () => {
      view?.rerender(<GameSessionPage params={SESSION_PARAMS} />);
    });

    expect(routerReplace).toHaveBeenCalledTimes(1);
    expect(routerReplace).toHaveBeenCalledWith("/groups/2");
  });

  it("keeps the game on screen when a background refetch fails with a transient error", async () => {
    mockSessionError = TRANSIENT_ERROR;
    await renderPage();

    expect(screen.getByRole("heading", { name: "Round 3" })).toBeVisible();
    expect(screen.queryByText("This game has ended.")).toBeNull();
    expect(routerReplace).not.toHaveBeenCalled();
  });

  it("shows an access error when a background refetch answers forbidden with cached data", async () => {
    mockSessionError = FORBIDDEN_ERROR;
    await renderPage();

    expect(screen.getByText("You no longer have access to this game.")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Round 3" })).toBeNull();
  });

  it("shows a load error instead of the ended screen on a first load 500", async () => {
    mockSessionData = null;
    mockSessionError = SERVER_ERROR;
    await renderPage();

    expect(screen.getByText("Couldn't load this game. Try again.")).toBeVisible();
    expect(screen.queryByText("This game has ended.")).toBeNull();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  it("shows a load error instead of the ended screen on a first load 429", async () => {
    mockSessionData = null;
    mockSessionError = TRANSIENT_ERROR;
    await renderPage();

    expect(screen.getByText("Couldn't load this game. Try again.")).toBeVisible();
    expect(screen.queryByText("This game has ended.")).toBeNull();
  });

  it("sends the player to the results when the session answers not found with stale data", async () => {
    mockSessionError = NOT_FOUND_ERROR;
    await renderPage();

    expect(routerReplace).toHaveBeenCalledWith("/sessions/1/results?group=2");
  });

  it("sends the player to the results when the session is completed", async () => {
    mockSessionData = { ...MID_GAME_SESSION, status: "COMPLETED" } as MockGameSession;
    await renderPage();

    expect(routerReplace).toHaveBeenCalledWith("/sessions/1/results?group=2");
  });

  it("clears half-typed guesses when the round changes", async () => {
    let view: ReturnType<typeof render> | undefined;
    await act(async () => {
      view = render(<GameSessionPage params={SESSION_PARAMS} />);
    });
    const artistInput = screen.getByLabelText("Guess the artist");
    const titleInput = screen.getByLabelText("Guess the title");
    fireEvent.change(artistInput, { target: { value: "Dua" } });
    fireEvent.change(titleInput, { target: { value: "Lev" } });
    expect(artistInput).toHaveValue("Dua");

    mockSessionData = withRound({ id: 31, roundNumber: 4 });
    await act(async () => {
      view?.rerender(<GameSessionPage params={SESSION_PARAMS} />);
    });

    expect(screen.getByLabelText("Guess the artist")).toHaveValue("");
    expect(screen.getByLabelText("Guess the title")).toHaveValue("");
  });

  it("shows the ended screen instead of an earlier group's results for a missing session", async () => {
    mockSessionData = null;
    await renderPage();

    expect(routerReplace).not.toHaveBeenCalled();
    expect(screen.getByText("This game has ended.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to lobby" })).toHaveAttribute("href", "/groups/2");
  });

  it("shows the ended screen when a purged session has no group to return to", async () => {
    mockSessionData = null;
    mockMembership = undefined;
    await renderPage();

    expect(screen.getByText("This game has ended.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to Play" })).toHaveAttribute("href", "/play");
    expect(routerReplace).not.toHaveBeenCalled();
  });

  it("announces another player's correct guess without the answer", async () => {
    await renderPage();

    act(() => {
      roundEventHandler?.({ type: "GUESS_CORRECT", payload: { roundId: 30, playerId: 9, displayName: "Jo", artistGuessed: true, titleGuessed: false } });
    });

    expect(screen.getByRole("status")).toHaveTextContent("Jo guessed the artist");
  });

  it("doesn't announce the viewer's own correct guess as a toast", async () => {
    await renderPage();

    act(() => {
      roundEventHandler?.({ type: "GUESS_CORRECT", payload: { roundId: 30, playerId: 7, displayName: "Alex", artistGuessed: true, titleGuessed: true } });
    });

    expect(screen.queryByText("Alex guessed the artist and the title")).toBeNull();
  });

  it("never asks the DJ to share on their turn, the share from the audio check is reused", async () => {
    mockCurrentUserId = DJ_USER_ID;
    await renderPage();

    expect(screen.queryByText("Levitating")).toBeNull();
    expect(screen.getByText("You're the DJ")).toBeVisible();
    expect(screen.queryByPlaceholderText("Artist")).toBeNull();
    expect(screen.queryByRole("button", { name: /Share your audio/ })).toBeNull();
    expect(await screen.findByRole("link", { name: "Open on YouTube to play" })).toHaveAttribute("href", WATCH_URL);
  });

  it("hides audio share warnings and pauses in room mode", async () => {
    mockCurrentUserId = ACTIVE_USER_ID;
    mockSessionData = { ...MID_GAME_SESSION, playMode: "ROOM", pausedAt: "2026-10-30T12:00:00Z", audioRequiredPlayerIds: [7, 8, 9], pausedForPlayerIds: [8] } as MockGameSession;
    const userAgent = vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1");
    try {
      await renderPage();

      expect(screen.queryByText(/can't share the song's audio/)).toBeNull();
      expect(screen.queryByText("You're the DJ")).toBeNull();
      expect(screen.queryByText("First DJ")).toBeNull();
      expect(screen.queryByRole("dialog", { name: /Game paused|Share your audio again/ })).toBeNull();
      expect(useSessionAudioShareSpy).toHaveBeenLastCalledWith(expect.objectContaining({ isPausedForCurrentPlayer: false }));
      expect(useSongMeshSpy).toHaveBeenLastCalledWith(expect.objectContaining({ isRoomMode: true, isSongPaused: false }));
    } finally {
      userAgent.mockRestore();
    }
  });

  it("pauses the game for everyone and names the DJ whose share stopped", async () => {
    mockSessionData = { ...MID_GAME_SESSION, pausedAt: "2026-10-30T12:00:00Z", audioRequiredPlayerIds: [7, 8, 9], pausedForPlayerIds: [8] } as MockGameSession;
    mockCurrentUserId = SPECTATOR_USER_ID;
    await renderPage();

    const pause = screen.getByRole("dialog", { name: "Game paused" });
    expect(pause).toHaveTextContent("Sam stopped sharing, waiting for them to share again");
    expect(within(pause).queryByRole("button", { name: /Share your audio/ })).toBeNull();
  });

  it("gives the player whose share stopped an inline re-share and re-test", async () => {
    mockSessionData = { ...MID_GAME_SESSION, pausedAt: "2026-10-30T12:00:00Z", audioRequiredPlayerIds: [7, 8, 9], pausedForPlayerIds: [8] } as MockGameSession;
    mockCurrentUserId = DJ_USER_ID;
    await renderPage();

    const pause = screen.getByRole("dialog", { name: "Share your audio again" });
    fireEvent.click(within(pause).getByRole("button", { name: "Share your audio" }));

    expect(shareAudio).toHaveBeenCalledOnce();
    expect(useSessionAudioShareSpy).toHaveBeenLastCalledWith(expect.objectContaining({ isPausedForCurrentPlayer: true, isRequiredSharer: true }));
  });

  it("shows no pause while the game runs", async () => {
    await renderPage();

    expect(screen.queryByRole("dialog", { name: "Game paused" })).toBeNull();
    expect(useSessionAudioShareSpy).toHaveBeenLastCalledWith(expect.objectContaining({ isPausedForCurrentPlayer: false }));
  });

  it("shows the DJ a real YouTube link that opens in a new tab once the audio is shared", async () => {
    mockCurrentUserId = DJ_USER_ID;
    mockIsCapturing = true;
    await renderPage();

    const link = await screen.findByRole("link", { name: "Open on YouTube to play" });
    expect(link).toHaveAttribute("href", WATCH_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.getByText("Sharing your audio with the group")).toBeVisible();
  });

  it("shows the room DJ the link-out and the out-loud prompt without an audio share", async () => {
    mockCurrentUserId = DJ_USER_ID;
    mockSessionData = { ...MID_GAME_SESSION, playMode: "ROOM" } as MockGameSession;
    await renderPage();

    expect(screen.getByText("You're the DJ")).toBeVisible();
    const link = await screen.findByRole("link", { name: "Open on YouTube to play" });
    expect(link).toHaveAttribute("href", WATCH_URL);
    const musicLink = screen.getByRole("link", { name: "Open in YouTube Music" });
    expect(musicLink).toHaveAttribute("href", "https://music.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(screen.getByText("Play it out loud for the room.")).toBeVisible();
    expect(screen.getByText("You're the DJ. You don't place cards or bet.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Song volume" })).toBeNull();
    expect(screen.queryByLabelText(/Your tokens/)).toBeNull();
    expect(screen.queryByText("Sharing your audio with the group")).toBeNull();
    expect(screen.queryByText(/can't share the song's audio/)).toBeNull();
  });

  it("hides the song volume control for a room player while keeping tokens", async () => {
    mockCurrentUserId = ACTIVE_USER_ID;
    mockSessionData = { ...MID_GAME_SESSION, playMode: "ROOM" } as MockGameSession;
    await renderPage();

    expect(screen.queryByRole("button", { name: "Song volume" })).toBeNull();
    expect(screen.getByLabelText(/Your tokens/)).toBeVisible();
  });

  it("offers the listening sound bars to a room player and not to the DJ or in remote mode", async () => {
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn() } });
    const soundButton = { name: "Move the bars with the music" };
    mockCurrentUserId = ACTIVE_USER_ID;
    mockSessionData = { ...MID_GAME_SESSION, playMode: "ROOM" } as MockGameSession;
    await renderPage();
    expect(screen.getByRole("button", soundButton)).toBeVisible();

    cleanup();
    mockCurrentUserId = DJ_USER_ID;
    await renderPage();
    expect(screen.queryByRole("button", soundButton)).toBeNull();

    cleanup();
    mockCurrentUserId = ACTIVE_USER_ID;
    mockSessionData = { ...MID_GAME_SESSION, playMode: "REMOTE" } as MockGameSession;
    await renderPage();
    expect(screen.queryByRole("button", soundButton)).toBeNull();
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: undefined });
  });

  it("lets no game text be selected, but keeps the text fields editable", async () => {
    await renderPage();
    const gameScreen = screen.getByRole("main");
    expect(gameScreen).toHaveClass("select-none", "[&_input]:select-text");
  });

  it("keeps the song volume control in remote mode", async () => {
    mockCurrentUserId = ACTIVE_USER_ID;
    mockSessionData = { ...MID_GAME_SESSION, playMode: "REMOTE" } as MockGameSession;
    await renderPage();

    expect(screen.getByRole("button", { name: "Song volume" })).toBeVisible();
  });

  it("shows the DJ no song from an earlier round while the link-out for this round loads", async () => {
    mockCurrentUserId = DJ_USER_ID;
    mockIsCapturing = true;
    mockLinkOutRoundId = EARLIER_ROUND_ID;
    await renderPage();

    expect(screen.queryByRole("link", { name: "Open on YouTube to play" })).toBeNull();
    expect(screen.queryByText("Levitating")).toBeNull();
  });

  it("keeps every card of the timeline while a correct placement waits for the scored timeline", async () => {
    mockSessionData = withRound({
      status: "SCORED",
      placedPosition: 1,
      placementCorrect: true,
      revealedArtist: "Dua Lipa",
      revealedTitle: "Levitating",
      revealedYear: 2020,
      revealedColor: "74c7ec",
      nextRoundStartsAt: new Date(Date.now() + REVEAL_HOLD_REMAINING_MILLISECONDS).toISOString(),
    });
    await renderPage();

    expect(screen.getByText("Torn")).toBeVisible();
    expect(screen.getByText("Hey Ya!")).toBeVisible();
    expect(screen.getAllByText("Levitating")).toHaveLength(1);
  });

  it("shows the scored card once, in its revealed slot, when the timeline already holds it", async () => {
    const [firstCard, secondCard] = TIMELINE;
    const scoredCard = { songId: 3, artist: "Dua Lipa", title: "Levitating", releaseYear: 2020, color: "74c7ec", position: 2 };
    const session = withRound({
      status: "SCORED",
      placedPosition: 2,
      placementCorrect: true,
      revealedArtist: "Dua Lipa",
      revealedTitle: "Levitating",
      revealedYear: 2020,
      revealedColor: "74c7ec",
      nextRoundStartsAt: new Date(Date.now() + REVEAL_HOLD_REMAINING_MILLISECONDS).toISOString(),
    });
    mockSessionData = { ...session, players: session.players.map((player) => (player.id === 7 ? { ...player, timeline: [firstCard, secondCard, scoredCard] } : player)) };
    await renderPage();

    expect(screen.getByText("Torn")).toBeVisible();
    expect(screen.getByText("Hey Ya!")).toBeVisible();
    expect(screen.getAllByText("Levitating")).toHaveLength(1);
  });

  it("traces the song hook's visualizer stream into the audio levels", async () => {
    const visualizerStream = { id: "song-stream" } as unknown as MediaStream;
    mockVisualizerStream = visualizerStream;
    await renderPage();

    expect(useAudioLevelsSpy).toHaveBeenCalledWith(visualizerStream);
  });

  it("does not re-render the page when audio levels change", async () => {
    const renderCount = { current: 0 };
    await act(async () => {
      render(
        <Profiler id="session-page" onRender={() => { renderCount.current += 1; }}>
          <GameSessionPage params={SESSION_PARAMS} />
        </Profiler>,
      );
    });
    expect(audioLevelsListeners.size).toBeGreaterThan(0);
    renderCount.current = 0;

    act(() => {
      setAudioLevels([0.1, 0.2, 0.3, 0.4, 0.5]);
    });

    expect(renderCount.current).toBe(0);
  });

  it("offers a click to enable sound while the song playback is blocked", async () => {
    mockIsPlaybackBlocked = true;
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Click to enable sound" }));

    expect(resumePlayback).toHaveBeenCalledOnce();
  });

  it("changes the song volume from the page header", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Song volume" }));
    fireEvent.change(screen.getByRole("slider", { name: "Song volume" }), { target: { value: "40" } });

    expect(setSongVolume).toHaveBeenCalledWith(40);
  });

  it("tells a player on a browser that cannot capture audio that they are skipped as DJ", async () => {
    mockCurrentUserId = ACTIVE_USER_ID;
    const userAgent = vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1");
    await renderPage();

    expect(screen.getByText(/This browser can't share the song's audio, so you are skipped as DJ/)).toBeVisible();
    userAgent.mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36");
  });

  it("leaves the session and its group in one request and clears cached state", async () => {
    mockCurrentUserId = SPECTATOR_USER_ID;
    leaveSessionMutate.mockImplementation((_variables, options) => options.onSuccess());
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Leave game" }));
    expect(leaveSessionMutate).not.toHaveBeenCalled();
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Leave game" }));

    expect(leaveSessionMutate).toHaveBeenCalledWith({ sessionId: 1 }, expect.anything());
    expect(leaveGroupMutate).not.toHaveBeenCalled();
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["/api/groups/active"] });
    expect(removeQueries).toHaveBeenCalledWith({ queryKey: ["/api/groups/active"] });
    expect(removeQueries).toHaveBeenCalledWith({ queryKey: ["/api/sessions/1"] });
    expect(removeQueries).toHaveBeenCalledWith({ queryKey: ["/api/groups/2"] });
    expect(routerPush).toHaveBeenCalledWith("/play");
  });

  it("does not send an abandoned session to its results when the session becomes missing", async () => {
    mockCurrentUserId = SPECTATOR_USER_ID;
    leaveSessionMutate.mockImplementation(() => {});
    let view: ReturnType<typeof render> | undefined;
    await act(async () => {
      view = render(<GameSessionPage params={SESSION_PARAMS} />);
    });

    fireEvent.click(screen.getByRole("button", { name: "Leave game" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Leave game" }));
    mockSessionError = NOT_FOUND_ERROR;
    await act(async () => {
      view?.rerender(<GameSessionPage params={SESSION_PARAMS} />);
    });

    expect(routerReplace).not.toHaveBeenCalled();
  });

  it("keeps the resting card preview out of the DJ instructions", async () => {
    mockCurrentUserId = DJ_USER_ID;
    await renderPage();

    act(() => {
      roundEventHandler?.({ type: "PLACEMENT_PREVIEW", payload: { roundId: 30, activePlayerId: 7, position: null, x: 0.4, y: -0.5, phase: "IDLE" } });
    });
    expect(document.querySelector("[data-spectator-card-preview]")).toBeNull();

    act(() => {
      roundEventHandler?.({ type: "PLACEMENT_PREVIEW", payload: { roundId: 30, activePlayerId: 7, position: 1, x: 0.6, y: 0.2, phase: "DRAGGING" } });
    });
    expect(document.querySelector("[data-spectator-card-preview]")).toHaveAttribute("data-phase", "DRAGGING");
  });

  it("shows spectators the live placement preview", async () => {
    mockCurrentUserId = SPECTATOR_USER_ID;
    useAudioLevelsSpy.mockReturnValue([0.1, 0.2, 0.3, 0.4, 0.5]);
    await renderPage();

    expect(screen.getByRole("status")).toHaveTextContent("Waiting for Alex to place a card.");
    // A spectator who opens the game later gets no message, and still sees the card that waits.
    expect(document.querySelector("[data-spectator-card-preview]")).toHaveAttribute("data-phase", "IDLE");

    act(() => {
      roundEventHandler?.({ type: "PLACEMENT_PREVIEW", payload: { roundId: 30, activePlayerId: 7, position: null, x: 0.4, y: -0.5, phase: "IDLE" } });
    });

    const idleCard = document.querySelector<HTMLElement>("[data-spectator-card-preview]");
    expect(idleCard).toHaveAttribute("data-phase", "IDLE");
    expect(idleCard?.closest("[data-timeline-track]")).toBeNull();
    expect(idleCard?.querySelector("[data-audio-levels]")).toHaveAttribute("data-audio-levels", "0.1,0.2,0.3,0.4,0.5");
    expect(screen.queryByRole("button", { name: "Your card. Choose a timeline position." })).toBeNull();

    act(() => {
      roundEventHandler?.({ type: "PLACEMENT_PREVIEW", payload: { roundId: 30, activePlayerId: 7, position: 1, x: 0.6, y: 0.2, phase: "DRAGGING" } });
    });

    const draggingCard = document.querySelector<HTMLElement>("[data-spectator-card-preview]");
    expect(draggingCard).toHaveAttribute("data-phase", "DRAGGING");
    expect(draggingCard).toHaveStyle({ left: "60%", top: "20%" });
    expect(draggingCard?.querySelector(".gameplay-drag-grow")).not.toBeNull();
    expect(draggingCard?.querySelector(".gameplay-dragged-card")).not.toBeNull();
    expect(screen.getByRole("region", { name: "Game stage" }).querySelector(".gameplay-gap-pulse")).not.toBeNull();

    act(() => {
      roundEventHandler?.({ type: "PLACEMENT_PREVIEW", payload: { roundId: 30, activePlayerId: 7, position: 1, phase: "DROPPED" } });
    });

    expect(document.querySelector("[data-spectator-card-preview]")).toBeNull();
    expect(screen.getByRole("region", { name: "Game stage" }).querySelector("[data-timeline-focus] [data-audio-levels]")).toHaveAttribute("data-audio-levels", "0.1,0.2,0.3,0.4,0.5");
  });

  it("closes guessing and stops the active player's audio once the card is locked in", async () => {
    mockSessionData = withRound({ status: "COUNTDOWN", placedPosition: 1 });
    await renderPage();

    expect(screen.getByText("You locked in")).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Guess the artist" })).toBeNull();
    expect(screen.getByLabelText("You placed the card here")).toBeVisible();
    expect(screen.getByRole("img", { name: /^Sitting out/ })).toBeVisible();
  });

  it("shows the server reason when a guess is rejected and restores the typed value", async () => {
    await renderPage();

    fireEvent.change(screen.getByRole("textbox", { name: "Guess the artist" }), { target: { value: "Beatles" } });
    fireEvent.click(screen.getByRole("button", { name: "Send artist guess" }));
    expect(screen.getByRole("status")).toHaveTextContent("Checking your guess…");

    act(() => {
      actionErrorHandler?.({ action: "guess", message: "Artist guessing is closed for this round" });
    });

    expect(screen.getByRole("status")).toHaveTextContent("Artist guessing is closed for this round");
    expect(screen.getByRole("textbox", { name: "Guess the artist" })).toHaveValue("Beatles");
  });

  it("keeps lock-in pending until the server rejects it and then re-enables the button", async () => {
    await renderPage();

    fireEvent.keyDown(screen.getByRole("button", { name: "Your card. Choose a timeline position." }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("button", { name: "Lock in answer" }));
    expect(screen.getByRole("button", { name: "Locking in…" })).toBeDisabled();

    act(() => {
      actionErrorHandler?.({ action: "place", message: "The game is paused until the DJ's audio share works again" });
    });

    expect(screen.getByRole("status")).toHaveTextContent("The game is paused until the DJ's audio share works again");
    expect(screen.getByRole("button", { name: "Lock in answer" })).toBeEnabled();
  });

  it("keeps skip betting pending until the server rejects it and then re-enables the button", async () => {
    mockSessionData = withRound({ status: "BETTING", placedPosition: 1, bettingWindowEndsAt: new Date(Date.now() + BETTING_WINDOW_REMAINING_MILLISECONDS).toISOString() });
    mockCurrentUserId = SPECTATOR_USER_ID;
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Skip bet" }));
    expect(screen.getByRole("button", { name: "Skipping…" })).toBeDisabled();

    act(() => {
      actionErrorHandler?.({ action: "skip-betting", message: "Only a player who can still bet this round can skip betting" });
    });

    expect(screen.getByRole("status")).toHaveTextContent("Only a player who can still bet this round can skip betting");
    expect(screen.getByRole("button", { name: "Skip bet" })).toBeEnabled();
  });

  it("retries a staged bet when the connection returns and clears it when the server rejects it", async () => {
    mockSessionData = withRound({ status: "BETTING", placedPosition: 1, bettingWindowEndsAt: new Date(Date.now() + BETTING_WINDOW_REMAINING_MILLISECONDS).toISOString() });
    mockCurrentUserId = SPECTATOR_USER_ID;
    mockConnectionState = "disconnected";
    placeBet.mockReturnValue(false);
    const rectSpy = mockTimelineTrackBounds();
    try {
      const view = await renderPage();
      const tokenDragArea = screen.getByTitle("Drag a token onto the timeline to bet");
      fireEvent.pointerDown(tokenDragArea, { clientX: 300, clientY: 300 });
      fireEvent.pointerUp(window, { clientX: 300, clientY: 300 });

      expect(placeBet).not.toHaveBeenCalled();
      expect(screen.getByRole("status")).toHaveTextContent("The game connection is not ready. Try again in a moment.");

      placeBet.mockReturnValue(true);
      mockConnectionState = "connected";
      await act(async () => {
        view.rerender(<GameSessionPage params={SESSION_PARAMS} />);
      });

      expect(placeBet).toHaveBeenCalledTimes(1);
      expect(placeBet).toHaveBeenLastCalledWith(2);

      act(() => {
        actionErrorHandler?.({ action: "bet", message: "Betting is not open for this round" });
      });

      expect(screen.getByRole("status")).toHaveTextContent("Betting is not open for this round");
      expect(screen.getByTitle("Drag a token onto the timeline to bet")).toBeVisible();

      await act(async () => {
        view.rerender(<GameSessionPage params={SESSION_PARAMS} />);
      });
      expect(placeBet).toHaveBeenCalledTimes(1);
    } finally {
      rectSpy.mockRestore();
    }
  });

  it.each([
    { outcome: "sends a lost bet again once the fresh data has no bet", hasArrived: false, expectedBets: 2 },
    { outcome: "does not repeat a bet that the fresh data contains", hasArrived: true, expectedBets: 1 },
  ])("after a reconnect $outcome", async ({ hasArrived, expectedBets }) => {
    mockSessionData = bettingSession();
    mockCurrentUserId = SPECTATOR_USER_ID;
    const view = await renderPage();
    const rerender = () => act(async () => view.rerender(<GameSessionPage params={SESSION_PARAMS} />));
    fireEvent.click(screen.getByRole("button", { name: "Bet after 2003" }));
    expect(placeBet).toHaveBeenCalledTimes(1);

    act(() => resyncHandler?.());
    await rerender();
    expect(placeBet).toHaveBeenCalledTimes(1);

    mockSessionUpdatedAt = Date.now() + 1;
    if (hasArrived) mockSessionData = bettingSession({ bets: [{ id: 1, playerId: 9, position: 2 }] });
    await rerender();
    await rerender();
    expect(placeBet).toHaveBeenCalledTimes(expectedBets);
  });

  function bettingSession(round: Record<string, unknown> = {}) {
    return withRound({ status: "BETTING", placedPosition: 1, bettingWindowEndsAt: new Date(Date.now() + BETTING_WINDOW_REMAINING_MILLISECONDS).toISOString(), ...round });
  }

  function betTargetLabels(): (string | null)[] {
    return Array.from(document.querySelectorAll("[data-bet-target]")).map((target) => target.getAttribute("aria-label"));
  }

  it("gives a token holder the betting timer, the open gaps and the skip action", async () => {
    mockSessionData = bettingSession();
    mockCurrentUserId = SPECTATOR_USER_ID;
    await renderPage();

    expect(screen.getByRole("timer")).toHaveTextContent("0:09");
    expect(screen.getByText("Bet against Alex")).toBeVisible();
    expect(screen.getByText("Bet 1 token on the right spot to steal the card.")).toBeVisible();
    expect(screen.getByLabelText("Alex placed the card here")).toBeVisible();
    expect(betTargetLabels()).toEqual(["Bet before 1998", "Bet after 2003"]);
    fireEvent.click(screen.getByRole("button", { name: "Skip bet" }));
    expect(skipBetting).toHaveBeenCalledOnce();
  });

  it("places a bet by clicking an open gap", async () => {
    mockSessionData = bettingSession();
    mockCurrentUserId = SPECTATOR_USER_ID;
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Bet before 1998" }));

    expect(placeBet).toHaveBeenCalledExactlyOnceWith(0);
    expect(screen.getByLabelText("Jo's bet")).toBeVisible();
    expect(betTargetLabels()).toEqual([]);
    expect(screen.queryByRole("button", { name: "Skip bet" })).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Bet before 1998: your token is in.");
  });

  it("makes every open gap a focusable button for keyboard bets", async () => {
    mockSessionData = bettingSession();
    mockCurrentUserId = SPECTATOR_USER_ID;
    await renderPage();

    const target = screen.getByRole("button", { name: "Bet after 2003" });
    target.focus();

    expect(target).toHaveFocus();
    expect(target.tagName).toBe("BUTTON");
  });

  it("leaves a taken gap out of the targets and shows its bettor", async () => {
    mockSessionData = bettingSession({ bets: [{ playerId: 8, position: 0 }] });
    mockCurrentUserId = SPECTATOR_USER_ID;
    await renderPage();

    expect(screen.getByLabelText("Sam's bet")).toBeVisible();
    expect(betTargetLabels()).toEqual(["Bet after 2003"]);
  });

  it("shows the open gaps during the countdown only while a token is dragged", async () => {
    mockSessionData = withRound({ status: "COUNTDOWN", placedPosition: 1, countdownEndsAt: new Date(Date.now() + 3_000).toISOString() });
    mockCurrentUserId = SPECTATOR_USER_ID;
    const rectSpy = mockTimelineTrackBounds();
    try {
      await renderPage();
      expect(betTargetLabels()).toEqual([]);

      fireEvent.pointerDown(screen.getByTitle("Drag a token onto the timeline to bet"), { clientX: 300, clientY: 300 });
      expect(betTargetLabels()).toHaveLength(2);

      fireEvent.pointerUp(window, { clientX: 300, clientY: 300 });
      expect(placeBet).not.toHaveBeenCalled();
      expect(screen.getByLabelText("Jo's bet")).toBeVisible();
    } finally {
      rectSpy.mockRestore();
    }
  });

  it("replaces the skip action and the gaps once the viewer has skipped", async () => {
    mockSessionData = bettingSession({ bettingSkippedPlayerIds: [9] });
    mockCurrentUserId = SPECTATOR_USER_ID;
    await renderPage();

    expect(screen.getByRole("button", { name: "Skipped" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Skip bet" })).toBeNull();
    expect(betTargetLabels()).toEqual([]);
  });

  it("offers the active player and the DJ no bet", async () => {
    mockSessionData = bettingSession();
    const view = await renderPage();
    expect(screen.queryByRole("button", { name: "Skip bet" })).toBeNull();
    expect(betTargetLabels()).toEqual([]);
    expect(screen.getByText("Betting on you")).toBeVisible();

    mockCurrentUserId = DJ_USER_ID;
    await act(async () => {
      view.rerender(<GameSessionPage params={SESSION_PARAMS} />);
    });
    expect(screen.queryByRole("button", { name: "Skip bet" })).toBeNull();
    expect(betTargetLabels()).toEqual([]);
  });

  it("offers a player without tokens no bet", async () => {
    mockSessionData = bettingSession();
    mockSessionData = { ...mockSessionData, players: mockSessionData.players.map((player) => ({ ...player, tokenCount: 0 })) };
    mockCurrentUserId = SPECTATOR_USER_ID;
    await renderPage();

    expect(betTargetLabels()).toEqual([]);
    expect(screen.queryByRole("button", { name: "Skip bet" })).toBeNull();
    expect(screen.getByText("Betting on Alex")).toBeVisible();
    expect(screen.getByText("You have no token to bet.")).toBeVisible();
  });

  it("shows placed bets as marked tokens on the timeline", async () => {
    mockSessionData = bettingSession({ bets: [{ playerId: 9, position: 0 }] });
    await renderPage();

    expect(screen.getByLabelText("Jo's bet")).toBeVisible();
  });

  function revealedSession(round: Record<string, unknown>) {
    return withRound({
      status: "SCORED",
      placedPosition: 2,
      placementCorrect: true,
      revealedArtist: "Dua Lipa",
      revealedTitle: "Levitating",
      revealedYear: 2020,
      revealedColor: "74c7ec",
      nextRoundStartsAt: new Date(Date.now() + REVEAL_HOLD_REMAINING_MILLISECONDS).toISOString(),
      ...round,
    });
  }

  it("lifts a correct card with a green outline and sparkles and names the next turn", async () => {
    mockSessionData = revealedSession({});
    await renderPage();

    const card = screen.getByText("Levitating").closest("article");
    expect(card?.className).toContain("gameplay-revealed-correct");
    expect(document.querySelectorAll("[data-reveal-sparkle]")).toHaveLength(3);
    expect(screen.getByText("Correct! It's yours.")).toBeVisible();
    expect(screen.getByText(/^Next turn: .+\. DJ: .+\.$/)).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("The card is revealed. Correct! It's yours.");
  });

  it("outlines a wrong card in red without sparkles when nobody wins it", async () => {
    mockSessionData = revealedSession({ placedPosition: 0, placementCorrect: false });
    await renderPage();

    expect(screen.getByText("Levitating").closest("article")?.className).toContain("gameplay-revealed-wrong");
    expect(document.querySelector("[data-reveal-sparkle]")).toBeNull();
    expect(screen.getByText("Wrong. Card discarded.")).toBeVisible();
  });

  it("says who steals a wrongly placed card", async () => {
    mockSessionData = revealedSession({ placedPosition: 0, placementCorrect: false, bets: [{ playerId: 9, position: 2 }] });
    const view = await renderPage();
    expect(screen.getByText("Wrong. Jo steals it.")).toBeVisible();

    mockCurrentUserId = SPECTATOR_USER_ID;
    await act(async () => {
      view.rerender(<GameSessionPage params={SESSION_PARAMS} />);
    });
    expect(screen.getByText("Wrong. You steal it!")).toBeVisible();
  });

  it("drains the countdown bar from the elapsed time, and steps it for reduced motion", async () => {
    setWindowSize(PHONE_WINDOW_SIZE);
    mockSessionData = withRound({ status: "COUNTDOWN", placedPosition: 1, countdownEndsAt: new Date(Date.now() + 3_000).toISOString() });
    const view = await renderPage();
    const animatedBar = document.querySelector("[data-phase-bar]");
    expect(animatedBar?.getAttribute("style")).toMatch(/4000ms linear.*forwards/);
    expect(animatedBar?.getAttribute("style")).toContain("gameplay-progress-drain");
    view.unmount();

    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn((query: string) => ({ matches: query.includes("reduced-motion"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as MediaQueryList);
    try {
      await renderPage();
      const steppedBar = document.querySelector("[data-phase-bar]");
      expect(steppedBar?.getAttribute("style")).not.toContain("animation");
      expect(steppedBar?.getAttribute("style")).toContain("scaleX");
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("shows no explanation text during placement and keeps the turn facts in the status region", async () => {
    mockCurrentUserId = DJ_USER_ID;
    const view = await renderPage();
    expect(screen.getByRole("status")).toHaveTextContent("You're the DJ. Waiting for Alex to place a card once the song starts. Target: 8 cards. Everyone finishes the round.");

    for (const userId of [ACTIVE_USER_ID, SPECTATOR_USER_ID, DJ_USER_ID]) {
      mockCurrentUserId = userId;
      await act(async () => {
        view.rerender(<GameSessionPage params={SESSION_PARAMS} />);
      });
      const visibleText = Array.from(document.querySelectorAll("p, span:not(.sr-only)")).map((element) => element.textContent).join(" ");
      expect(visibleText).not.toMatch(/Target:|One title guess|Anyone can guess|Watching live|drag it to a different|is placing their card/);
    }
  });

  it("opens the first round with the round intro", async () => {
    mockSessionData = { ...withRound({ roundNumber: 1, turnNumber: 1 }), currentRoundNumber: 1 };
    await renderPage();

    expect(screen.getByText("First DJ")).toBeVisible();
    expect(screen.getByText("First turn")).toBeVisible();
  });

  it("doesn't replay the intro on later turns of the first round", async () => {
    mockSessionData = { ...withRound({ roundNumber: 1, turnNumber: 2 }), currentRoundNumber: 1 };
    await renderPage();

    expect(screen.queryByText("First DJ")).toBeNull();
    expect(screen.getByRole("heading", { name: "Round 1" })).toBeVisible();
  });

  it("shows the waiting state before the first round", async () => {
    mockSessionData = { ...MID_GAME_SESSION, currentRound: null };
    await renderPage();

    expect(await screen.findByText("Your timeline will appear when the round starts.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Your card. Choose a timeline position." })).toBeNull();
  });

  function djRoomSession(skipsRemaining: number, round: Record<string, unknown> = {}): MockGameSession {
    skipSong.mockClear();
    mockCurrentUserId = DJ_USER_ID;
    return { ...withRound(round), playMode: "ROOM", skipsRemaining } as MockGameSession;
  }

  it("sends the picked reason and disables the button until the server answers", async () => {
    mockSessionData = djRoomSession(2);
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Skip song" }));
    const dialog = screen.getByRole("dialog", { name: "Skip this song?" });
    expect(within(dialog).getByRole("radio", { name: "Broken link" })).toBeChecked();
    expect(within(dialog).getByText(/You have 2 skips left in this game/)).toBeVisible();
    fireEvent.click(within(dialog).getByRole("radio", { name: "Song was leaked" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Skip song" }));

    expect(skipSong).toHaveBeenCalledWith("SONG_WAS_LEAKED");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Skipping…" })).toBeDisabled();

    act(() => actionErrorHandler?.({ action: "skip-song", message: "No skips left in this game" }));

    expect(screen.getByRole("button", { name: "Skip song" })).toBeEnabled();
    expect(screen.getAllByText("No skips left in this game").length).toBeGreaterThan(0);
    expect(document.querySelector("[data-feedback-toast]")).toHaveTextContent("No skips left in this game");
  });

  it("sends nothing when the DJ keeps playing", async () => {
    mockSessionData = djRoomSession(3);
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Skip song" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep playing" }));

    expect(skipSong).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("disables the skip button at the cap", async () => {
    mockSessionData = djRoomSession(0);
    await renderPage();

    expect(screen.getByRole("button", { name: "Skip song" })).toBeDisabled();
    expect(screen.getByText("No skips left")).toBeVisible();
  });

  it.each(["COUNTDOWN", "BETTING"])("keeps the skip button for the DJ during %s", async (status) => {
    mockSessionData = djRoomSession(1, { status, placedPosition: 0 });
    await renderPage();

    expect(screen.getByRole("button", { name: "Skip song" })).toBeEnabled();
    expect(screen.getByText("1 skip left")).toBeVisible();
  });

  it("offers no skip once the song is revealed", async () => {
    mockSessionData = djRoomSession(2, { status: "REVEALED", placedPosition: 0 });
    await renderPage();

    expect(screen.queryByRole("button", { name: "Skip song" })).toBeNull();
  });

  it.each([ACTIVE_USER_ID, SPECTATOR_USER_ID])("offers no skip to a player who is not the DJ", async (userId) => {
    mockCurrentUserId = userId;
    mockSessionData = { ...MID_GAME_SESSION, skipsRemaining: 3 } as MockGameSession;
    await renderPage();

    expect(screen.queryByRole("button", { name: "Skip song" })).toBeNull();
  });

  it("tells the other players that the song was skipped without naming it", async () => {
    mockCurrentUserId = SPECTATOR_USER_ID;
    const { container } = await renderPage();

    act(() => roundEventHandler?.({ type: "SONG_SKIPPED", payload: { id: 31 } }));

    const notice = container.querySelector("[data-game-message]");
    expect(notice).toHaveTextContent("Song skipped. New song coming up.");
    expect(notice?.textContent).not.toMatch(/\d{4}|Levitating/);
    expect(screen.getByRole("status")).toHaveTextContent("Song skipped. New song coming up.");
  });

  it("shows the DJ no skipped notice", async () => {
    mockSessionData = djRoomSession(2);
    const { container } = await renderPage();

    act(() => roundEventHandler?.({ type: "SONG_SKIPPED", payload: { id: 31 } }));

    expect(container.querySelector("[data-song-skipped-notice]")).toBeNull();
  });
});

describe("GameSessionPage viewport layout", () => {
  beforeAll(() => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36");
  });

  beforeEach(() => {
    mockSessionData = MID_GAME_SESSION;
    mockSessionIsLoading = false;
    mockCurrentUserId = ACTIVE_USER_ID;
    mockGuessState = undefined;
    mockUnreadChatCount = 0;
    mockGroupMembers = [];
    markChatRead.mockClear();
    leaveSessionMutate.mockReset();
    window.sessionStorage.clear();
  });

  it("pins the game root to the viewport without page scrolling", async () => {
    await renderPage();
    const root = screen.getByRole("main");

    expect(root.className).toContain("h-full");
    expect(root.className).toContain("overflow-hidden");
    expect(root.className).not.toContain("min-h-full");
    expect(root.className).not.toContain("min-h-[680px]");
    expect(root.closest("[data-game-stage-host]")).toBeNull();
  });

  it("centres the loading state inside the viewport", async () => {
    mockSessionIsLoading = true;
    await renderPage();

    const root = screen.getByRole("main");
    expect(root.className).toContain("h-full");
    expect(root.className).toContain("overflow-hidden");
    expect(root.className).not.toContain("min-h-[720px]");
    expect(screen.getByLabelText("Loading game session")).toBeVisible();
  });

  it("centres the ended state inside the viewport", async () => {
    mockSessionData = null;
    await renderPage();

    const root = screen.getByRole("main");
    expect(root.className).toContain("h-full");
    expect(root.className).toContain("overflow-hidden");
    expect(root.className).not.toContain("min-h-[720px]");
  });

  it("flows the timeline between its own rows instead of offsetting it from the middle", async () => {
    render(<GameSessionPage params={SESSION_PARAMS} />);
    await screen.findByText("Your turn");

    const stage = screen.getByRole("region", { name: "Game stage" });
    expect(stage.className).toContain("grid-rows-[minmax(min-content,1fr)_auto_minmax(min-content,1fr)]");
    expect(stage.querySelector('[class*="calc(50%"]:not(label)')).toBeNull();
    expect(stage).toContainElement(screen.getByRole("textbox", { name: "Guess the artist" }));
  });

  it("anchors the header and footer to the corners of a phone", async () => {
    setWindowSize(PHONE_WINDOW_SIZE);
    await renderPage();

    const root = screen.getByRole("main");
    expect(root).toHaveAttribute("data-game-layout", "phone");
    expect(root.querySelector("header")?.className).toContain("justify-between");
    expect(root.querySelector("footer")?.className).toContain("justify-between");
  });

  it("uses one header row without an instruction when page zoom leaves little room", async () => {
    setWindowSize(COMPACT_WINDOW_SIZE);
    await renderPage();

    expect(screen.getByRole("main")).toHaveAttribute("data-game-layout", "compact");
    expect(screen.getByText("Your turn")).toBeVisible();
    expect(screen.getByRole("button", { name: IDLE_CARD_NAME })).toBeVisible();
    expect(screen.queryByText("Drag the card to its place.")).toBeNull();
  });

  it("sizes the cards from the shared card size and keeps the guess pills and token pile at their phone sizes", async () => {
    setWindowSize(PHONE_WINDOW_SIZE);
    await renderPage();

    const card = screen.getByText("Torn").closest("article");
    expect(card?.className).toContain("size-[var(--card-size,168px)]");
    expect(card?.className).not.toContain("short:");
    expect(screen.getByRole("main").style.getPropertyValue("--card-size")).toBe(`${PHONE_CARD_SIZE_PIXELS}px`);

    const guessPill = screen.getByRole("textbox", { name: "Guess the artist" }).closest("label");
    expect(guessPill?.className).toContain("h-12");
    expect(guessPill?.className).not.toContain("short:");

    const sendButton = screen.getByRole("button", { name: "Send artist guess" });
    expect(sendButton.className).toContain("size-11");

    const tokenPile = screen.getByLabelText("Your tokens: 0");
    expect(tokenPile).toHaveTextContent("0");
    expect(tokenPile.className).not.toContain("short:");
  });

  it("keeps the round intro at its design size", async () => {
    mockSessionData = { ...withRound({ roundNumber: 1, turnNumber: 1 }), currentRoundNumber: 1 };
    const view = render(<GameSessionPage params={SESSION_PARAMS} />);
    await screen.findByText("First DJ");

    const intro = view.container.querySelector('[class*="absolute inset-0 z-40"]');
    expect(intro?.className).toContain("overflow-y-auto");
    expect(intro?.className).not.toContain("short:");

    const ring = view.container.querySelector('[class*="size-[min(140px,21dvh)]"]');
    expect(ring).not.toBeNull();
    expect(ring?.className).not.toContain("short:");
  });

  it("ignores SESSION_ENDED broadcasts after the player initiates leaving", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Leave game" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Leave game" }));
    act(() => {
      sessionEndedHandler?.({ groupId: 2 });
    });

    expect(routerReplace).not.toHaveBeenCalled();
  });

  it("keeps the pending bet coin and status visible until the bet snapshot arrives", async () => {
    mockSessionData = withRound({
      status: "BETTING",
      placedPosition: 1,
      bettingWindowEndsAt: new Date(Date.now() + BETTING_WINDOW_REMAINING_MILLISECONDS).toISOString(),
    });
    mockCurrentUserId = SPECTATOR_USER_ID;
    const rectSpy = mockTimelineTrackBounds();
    try {
      await renderPage();
      const tokenDragArea = screen.getByTitle("Drag a token onto the timeline to bet");
      fireEvent.pointerDown(tokenDragArea, { clientX: 300, clientY: 300 });
      fireEvent.pointerUp(window, { clientX: 300, clientY: 300 });

      expect(placeBet).toHaveBeenCalledWith(2);
      expect(screen.getByLabelText("Jo's bet")).toBeVisible();
      expect(screen.queryByRole("button", { name: "Skip bet" })).toBeNull();
    } finally {
      rectSpy.mockRestore();
    }
  });

  it("shows the player panel totals and the turn, DJ and admin marks", async () => {
    mockSessionData = {
      ...MID_GAME_SESSION,
      players: [
        { ...MID_GAME_SESSION.players[0], timeline: TIMELINE, totalArtistsGuessed: 4, totalTitlesGuessed: 5, tokenCount: 2 },
        { ...MID_GAME_SESSION.players[1], totalArtistsGuessed: 1, totalTitlesGuessed: 0, tokenCount: 1 },
        { ...MID_GAME_SESSION.players[2], totalArtistsGuessed: 0, totalTitlesGuessed: 0, tokenCount: 0 },
      ],
    };
    mockGroupMembers = [{ userId: ACTIVE_USER_ID, isAdmin: true }];
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Players (3)" }));
    const panel = screen.getByRole("region", { name: "Players" });
    for (const columnLabel of ["Cards", "Artists", "Songs", "Tokens"]) {
      expect(within(panel).getByText(columnLabel)).toBeVisible();
    }
    const alexRow = within(panel).getByText("Alex").closest("div.grid");
    const samRow = within(panel).getByText("Sam").closest("div.grid");
    const joRow = within(panel).getByText("Jo").closest("div.grid");
    expect(Array.from(alexRow?.querySelectorAll(".tabular-nums") ?? []).map((value) => value.textContent)).toEqual(["2", "4", "5", "2"]);
    expect(Array.from(samRow?.querySelectorAll(".tabular-nums") ?? []).map((value) => value.textContent)).toEqual(["0", "1", "0", "1"]);
    expect(within(alexRow as HTMLElement).getByText("Turn")).toBeVisible();
    expect(within(alexRow as HTMLElement).getByRole("img", { name: "Host" })).toBeInTheDocument();
    expect(within(samRow as HTMLElement).getByText("DJ")).toBeVisible();
    expect(within(joRow as HTMLElement).queryByText("Turn")).toBeNull();
    expect(within(joRow as HTMLElement).queryByRole("img", { name: "Host" })).toBeNull();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Players" })).toBeNull();
  });

  it("shows the unread chat count and marks the chat read when it opens", async () => {
    mockUnreadChatCount = 3;
    await renderPage();

    const chatButton = screen.getByRole("button", { name: "Chat, 3 unread" });
    expect(chatButton).toHaveTextContent("3");
    fireEvent.click(chatButton);

    expect(markChatRead).toHaveBeenCalledOnce();
    expect(screen.getByLabelText("Chat")).toBeVisible();
  });

  it("keeps one persistent status region and a visible feedback toast", async () => {
    await renderPage();
    const statusRegion = screen.getByRole("status");
    expect(statusRegion).toHaveAttribute("aria-live", "polite");

    fireEvent.change(screen.getByRole("textbox", { name: "Guess the artist" }), { target: { value: "Beatles" } });
    fireEvent.click(screen.getByRole("button", { name: "Send artist guess" }));

    expect(screen.getByRole("status")).toBe(statusRegion);
    expect(statusRegion).toHaveTextContent("Checking your guess…");
    expect(document.querySelector("[data-feedback-toast]")).toHaveTextContent("Checking your guess…");
    expect(document.querySelector("[data-feedback-toast]")).toHaveAttribute("aria-hidden", "true");

    act(() => {
      roundEventHandler?.({ type: "ROUND_STARTED" });
    });
    expect(screen.getByRole("status")).toBe(statusRegion);
    expect(statusRegion).toHaveTextContent("Your turn: get ready");
  });

  it("shows another player's correct guess as a toast", async () => {
    await renderPage();

    act(() => {
      roundEventHandler?.({ type: "GUESS_CORRECT", payload: { roundId: 30, playerId: 9, displayName: "Jo", artistGuessed: true, titleGuessed: false } });
    });

    expect(document.querySelector("[data-game-message]")).toHaveTextContent("Jo guessed the artist");
  });

  it.each([
    { button: "Players (3)", panel: { role: "region", name: "Players" } },
    { button: "Song volume", panel: { role: "slider", name: "Song volume" } },
  ])("closes $button with the Back button of Android", async ({ button, panel }) => {
    const watchers: { onclose: (() => void) | null }[] = [];
    vi.stubGlobal("CloseWatcher", class {
      onclose: (() => void) | null = null;
      constructor() { watchers.push(this); }
      destroy() {}
    });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: button }));
    expect(screen.getByRole(panel.role, { name: panel.name })).toBeVisible();

    act(() => watchers.at(-1)?.onclose?.());
    vi.unstubAllGlobals();

    expect(screen.queryByRole(panel.role, { name: panel.name })).toBeNull();
  });

  it("closes the sound control on Escape and outside clicks", async () => {
    await renderPage();

    const volumeButton = screen.getByRole("button", { name: "Song volume" });
    fireEvent.click(volumeButton);
    expect(volumeButton).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("slider", { name: "Song volume" })).toBeVisible();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("slider", { name: "Song volume" })).toBeNull();

    fireEvent.click(volumeButton);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("slider", { name: "Song volume" })).toBeNull();
  });

  it("asks before leaving and stays when the player cancels", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Leave game" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Leave this game?");
    fireEvent.click(within(dialog).getByRole("button", { name: "Stay" }));

    expect(leaveSessionMutate).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("hides the countdowns while the game is paused and makes the background inert", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-17T12:00:00Z"));
      mockSessionData = withRound({ status: "BETTING", placedPosition: 1, bettingWindowEndsAt: new Date(Date.now() + 9_000).toISOString() });
      mockCurrentUserId = SPECTATOR_USER_ID;
      const view = await renderPage();

      expect(screen.getAllByText("0:09").length).toBeGreaterThan(0);
      expect(screen.getByRole("button", { name: "Skip bet" })).toBeVisible();

      mockSessionData = { ...mockSessionData, pausedAt: new Date().toISOString(), audioRequiredPlayerIds: [7, 8, 9], pausedForPlayerIds: [8] } as MockGameSession;
      await act(async () => {
        view.rerender(<GameSessionPage params={SESSION_PARAMS} />);
      });

      expect(screen.getByRole("dialog", { name: "Game paused" })).toBeVisible();
      expect(screen.queryByText("0:09")).toBeNull();
      expect(screen.queryByRole("button", { name: "Skip bet" })).toBeNull();
      const background = screen.getByRole("heading", { name: "Round 3" }).closest("[inert]");
      expect(background).toHaveAttribute("inert");
      expect(background).not.toContainElement(screen.getByRole("dialog", { name: "Game paused" }));
    } finally {
      vi.useRealTimers();
    }
  });

  it("restores only a failed guess when artist and title guesses are submitted rapidly", async () => {
    await renderPage();

    fireEvent.change(screen.getByRole("textbox", { name: "Guess the artist" }), { target: { value: "OutKast" } });
    fireEvent.click(screen.getByRole("button", { name: "Send artist guess" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Guess the title" }), { target: { value: "Roses" } });
    fireEvent.click(screen.getByRole("button", { name: "Send title guess" }));

    act(() => {
      guessResultHandler?.({ artistCorrect: true, state: { roundId: CURRENT_ROUND_ID, artistCount: 1, correctArtistCount: 1 } });
      actionErrorHandler?.({ action: "guess", message: "Guess refused" });
    });

    expect(screen.getByRole("textbox", { name: "Guess the artist" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "Guess the title" })).toHaveValue("Roses");
  });
});

describe("GameSessionPage guest restore", () => {
  beforeEach(() => {
    guestRestoreState.isRestoring = false;
    useGroupRealtimeSpy.mockClear();
    useGameSessionRealtimeSpy.mockClear();
    mockSessionData = MID_GAME_SESSION;
    mockSessionIsLoading = false;
    mockSessionError = undefined;
    mockMembership = { id: 2 };
    mockMembershipIsLoading = false;
    mockCurrentUserId = ACTIVE_USER_ID;
    mockGroupMembers = [];
  });

  it("waits for the guest restore before loading the session", async () => {
    guestRestoreState.isRestoring = true;
    const { container } = await renderPage();

    expect(screen.getByLabelText("Loading game session")).toBeVisible();
    expect(container.textContent).not.toContain("Round");
    expect(useGroupRealtimeSpy).toHaveBeenCalledWith(MID_GAME_SESSION.groupId, false, false);
    expect(useGameSessionRealtimeSpy).toHaveBeenCalledWith(0, MID_GAME_SESSION.groupId);
  });

  it("shows the game once the guest restore finishes", async () => {
    const { container } = await renderPage();

    await waitFor(() => expect(container.textContent).toContain("Round 3"));
    expect(useGroupRealtimeSpy).toHaveBeenCalledWith(MID_GAME_SESSION.groupId, true, false);
    expect(useGameSessionRealtimeSpy).toHaveBeenCalledWith(1, MID_GAME_SESSION.groupId);
  });

  it("shows a fixed DJ as DJ and not as a player", async () => {
    mockSessionData = { ...MID_GAME_SESSION, djMode: "FIXED" };
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Players (2)" }));

    expect(within(screen.getByRole("region", { name: "Players" })).getByText("DJ")).toBeVisible();
  });

  it("lets the host remove another player during the game", async () => {
    mockGroupMembers = [{ id: 100, userId: ACTIVE_USER_ID, isAdmin: true }, { id: 101, userId: SPECTATOR_USER_ID, displayName: "Jo" }];
    removeMemberMutate.mockReset();
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Players (3)" }));
    expect(screen.queryByRole("button", { name: "Remove Alex" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove Jo" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));

    expect(removeMemberMutate).toHaveBeenCalledWith({ groupId: 2, memberId: 101 }, expect.anything());
  });

  it("gives a player who is not the host no remove control", async () => {
    mockGroupMembers = [{ id: 100, userId: DJ_USER_ID, isAdmin: true }, { id: 101, userId: SPECTATOR_USER_ID }];
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Players (3)" }));

    expect(screen.queryByRole("button", { name: /^Remove / })).toBeNull();
  });

  it("shuts a removed player out of the game", async () => {
    mockSessionData = { ...MID_GAME_SESSION, players: MID_GAME_SESSION.players.map((player) => (player.userId === ACTIVE_USER_ID ? { ...player, status: "LEFT" } : player)) };
    await renderPage();

    expect(screen.getByText("You no longer have access to this game.")).toBeVisible();
  });
});
