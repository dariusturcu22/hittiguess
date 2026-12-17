"use client";

import { use, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { FORBIDDEN_HTTP_STATUS, NOT_FOUND_HTTP_STATUS, queryErrorStatus } from "@/lib/query-error";
import { ArrowDown, ArrowRight, Bell, Check, Coins, Crown, Loader2, Lock, LogOut, MessageCircle, Music2, Square, UserRound, Volume2, VolumeX, X } from "lucide-react";

import Link from "next/link";
import { toast } from "sonner";

import { getGetGuessStateQueryKey, getGetResultsQueryKey, getGetSessionQueryKey, useGetCurrentRoundLinkOut, useGetGuessState, useGetSession, useLeaveSession } from "@/hooks/generated/game-session/game-session";
import { getGetActiveMembershipQueryKey, getGetGroupQueryKey, useGetActiveMembership, useGetGroup } from "@/hooks/generated/group-management/group-management";
import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/shadcn/alert-dialog";
import type { PlayerCardDTO } from "@/hooks/models/playerCardDTO";
import type { PlayerDTO } from "@/hooks/models/playerDTO";
import type { GameSessionDTO } from "@/hooks/models/gameSessionDTO";
import { GUESS_CORRECT_EVENT, PLACEMENT_PREVIEW_EVENT, useGameSessionRealtime, type GuessResult, type SessionEnded, type SessionRoundEvent } from "@/hooks/use-game-session-realtime";
import { BET_GAME_ACTION, DEFAULT_GAME_ACTION_ERROR_MESSAGE, GUESS_GAME_ACTION, PLACE_GAME_ACTION, SKIP_BETTING_GAME_ACTION, type SessionActionError } from "@/lib/game-actions";
import { useQueryClient } from "@tanstack/react-query";
import { useAudioDevices, MAX_SONG_VOLUME_PERCENT } from "@/hooks/use-audio-devices";
import { useAudioLevels } from "@/hooks/use-audio-levels";
import { AudioShareWarning } from "@/components/audio-share-warning";
import { useGroupRealtime } from "@/hooks/use-group-realtime";
import { useSongMesh } from "@/hooks/use-song-mesh";
import { useWindowPointerDrag } from "@/hooks/use-window-pointer-drag";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { useSessionAudioShare } from "@/hooks/use-session-audio-share";
import { AudioPauseOverlay } from "@/components/audio-check/audio-pause-overlay";
import { shouldSilenceDjForActivePlayer } from "@/hooks/use-voice-mesh";
import { canShareSongAudio } from "@/lib/youtube-link-out";
import { playLockInSound } from "@/lib/lock-in-sound";
import {
  AWAITING_PLACEMENT_STATUS,
  BETTING_STATUS,
  COUNTDOWN_STATUS,
  describeGap,
  fractionRemaining,
  gapIndexForPointer,
  isGapCorrectForYear,
  isGapOpenForBet,
  LOCK_IN_COUNTDOWN_MILLISECONDS,
  REVEAL_HOLD_MILLISECONDS,
  SCORED_STATUS,
  isRoundRevealed,
  predictNextTurn,
  resultsPath,
  secondsUntil,
} from "@/lib/gameplay-round";
import { linkOutForRound } from "@/lib/round-link-out";
import {
  createPlacementPreviewThrottle,
  placementPreviewFractions,
  PLACEMENT_PREVIEW_DROPPED_PHASE,
  PLACEMENT_PREVIEW_DRAGGING_PHASE,
  PLACEMENT_PREVIEW_IDLE_PHASE,
  type PlacementPreviewMessage,
  type PlacementPreviewThrottle,
} from "@/lib/placement-preview";
import { GroupChatOverlay } from "@/components/group-chat-overlay";
import { Coin, HIDDEN_CARD_SIZE_VARIABLE, MysteryCard, PlayerAvatar, TokenPile, avatarColorClass, avatarForegroundColorClass } from "@/components/gameplay/game-pieces";
import { CARD_SIZE_VARIABLE, QuestionCard, SongCard } from "@/components/gameplay/song-card";
import { GameplayTimeline, TIMELINE_CARD_SELECTOR, TIMELINE_FOCUS_SELECTOR } from "@/components/gameplay/gameplay-timeline";
import { ActivePlacementHand, DjPlayInstructions, DraggedPlacementCard, PLACED_CARD_LABEL, SpectatorCardPreview } from "@/components/gameplay/role-stages";
import { RoundIntro } from "@/components/gameplay/round-intro";
import { computeGameplayCardSize, computeHiddenCardSize } from "@/lib/gameplay-layout";
import { buildSessionBoardModel } from "@/lib/session-board-model";
import { recordServerTime, useServerNow } from "@/lib/server-clock";
import { scrollTimelineAtEdge } from "@/lib/gameplay-drag";
import { pluralize } from "@/lib/pluralize";

const COMPLETED_SESSION_STATUS = "COMPLETED";
const SESSION_GONE_HTTP_STATUS = NOT_FOUND_HTTP_STATUS;
const SESSION_FORBIDDEN_HTTP_STATUS = FORBIDDEN_HTTP_STATUS;
const FIRST_TURN_NUMBER = 1;
const ROUND_INTRO_SECONDS = 3;
const ROUND_INTRO_MILLISECONDS = ROUND_INTRO_SECONDS * 1_000;
const PLACEMENT_WINDOW_MILLISECONDS = 3 * 60 * 1_000;
const ROUND_INTRO_SEEN_KEY_PREFIX = "hittiguess-round-intro-seen-";
const TURN_NOTICE_DURATION_MILLISECONDS = 4_000;
const CORRECT_GUESS_TOAST_DURATION_MILLISECONDS = 4_000;
const CLOCK_TICK_MILLISECONDS = 250;
const DROP_ZONE_VERTICAL_REACH_RATIO = 0.83;
// The dragged card floats above the pointer so the gap opening under it stays visible.
const DRAGGED_CARD_LIFT_RATIO = 0.7;
const INITIAL_SCREEN_WIDTH_PIXELS = 1280;
const DEFAULT_PREVIEW_HORIZONTAL_FRACTION = 0.5;
const DEFAULT_IDLE_PREVIEW_VERTICAL_FRACTION = -0.4;
const DEFAULT_DRAGGING_PREVIEW_VERTICAL_FRACTION = 0;
const SECONDS_PER_MINUTE = 60;
const MINIMUM_SONG_VOLUME_PERCENT = 0;
const COUNTDOWN_RING_SIZE = 56;
const COUNTDOWN_RING_CENTER = COUNTDOWN_RING_SIZE / 2;
const COUNTDOWN_RING_RADIUS = 24;
const COUNTDOWN_RING_CIRCUMFERENCE = 2 * Math.PI * COUNTDOWN_RING_RADIUS;
const TWO_DIGITS = 2;
const ROUND_STARTED_EVENT = "ROUND_STARTED";
const NEXT_ROUND_EVENT = "NEXT_ROUND";
const STACK_VISIBLE_AVATARS = 3;
const CHAT_BADGE_MAXIMUM_COUNT = 99;

interface PageProps { params: Promise<{ sessionId: string }>; }

interface CorrectGuessToast {
  playerId?: number;
  displayName?: string;
  artistGuessed?: boolean;
  titleGuessed?: boolean;
}

interface SpectatorPlacementPreview extends PlacementPreviewMessage {
  roundId?: number;
}

function guessResultMessage(result: GuessResult, guessedArtist: boolean): string {
  const state = result.state;
  if (result.tokenAwarded) return "Title and artist in. You earned a token!";
  if (guessedArtist) {
    if (!result.artistCorrect) return "Wrong artist. No more artist guesses this round.";
    const remainingArtists = (state?.artistCount ?? 0) - (state?.correctArtistCount ?? 0);
    return remainingArtists > 0 ? `You got an artist. ${remainingArtists} more credited.` : "You got the artist.";
  }
  return result.titleCorrect ? "You got the title." : "Wrong title. The title is closed for this round.";
}

function mutationErrorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null && "response" in error) {
    const response = (error as { response?: { data?: { message?: string } } }).response;
    if (response?.data?.message) return response.data.message;
  }
  return "Something went wrong. Try again.";
}

function correctGuessHeadline(toast: CorrectGuessToast): string {
  const name = toast.displayName ?? "A player";
  if (toast.artistGuessed && toast.titleGuessed) return `${name} guessed the artist and the title`;
  return toast.artistGuessed ? `${name} guessed the artist` : `${name} guessed the title`;
}

interface PointerDrag {
  pointerX: number;
  pointerY: number;
  hoverGap: number | null;
}

function formatClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;
  return `${minutes}:${String(seconds).padStart(TWO_DIGITS, "0")}`;
}

function readIntroSeen(sessionId: number): boolean {
  try {
    return window.sessionStorage.getItem(`${ROUND_INTRO_SEEN_KEY_PREFIX}${sessionId}`) !== null;
  } catch {
    return false;
  }
}

function markIntroSeen(sessionId: number) {
  try {
    window.sessionStorage.setItem(`${ROUND_INTRO_SEEN_KEY_PREFIX}${sessionId}`, "1");
  } catch {
    // Storage can be unavailable in private windows; the intro then simply replays.
  }
}

interface BetGapContext {
  placedPosition?: number;
  takenPositions: number[];
}

function hoverGapAt(track: HTMLDivElement | null, betGapContext: BetGapContext, clientX: number, clientY: number, isBetting: boolean, cardSizePixels: number): number | null {
  if (!track) return null;
  const trackRectangle = track.getBoundingClientRect();
  const verticalReachPixels = DROP_ZONE_VERTICAL_REACH_RATIO * cardSizePixels;
  if (clientY < trackRectangle.top - verticalReachPixels || clientY > trackRectangle.bottom + verticalReachPixels) return null;
  const cardCenters = Array.from(track.querySelectorAll(TIMELINE_CARD_SELECTOR)).map((element) => {
    const cardRectangle = element.getBoundingClientRect();
    return cardRectangle.left + cardRectangle.width / 2;
  });
  const gapIndex = gapIndexForPointer(clientX, cardCenters);
  if (isBetting && !isGapOpenForBet(gapIndex, betGapContext.placedPosition, betGapContext.takenPositions)) return null;
  return gapIndex;
}

function GapCaption({ verb, cards, gapIndex }: { verb: string; cards: PlayerCardDTO[]; gapIndex: number }) {
  const { before, beforeYear, after, afterYear } = describeGap(cards, gapIndex);
  if (before && after) return <>{verb} between <b className="text-foreground">{before}</b> ({beforeYear}) and <b className="text-foreground">{after}</b> ({afterYear})</>;
  if (after) return <>{verb} before <b className="text-foreground">{after}</b> ({afterYear})</>;
  if (before) return <>{verb} after <b className="text-foreground">{before}</b> ({beforeYear})</>;
  return <>{verb} on the timeline</>;
}

function StatusDot() {
  return <span className="size-1 shrink-0 rounded-full bg-muted-foreground" aria-hidden="true" />;
}

function RolePill({ label, name, colorIndex, size = "small" }: { label: string; name?: string; colorIndex: number; size?: "small" | "large" }) {
  return <div className="flex items-center gap-2">
    <PlayerAvatar name={name} colorIndex={colorIndex} className={size === "large" ? "size-10 text-sm" : "size-8 text-xs"} />
    <div className="text-left">
      <div className={`uppercase tracking-[1.5px] text-muted-foreground ${size === "large" ? "text-[9px]" : "text-[8px]"}`}>{label}</div>
      <div className={`font-bold text-card-foreground ${size === "large" ? "text-base" : "text-[13px]"}`}>{name ?? "Waiting"}</div>
    </div>
  </div>;
}

function DashedGap({ tone = "primary", isSmall = false, children }: { tone?: "primary" | "green" | "muted"; isSmall?: boolean; children?: ReactNode }) {
  const toneClasses = tone === "green" ? "border-green" : tone === "muted" ? "border-muted-foreground/60" : "border-primary";
  return <div data-timeline-focus="" className={`gameplay-gap-pulse flex h-[var(--card-size,168px)] items-center justify-center rounded-[22px] border-dashed ${isSmall ? "w-16 rounded-2xl border-2" : "w-[calc(var(--card-size,168px)*0.9)] border-[3px]"} ${toneClasses}`}>{children ?? <ArrowDown className={`size-5 ${tone === "green" ? "text-green" : tone === "muted" ? "text-muted-foreground" : "text-primary"}`} strokeWidth={2.5} />}</div>;
}

function PlacementLandingLine() {
  return <div data-timeline-focus="" aria-hidden="true" className="h-[calc(var(--card-size,168px)-24px)] w-1.5 rounded-[6px] bg-peach shadow-[0_0_18px_var(--peach)]" />;
}

function gapPlacementLabel(cards: PlayerCardDTO[], gapIndex: number): string {
  const { before, beforeYear, after, afterYear } = describeGap(cards, gapIndex);
  if (before && after) return `Place your card between ${before} (${beforeYear}) and ${after} (${afterYear})`;
  if (after) return `Place your card before ${after} (${afterYear})`;
  if (before) return `Place your card after ${before} (${beforeYear})`;
  return "Place your card on the timeline";
}

// An invisible hit area over each gap, so a click or tap places the card without dragging.
function GapClickTarget({ label, onSelect }: { label: string; onSelect: () => void }) {
  return <span className="relative block h-[var(--card-size,168px)] w-0">
    <button type="button" aria-label={label} onClick={onSelect} className="absolute inset-y-0 -left-3 -right-3 cursor-pointer rounded-full focus-visible:bg-primary/25" />
  </span>;
}

function BetCoin({ bettorName, colorIndex }: { bettorName?: string; colorIndex: number }) {
  return <div className="flex w-20 items-center justify-center" aria-label={`${bettorName ?? "A player"}'s bet`}>
    <div className="relative">
      <Coin size="large" />
      <PlayerAvatar name={bettorName} colorIndex={colorIndex} className="absolute -right-2 -top-2 size-[22px] border-2 border-background text-[9px]" />
    </div>
  </div>;
}

function recordSessionClockOffset(session: GameSessionDTO): GameSessionDTO {
  recordServerTime(session.currentRound?.serverTime);
  return session;
}

export default function GameSessionPage({ params }: PageProps) {
  const { sessionId: sessionIdParam } = use(params);
  const sessionId = Number(sessionIdParam);
  const [screenElement, setScreenElement] = useState<HTMLElement | null>(null);
  const [screenWidthPixels, setScreenWidthPixels] = useState(INITIAL_SCREEN_WIDTH_PIXELS);
  const cardSizePixels = computeGameplayCardSize(screenWidthPixels);
  const hiddenCardSizePixels = computeHiddenCardSize(screenWidthPixels);
  const prefersReducedMotion = usePrefersReducedMotion();
  const router = useRouter();
  const sessionQuery = useGetSession(sessionId, { query: { retry: false, select: recordSessionClockOffset } });
  const currentUserQuery = useGetCurrentUser();
  const queryClient = useQueryClient();
  const activeMembershipQuery = useGetActiveMembership({ query: { retry: false } });
  const leaveSession = useLeaveSession();
  const session = sessionQuery.data;
  const knownGroupIdReference = useRef<number | undefined>(undefined);
  const [knownGroupId, setKnownGroupId] = useState<number | undefined>(undefined);
  if (session?.groupId && session.groupId !== knownGroupId) setKnownGroupId(session.groupId);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isVolumeOpen, setIsVolumeOpen] = useState(false);
  const [isPlayersPanelOpen, setIsPlayersPanelOpen] = useState(false);
  const groupRealtime = useGroupRealtime(session?.groupId ?? 0, true, isChatOpen);
  const groupQuery = useGetGroup(session?.groupId ?? 0, { query: { enabled: Boolean(session?.groupId), retry: false } });
  const board = buildSessionBoardModel({ session, currentUserId: currentUserQuery.data?.id });
  const {
    currentRound,
    roundStatus,
    players,
    currentPlayer,
    activePlayer,
    djPlayer,
    role,
    isActivePlayer,
    isDj,
    cards,
    bets,
    myBet,
    takenBetPositions,
    tokenCount,
    hasSkippedBetting,
    roundNumber,
    turnNumber,
    winConditionCardCount,
    placedPosition,
    isAwaitingPlacement,
    isLocked,
    isRevealed,
  } = board;
  const guessStateQuery = useGetGuessState(sessionId, { query: { enabled: Boolean(currentRound) && !isDj, retry: false } });
  const guessState = guessStateQuery.data?.roundId === currentRound?.id ? guessStateQuery.data : undefined;
  const linkOutQuery = useGetCurrentRoundLinkOut(sessionId, { query: { enabled: isDj && !isRoundRevealed(roundStatus), retry: false } });
  const isSharingTabAudioSupported = typeof navigator !== "undefined" && canShareSongAudio(navigator.userAgent, navigator.maxTouchPoints);
  const { songVolume, setSongVolume } = useAudioDevices();
  // Ended sessions are purged and return 404, so 404 with a known group means game over.
  // Other errors are transient and stay on the page.
  const sessionErrorStatus = sessionQuery.isError ? queryErrorStatus(sessionQuery.error) : undefined;
  const isSessionGone = sessionErrorStatus === SESSION_GONE_HTTP_STATUS;
  const isSessionForbidden = sessionErrorStatus === SESSION_FORBIDDEN_HTTP_STATUS;
  const sessionGroupId = session?.groupId ?? knownGroupId;
  const hasEnded = session?.status === COMPLETED_SESSION_STATUS || (isSessionGone && sessionGroupId !== undefined);
  const [hasLeftGame, setHasLeftGame] = useState(false);
  const hasLeftGameReference = useRef(false);
  const playerUserIds = players.flatMap((player) => (player.userId === undefined ? [] : [player.userId]));
  // Keep membership undefined while loading so remounts do not stop the DJ capture.
  const isPlayerInSession = sessionQuery.isLoading || currentUserQuery.isLoading ? undefined : currentPlayer !== undefined;
  // An empty `/api/groups/active` answer (HTTP 204) resolves to "", which counts as no membership.
  const hasGroupMembership = activeMembershipQuery.isLoading ? undefined : Boolean(activeMembershipQuery.data);
  const isPaused = Boolean(session?.pausedAt);
  const songMesh = useSongMesh({
    sessionId,
    groupId: session?.groupId,
    currentUserId: currentUserQuery.data?.id,
    playerUserIds,
    isDjForCurrentRound: isDj,
    isSongRevealed: isRoundRevealed(roundStatus),
    songVolume,
    isSongSilenced: shouldSilenceDjForActivePlayer(currentRound, currentPlayer?.id),
    isSongPaused: isPaused,
    hasSessionEnded: hasEnded,
    isPlayerInSession,
    hasGroupMembership,
  });
  const audioLevelsSource = useAudioLevels(songMesh.visualizerStream);
  const pausedForPlayerIds = session?.pausedForPlayerIds ?? [];
  const isPausedForCurrentPlayer = currentPlayer?.id !== undefined && pausedForPlayerIds.includes(currentPlayer.id);
  const sessionAudioShare = useSessionAudioShare({
    sessionId,
    isRequiredSharer: currentPlayer?.id !== undefined && (session?.audioRequiredPlayerIds ?? []).includes(currentPlayer.id),
    audioStatus: currentPlayer?.audioStatus,
    isPausedForCurrentPlayer,
    hasSessionEnded: hasEnded || isPlayerInSession === false,
  });

  useEffect(() => {
    if (!screenElement) return;
    function measureScreen() {
      if (screenElement) setScreenWidthPixels(screenElement.clientWidth);
    }
    measureScreen();
    const resizeObserver = new ResizeObserver(measureScreen);
    resizeObserver.observe(screenElement);
    return () => resizeObserver.disconnect();
  }, [screenElement]);
  const draggedCardLiftPixels = cardSizePixels * DRAGGED_CARD_LIFT_RATIO;

  const [trackedRoundId, setTrackedRoundId] = useState<number | undefined>(undefined);
  const [placementDrag, setPlacementDrag] = useState<{ hoverGap: number | null } | null>(null);
  const [droppedGap, setDroppedGap] = useState<number | null>(null);
  const [betDrag, setBetDrag] = useState<PointerDrag | null>(null);
  const [stagedBetGap, setStagedBetGap] = useState<number | null>(null);
  const [pendingPlacementRoundId, setPendingPlacementRoundId] = useState<number | null>(null);
  const [pendingBetRoundId, setPendingBetRoundId] = useState<number | null>(null);
  const [pendingSkipBettingRoundId, setPendingSkipBettingRoundId] = useState<number | null>(null);
  const [receivedPlacementPreview, setReceivedPlacementPreview] = useState<SpectatorPlacementPreview | null>(null);
  const [artistGuess, setArtistGuess] = useState("");
  const [titleGuess, setTitleGuess] = useState("");
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [earnedTokenRoundId, setEarnedTokenRoundId] = useState<number | undefined>(undefined);
  const lockInButtonReference = useRef<HTMLButtonElement>(null);
  const [guessFeedbackSequence, setGuessFeedbackSequence] = useState(0);
  const awardedRoundsReference = useRef(new Set<number>());
  const volumeControlReference = useRef<HTMLDivElement>(null);
  const playersPanelReference = useRef<HTMLDivElement>(null);
  const [isTurnNoticeVisible, setIsTurnNoticeVisible] = useState(false);
  const [correctGuessToast, setCorrectGuessToast] = useState<CorrectGuessToast | null>(null);
  const [isGuessResultCorrect, setIsGuessResultCorrect] = useState<boolean | null>(null);
  const [isIntroDismissed, setIsIntroDismissed] = useState(() => typeof window !== "undefined" && readIntroSeen(sessionId));
  const trackReference = useRef<HTMLDivElement>(null);
  const idleCardReference = useRef<HTMLDivElement>(null);
  const placementGhostReference = useRef<HTMLDivElement>(null);
  const placementPointerReference = useRef<{ clientX: number; clientY: number } | null>(null);
  const placementHoverGapReference = useRef<number | null>(null);
  const betPointerReference = useRef<{ clientX: number; clientY: number } | null>(null);
  const shouldRestoreTimelineFocusReference = useRef(false);
  const shouldFocusHandCardReference = useRef(false);
  const previewSendReference = useRef<(preview: PlacementPreviewMessage) => void>(() => {});
  const previewThrottleReference = useRef<PlacementPreviewThrottle | null>(null);
  const currentRoundIdReference = useRef<number | undefined>(currentRound?.id);
  const submittedStagedBetRoundReference = useRef<number | undefined>(undefined);
  const pendingArtistGuessReference = useRef<{ roundId: number | undefined; value: string } | null>(null);
  const pendingTitleGuessReference = useRef<{ roundId: number | undefined; value: string } | null>(null);
  const lastArtistGuessReference = useRef(false);
  useEffect(() => {
    if (session?.groupId) knownGroupIdReference.current = session.groupId;
  }, [session?.groupId]);

  useEffect(() => {
    currentRoundIdReference.current = currentRound?.id;
    submittedStagedBetRoundReference.current = undefined;
    pendingArtistGuessReference.current = null;
    pendingTitleGuessReference.current = null;
  }, [currentRound?.id]);

  useEffect(() => {
    if (!isVolumeOpen && !isPlayersPanelOpen) return;
    function closeOnEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      setIsVolumeOpen(false);
      setIsPlayersPanelOpen(false);
    }
    function closeOnOutsidePointerDown(event: globalThis.PointerEvent) {
      const target = event.target as Node | null;
      if (isVolumeOpen && target && volumeControlReference.current && !volumeControlReference.current.contains(target)) setIsVolumeOpen(false);
      if (isPlayersPanelOpen && target && playersPanelReference.current && !playersPanelReference.current.contains(target)) setIsPlayersPanelOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    window.addEventListener("pointerdown", closeOnOutsidePointerDown);
    return () => {
      window.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("pointerdown", closeOnOutsidePointerDown);
    };
  }, [isPlayersPanelOpen, isVolumeOpen]);

  if (trackedRoundId !== currentRound?.id) {
    setTrackedRoundId(currentRound?.id);
    placementHoverGapReference.current = null;
    setPlacementDrag(null);
    setDroppedGap(null);
    setBetDrag(null);
    setStagedBetGap(null);
    setPendingPlacementRoundId(null);
    setPendingBetRoundId(null);
    setPendingSkipBettingRoundId(null);
    setReceivedPlacementPreview(null);
    setFeedbackMessage("");
    setIsGuessResultCorrect(null);
    setArtistGuess("");
    setTitleGuess("");
  }

  const handleRoundEvent = useCallback((event: SessionRoundEvent) => {
    if (event.type === PLACEMENT_PREVIEW_EVENT) {
      setReceivedPlacementPreview({
        roundId: event.payload?.roundId,
        position: event.payload?.position ?? null,
        x: event.payload?.x,
        y: event.payload?.y,
        phase: event.payload?.phase ?? PLACEMENT_PREVIEW_IDLE_PHASE,
      });
      return;
    }
    if (event.type === GUESS_CORRECT_EVENT) {
      setCorrectGuessToast(event.payload ?? null);
      return;
    }
    if (event.type === NEXT_ROUND_EVENT || event.type === ROUND_STARTED_EVENT) {
      setIsTurnNoticeVisible(true);
    }
  }, []);
  const handleGuessResult = useCallback((result: GuessResult) => {
    if (result.artistCorrect !== undefined) pendingArtistGuessReference.current = null;
    if (result.titleCorrect !== undefined) pendingTitleGuessReference.current = null;
    if (result.artistCorrect === undefined && result.titleCorrect === undefined) {
      pendingArtistGuessReference.current = null;
      pendingTitleGuessReference.current = null;
    }
    setGuessFeedbackSequence((sequence) => sequence + 1);
    const resultRoundId = result.roundId ?? result.state?.roundId;
    if (result.tokenAwarded && resultRoundId !== undefined && !awardedRoundsReference.current.has(resultRoundId)) {
      awardedRoundsReference.current.add(resultRoundId);
      setEarnedTokenRoundId(resultRoundId);
    }
    setIsGuessResultCorrect(Boolean(result.artistCorrect || result.titleCorrect));
    setFeedbackMessage(guessResultMessage(result, lastArtistGuessReference.current));
    if (result.state) queryClient.setQueryData(getGetGuessStateQueryKey(sessionId), result.state);
  }, [queryClient, sessionId]);
  const handleSessionEnded = useCallback((ended: SessionEnded) => {
    if (hasLeftGameReference.current) return;
    const groupId = ended.groupId ?? knownGroupIdReference.current;
    if (groupId === undefined) {
      router.replace("/playlists");
      return;
    }
    router.replace(ended.groupId !== undefined ? resultsPath(sessionId, groupId) : `/groups/${groupId}`);
  }, [router, sessionId]);
  const handleSessionResync = useCallback(() => {
    setPendingPlacementRoundId(null);
    setPendingSkipBettingRoundId(null);
  }, []);
  const handleActionError = useCallback((actionError: SessionActionError) => {
    const message = actionError.message?.trim() || DEFAULT_GAME_ACTION_ERROR_MESSAGE;
    setIsGuessResultCorrect(null);
    if (actionError.action === BET_GAME_ACTION) {
      submittedStagedBetRoundReference.current = undefined;
      setPendingBetRoundId(null);
      setStagedBetGap(null);
    } else if (actionError.action === PLACE_GAME_ACTION) {
      setPendingPlacementRoundId(null);
    } else if (actionError.action === SKIP_BETTING_GAME_ACTION) {
      setPendingSkipBettingRoundId(null);
    } else if (actionError.action === GUESS_GAME_ACTION) {
      const pendingArtist = pendingArtistGuessReference.current;
      const pendingTitle = pendingTitleGuessReference.current;
      pendingArtistGuessReference.current = null;
      pendingTitleGuessReference.current = null;
      if (pendingArtist && pendingArtist.roundId === currentRoundIdReference.current) {
        setArtistGuess((current) => (current === "" ? pendingArtist.value : current));
      }
      if (pendingTitle && pendingTitle.roundId === currentRoundIdReference.current) {
        setTitleGuess((current) => (current === "" ? pendingTitle.value : current));
      }
    }
    setGuessFeedbackSequence((sequence) => sequence + 1);
    setFeedbackMessage(message);
  }, []);
  const realtime = useGameSessionRealtime(sessionId, handleRoundEvent, handleGuessResult, handleSessionEnded, sessionGroupId, handleActionError, handleSessionResync);
  const { placeBet, previewPlacement, connectionState } = realtime;

  useEffect(() => {
    previewSendReference.current = previewPlacement;
  }, [previewPlacement]);

  useEffect(() => {
    const throttle = createPlacementPreviewThrottle((preview) => previewSendReference.current(preview));
    previewThrottleReference.current = throttle;
    return () => {
      throttle.cancel();
      previewThrottleReference.current = null;
    };
  }, []);

  useEffect(() => {
    if (hasEnded && sessionGroupId !== undefined && !hasLeftGame) {
      void queryClient.invalidateQueries({ queryKey: getGetResultsQueryKey(sessionGroupId) });
      router.replace(resultsPath(sessionId, sessionGroupId));
    }
  }, [hasEnded, hasLeftGame, queryClient, router, sessionGroupId, sessionId]);

  useEffect(() => {
    if (!correctGuessToast) return;
    const timeout = window.setTimeout(() => setCorrectGuessToast(null), CORRECT_GUESS_TOAST_DURATION_MILLISECONDS);
    return () => window.clearTimeout(timeout);
  }, [correctGuessToast]);

  useEffect(() => {
    if (!isTurnNoticeVisible) return;
    const timeout = window.setTimeout(() => setIsTurnNoticeVisible(false), TURN_NOTICE_DURATION_MILLISECONDS);
    return () => window.clearTimeout(timeout);
  }, [isTurnNoticeVisible]);

  const isTimed = roundStatus === AWAITING_PLACEMENT_STATUS || roundStatus === COUNTDOWN_STATUS || roundStatus === BETTING_STATUS || isRoundRevealed(roundStatus);
  const now = useServerNow(isTimed && !isPaused ? CLOCK_TICK_MILLISECONDS : 0, isPaused);

  const isSkipBettingPending = pendingSkipBettingRoundId === currentRound?.id && !hasSkippedBetting && roundStatus === BETTING_STATUS;
  const isPlacementPending = pendingPlacementRoundId === currentRound?.id && roundStatus === AWAITING_PLACEMENT_STATUS;
  const isBetPending = !myBet && (pendingBetRoundId === currentRound?.id || (roundStatus === BETTING_STATUS && stagedBetGap !== null));
  const canSkipBetting = !isActivePlayer && !isDj && !myBet && !isBetPending && tokenCount > 0 && !hasSkippedBetting;
  const canStakeBet = role === "spectator" && tokenCount > 0 && !myBet && !isBetPending && (roundStatus === COUNTDOWN_STATUS || roundStatus === BETTING_STATUS);
  const colorIndexOf = (player?: PlayerDTO) => Math.max(0, players.findIndex((candidate) => candidate.id === player?.id));
  const groupMembers = groupQuery.data?.members ?? [];
  const isGroupAdmin = (player: PlayerDTO) => groupMembers.some((member) => member.userId === player.userId && member.isAdmin);
  const unreadChatCount = groupRealtime.unreadChatCount ?? 0;
  const markChatRead = groupRealtime.markChatRead;
  const isIdlePlacement = isAwaitingPlacement && isActivePlayer && placementDrag === null && droppedGap === null;
  const isDroppedPlacement = isAwaitingPlacement && isActivePlayer && placementDrag === null && droppedGap !== null;

  useEffect(() => {
    if (!isIdlePlacement) return;
    const idleCard = idleCardReference.current;
    const track = trackReference.current;
    if (!idleCard || !track) return;
    const cardBounds = idleCard.getBoundingClientRect();
    const trackBounds = track.getBoundingClientRect();
    if (trackBounds.width <= 0 || trackBounds.height <= 0) return;
    previewThrottleReference.current?.sendNow({
      position: null,
      x: (cardBounds.left + cardBounds.width / 2 - trackBounds.left) / trackBounds.width,
      y: (cardBounds.top + cardBounds.height / 2 - trackBounds.top) / trackBounds.height,
      phase: PLACEMENT_PREVIEW_IDLE_PHASE,
    });
  }, [currentRound?.id, isIdlePlacement]);

  useEffect(() => {
    if (!isDroppedPlacement || droppedGap === null) return;
    previewThrottleReference.current?.sendNow({
      position: droppedGap,
      phase: PLACEMENT_PREVIEW_DROPPED_PHASE,
    });
  }, [currentRound?.id, droppedGap, isDroppedPlacement]);

  useEffect(() => {
    if (roundStatus !== BETTING_STATUS || stagedBetGap === null || myBet || currentRound?.id === undefined) return;
    if (connectionState !== "connected") return;
    if (submittedStagedBetRoundReference.current === currentRound.id) return;
    if (!placeBet(stagedBetGap)) return;
    submittedStagedBetRoundReference.current = currentRound.id;
  }, [connectionState, currentRound?.id, myBet, placeBet, roundStatus, stagedBetGap]);

  const betGapContextReference = useRef<BetGapContext>({ takenPositions: [] });
  useEffect(() => {
    betGapContextReference.current = { placedPosition: currentRound?.placedPosition, takenPositions: takenBetPositions };
  });


  const isPlacementDragging = placementDrag !== null;
  useWindowPointerDrag(isPlacementDragging, {
    onPointerMove: (event) => {
      placementPointerReference.current = { clientX: event.clientX, clientY: event.clientY };
      positionPlacementGhost(event.clientX, event.clientY);
      const hoverGap = hoverGapAt(trackReference.current, betGapContextReference.current, event.clientX, event.clientY, false, cardSizePixels);
      if (placementHoverGapReference.current !== hoverGap) {
        placementHoverGapReference.current = hoverGap;
        setPlacementDrag({ hoverGap });
      }
      const fractions = placementPreviewFractions(trackReference.current, event.clientX, event.clientY, draggedCardLiftPixels);
      if (!fractions) return;
      previewThrottleReference.current?.push({ position: hoverGap, ...fractions, phase: PLACEMENT_PREVIEW_DRAGGING_PHASE });
    },
    onPointerUp: (event) => {
      const gapIndex = hoverGapAt(trackReference.current, betGapContextReference.current, event.clientX, event.clientY, false, cardSizePixels);
      setPlacementDrag(null);
      placementPointerReference.current = null;
      placementHoverGapReference.current = null;
      if (gapIndex !== null) setDroppedGap(gapIndex);
    },
    onPointerCancel: () => {
      setPlacementDrag(null);
      placementPointerReference.current = null;
      placementHoverGapReference.current = null;
    },
    onEscape: () => {
      setPlacementDrag(null);
      placementPointerReference.current = null;
      placementHoverGapReference.current = null;
      setDroppedGap(null);
    },
    onAnimationFrame: () => {
      const pointer = placementPointerReference.current;
      if (!pointer || !scrollTimelineAtEdge(trackReference.current, pointer.clientX)) return;
      const hoverGap = hoverGapAt(trackReference.current, betGapContextReference.current, pointer.clientX, pointer.clientY, false, cardSizePixels);
      if (placementHoverGapReference.current !== hoverGap) {
        placementHoverGapReference.current = hoverGap;
        setPlacementDrag({ hoverGap });
      }
      const fractions = placementPreviewFractions(trackReference.current, pointer.clientX, pointer.clientY, draggedCardLiftPixels);
      if (fractions) previewThrottleReference.current?.push({ position: hoverGap, ...fractions, phase: PLACEMENT_PREVIEW_DRAGGING_PHASE });
    },
    onCleanup: () => {
      placementPointerReference.current = null;
    },
  });

  useLayoutEffect(() => {
    const pointer = placementPointerReference.current;
    if (!isPlacementDragging || !pointer) return;
    positionPlacementGhost(pointer.clientX, pointer.clientY);
  }, [isPlacementDragging]);

  const isBetDragging = betDrag !== null;
  useWindowPointerDrag(isBetDragging, {
    onPointerMove: (event) => {
      betPointerReference.current = { clientX: event.clientX, clientY: event.clientY };
      setBetDrag({ pointerX: event.clientX, pointerY: event.clientY, hoverGap: hoverGapAt(trackReference.current, betGapContextReference.current, event.clientX, event.clientY, true, cardSizePixels) });
    },
    onPointerUp: (event) => {
      const gapIndex = hoverGapAt(trackReference.current, betGapContextReference.current, event.clientX, event.clientY, true, cardSizePixels);
      setBetDrag(null);
      if (gapIndex === null) return;
      if (roundStatus === BETTING_STATUS && connectionState === "connected" && placeBet(gapIndex)) {
        if (currentRound?.id !== undefined) {
          submittedStagedBetRoundReference.current = currentRound.id;
          setPendingBetRoundId(currentRound.id);
        }
        setStagedBetGap(gapIndex);
      } else {
        setStagedBetGap(gapIndex);
        if (roundStatus === BETTING_STATUS) setFeedbackMessage("The game connection is not ready. Try again in a moment.");
      }
    },
    onPointerCancel: () => setBetDrag(null),
    onEscape: () => {
      setBetDrag(null);
      betPointerReference.current = null;
    },
    onAnimationFrame: () => {
      const pointer = betPointerReference.current;
      if (!pointer || !scrollTimelineAtEdge(trackReference.current, pointer.clientX)) return;
      const hoverGap = hoverGapAt(trackReference.current, betGapContextReference.current, pointer.clientX, pointer.clientY, true, cardSizePixels);
      setBetDrag((previous) =>
        previous?.hoverGap === hoverGap
          ? previous
          : { pointerX: pointer.clientX, pointerY: pointer.clientY, hoverGap },
      );
    },
    onCleanup: () => {
      betPointerReference.current = null;
    },
  });

  useEffect(() => {
    if (!shouldRestoreTimelineFocusReference.current) return;
    if (!isAwaitingPlacement || !isActivePlayer || droppedGap === null || placementDrag) return;
    shouldRestoreTimelineFocusReference.current = false;
    trackReference.current?.querySelector<HTMLElement>(`${TIMELINE_FOCUS_SELECTOR} button`)?.focus();
  }, [droppedGap, isActivePlayer, isAwaitingPlacement, placementDrag]);

  useEffect(() => {
    if (!shouldFocusHandCardReference.current) return;
    if (!isAwaitingPlacement || !isActivePlayer || droppedGap !== null || placementDrag) return;
    shouldFocusHandCardReference.current = false;
    idleCardReference.current?.querySelector<HTMLElement>("button")?.focus();
  }, [droppedGap, isActivePlayer, isAwaitingPlacement, placementDrag]);

  const dismissIntro = useCallback(() => {
    markIntroSeen(sessionId);
    setIsIntroDismissed(true);
  }, [sessionId]);

  if (!Number.isInteger(sessionId) || sessionId <= 0) return <main className="p-10 text-destructive">This game session link is invalid.</main>;
  if (sessionQuery.isLoading || (!session && sessionQuery.isError && activeMembershipQuery.isLoading)) return <main className="flex h-full min-h-0 items-center justify-center overflow-hidden"><Loader2 className="size-8 animate-spin text-primary" aria-label="Loading game session" /></main>;
  if ((hasEnded && sessionGroupId !== undefined && !hasLeftGame) || (hasLeftGame && (isSessionGone || isSessionForbidden || !session))) return <main className="flex h-full min-h-0 items-center justify-center overflow-hidden"><Loader2 className="size-8 animate-spin text-primary" aria-label="Loading game session" /></main>;
  if (isSessionGone) return <main className="flex h-full min-h-0 flex-col items-center justify-center gap-4 overflow-hidden p-10 text-center">
    <p className="text-sm text-muted-foreground">This game has ended.</p>
    <Link href={activeMembershipQuery.data?.id ? `/groups/${activeMembershipQuery.data.id}` : "/playlists"} className="rounded-full bg-primary px-5 py-2.5 font-display text-xs text-primary-foreground">{activeMembershipQuery.data?.id ? "Back to lobby" : "Back to playlists"}</Link>
  </main>;
  if (isSessionForbidden) return <main className="flex h-full min-h-0 flex-col items-center justify-center gap-4 overflow-hidden p-10 text-center">
    <p className="text-sm text-muted-foreground">You no longer have access to this game.</p>
    <Link href={activeMembershipQuery.data?.id ? `/groups/${activeMembershipQuery.data.id}` : "/playlists"} className="rounded-full bg-primary px-5 py-2.5 font-display text-xs text-primary-foreground">{activeMembershipQuery.data?.id ? "Back to lobby" : "Back to playlists"}</Link>
  </main>;
  if (!session) return <main className="flex h-full min-h-0 flex-col items-center justify-center gap-4 overflow-hidden p-10 text-center">
    <p className="text-sm text-muted-foreground">Couldn&apos;t load this game. Try again.</p>
    <button type="button" onClick={() => void sessionQuery.refetch()} className="rounded-full bg-primary px-5 py-2.5 font-display text-xs text-primary-foreground">Try again</button>
    <Link href={activeMembershipQuery.data?.id ? `/groups/${activeMembershipQuery.data.id}` : "/playlists"} className="rounded-full border-2 border-border px-5 py-2.5 font-display text-xs text-foreground">{activeMembershipQuery.data?.id ? "Back to lobby" : "Back to playlists"}</Link>
  </main>;

  const spectatorPreview = receivedPlacementPreview && receivedPlacementPreview.roundId === currentRound?.id ? receivedPlacementPreview : null;
  const spectatorPreviewGap = spectatorPreview?.position ?? null;
  // The DJ instructions sit where a resting card would hover, so the DJ only sees a card that is being dragged.
  const isGhostHiddenForDj = isDj && spectatorPreview?.phase === PLACEMENT_PREVIEW_IDLE_PHASE;
  const spectatorCardPreview = isAwaitingPlacement && !isActivePlayer && spectatorPreview !== null && spectatorPreview.phase !== PLACEMENT_PREVIEW_DROPPED_PHASE && !isGhostHiddenForDj ? spectatorPreview : null;
  const spectatorCardX = spectatorCardPreview?.x ?? DEFAULT_PREVIEW_HORIZONTAL_FRACTION;
  const spectatorCardY = spectatorCardPreview?.y
    ?? (spectatorCardPreview?.phase === PLACEMENT_PREVIEW_IDLE_PHASE ? DEFAULT_IDLE_PREVIEW_VERTICAL_FRACTION : DEFAULT_DRAGGING_PREVIEW_VERTICAL_FRACTION);
  const playlists = groupQuery.data?.playlists ?? [];
  const [firstPlaylist] = playlists;
  const playlistName = playlists.length === 1 ? firstPlaylist?.name : playlists.length > 1 ? `${playlists.length} playlists` : "Auto-generated set";
  const difficultyTier = session.difficultyTier;
  const difficultyTierLabel = difficultyTier
    ? `${difficultyTier.charAt(0)}${difficultyTier.slice(1).toLowerCase()} difficulty`
    : undefined;
  const sessionSourceLabel = difficultyTierLabel ?? playlistName;
  const playlistColor = difficultyTierLabel ? undefined : firstPlaylist?.color;
  const songCount = difficultyTierLabel ? 0 : playlists.reduce((total, playlist) => total + playlist.songCount, 0);
  const showsIntro = !isIntroDismissed && turnNumber === FIRST_TURN_NUMBER && isAwaitingPlacement;
  const introEndsAt = currentRound?.placementEndsAt
    ? new Date(Date.parse(currentRound.placementEndsAt) - PLACEMENT_WINDOW_MILLISECONDS + ROUND_INTRO_MILLISECONDS).toISOString()
    : undefined;
  const turnNoticePlayer = isTurnNoticeVisible ? activePlayer : undefined;
  const winningBet = isRevealed && !currentRound?.placementCorrect
    ? bets.find((bet) => bet.position !== undefined && isGapCorrectForYear(cards, bet.position, currentRound?.revealedYear))
    : undefined;
  const cardWinner = isRevealed && currentRound?.placementCorrect ? activePlayer : players.find((player) => player.id === winningBet?.playerId);
  const nextTurn = predictNextTurn(players, currentRound?.activePlayerId, currentRound?.djPlayerId, session.djMode);

  function positionPlacementGhost(clientX: number, clientY: number) {
    const ghost = placementGhostReference.current;
    if (!ghost) return;
    ghost.style.transform = `translate3d(${clientX}px, ${clientY}px, 0)`;
  }

  function startPlacementDrag(event: ReactPointerEvent<HTMLElement>) {
    if (!isActivePlayer || !isAwaitingPlacement || isPlacementPending) return;
    event.preventDefault();
    shouldRestoreTimelineFocusReference.current = false;
    placementPointerReference.current = { clientX: event.clientX, clientY: event.clientY };
    positionPlacementGhost(event.clientX, event.clientY);
    placementHoverGapReference.current = droppedGap;
    setPlacementDrag({ hoverGap: droppedGap });
    const fractions = placementPreviewFractions(trackReference.current, event.clientX, event.clientY, draggedCardLiftPixels);
    if (!fractions) return;
    previewThrottleReference.current?.sendNow({ position: droppedGap, ...fractions, phase: PLACEMENT_PREVIEW_DRAGGING_PHASE });
  }

  function moveDroppedCard(event: KeyboardEvent<HTMLElement>) {
    if (!isActivePlayer || !isAwaitingPlacement || isPlacementPending) return;
    const lastGap = cards.length;
    if (event.key === "Escape") {
      if (droppedGap === null) return;
      event.preventDefault();
      shouldFocusHandCardReference.current = true;
      setDroppedGap(null);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (droppedGap === null) {
        shouldRestoreTimelineFocusReference.current = true;
        setDroppedGap(lastGap);
      } else {
        lockInButtonReference.current?.focus();
      }
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      const nextGap = Math.max(0, (droppedGap ?? lastGap) - 1);
      if (nextGap !== droppedGap) {
        shouldRestoreTimelineFocusReference.current = true;
        setDroppedGap(nextGap);
      }
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      const nextGap = Math.min(lastGap, (droppedGap ?? lastGap) + 1);
      if (nextGap !== droppedGap) {
        shouldRestoreTimelineFocusReference.current = true;
        setDroppedGap(nextGap);
      }
    }
  }

  function startBetDrag(event: ReactPointerEvent<HTMLElement>) {
    if (!canStakeBet) return;
    event.preventDefault();
    betPointerReference.current = { clientX: event.clientX, clientY: event.clientY };
    setBetDrag({ pointerX: event.clientX, pointerY: event.clientY, hoverGap: stagedBetGap });
  }

  // The leave endpoint removes the player from the session and the group in one step.
  function leaveGame() {
    if (sessionGroupId === undefined) return;
    const leavingGroupId = sessionGroupId;
    hasLeftGameReference.current = true;
    setHasLeftGame(true);
    leaveSession.mutate({ sessionId }, {
      onSuccess: () => {
        queryClient.removeQueries({ queryKey: getGetActiveMembershipQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getGetActiveMembershipQueryKey() });
        queryClient.removeQueries({ queryKey: getGetSessionQueryKey(sessionId) });
        queryClient.removeQueries({ queryKey: getGetGroupQueryKey(leavingGroupId) });
        router.push("/playlists");
      },
      onError: (error) => {
        hasLeftGameReference.current = false;
        setHasLeftGame(false);
        toast.error(mutationErrorMessage(error));
      },
    });
  }

  function lockIn() {
    if (droppedGap === null || isPlacementPending) return;
    const roundId = currentRound?.id;
    if (realtime.placeCard(droppedGap)) {
      playLockInSound();
      setFeedbackMessage("");
      if (roundId !== undefined) setPendingPlacementRoundId(roundId);
    } else {
      setFeedbackMessage("The game connection is not ready. Try again in a moment.");
    }
  }

  function submitGuess(field: "artist" | "title") {
    const value = field === "artist" ? artistGuess : titleGuess;
    if (!value.trim()) return;
    const isSent = field === "artist" ? realtime.submitGuess(value, "") : realtime.submitGuess("", value);
    if (isSent) {
      lastArtistGuessReference.current = field === "artist";
      if (field === "artist") {
        pendingArtistGuessReference.current = { roundId: currentRound?.id, value };
        setArtistGuess("");
      } else {
        pendingTitleGuessReference.current = { roundId: currentRound?.id, value };
        setTitleGuess("");
      }
      setIsGuessResultCorrect(null);
      setFeedbackMessage("Checking your guess…");
    } else {
      setFeedbackMessage("The game connection is not ready. Try again in a moment.");
    }
  }

  function skipBetting() {
    const roundId = currentRound?.id;
    if (realtime.skipBetting()) {
      if (roundId !== undefined) setPendingSkipBettingRoundId(roundId);
    } else {
      setFeedbackMessage("The game connection is not ready. Try again in a moment.");
    }
  }

  const slots = new Map<number, ReactNode>();
  const slotKeys = new Map<number, string>();
  const floatingGapIndices = new Set<number>();
  if (isAwaitingPlacement && isActivePlayer) {
    if (placementDrag?.hoverGap !== null && placementDrag?.hoverGap !== undefined) {
      slots.set(placementDrag.hoverGap, <PlacementLandingLine />);
      slotKeys.set(placementDrag.hoverGap, "landing-line");
      floatingGapIndices.add(placementDrag.hoverGap);
    } else if (!placementDrag && droppedGap !== null) {
      slots.set(droppedGap, <div data-timeline-focus="" className="gameplay-placed-tilt relative z-10">
        <div className={prefersReducedMotion ? undefined : "gameplay-placed-wobble"}>
          <MysteryCard isInteractive levelsSource={audioLevelsSource} label={PLACED_CARD_LABEL} onPointerDown={startPlacementDrag} onKeyDown={moveDroppedCard} className="gameplay-placed-card" />
        </div>
      </div>);
      slotKeys.set(droppedGap, "dropped-card");
    }
    if (!placementDrag) {
      for (let gapIndex = 0; gapIndex <= cards.length; gapIndex += 1) {
        if (gapIndex === droppedGap) continue;
        slots.set(gapIndex, <GapClickTarget label={gapPlacementLabel(cards, gapIndex)} onSelect={() => {
          shouldRestoreTimelineFocusReference.current = true;
          setDroppedGap(gapIndex);
        }} />);
        slotKeys.set(gapIndex, `gap-click-${gapIndex}`);
        floatingGapIndices.add(gapIndex);
      }
    }
  }
  if (isAwaitingPlacement && !isActivePlayer && spectatorPreviewGap !== null && spectatorPreview?.phase !== PLACEMENT_PREVIEW_DROPPED_PHASE) {
    slots.set(spectatorPreviewGap, <DashedGap />);
    floatingGapIndices.add(spectatorPreviewGap);
  }
  if (isAwaitingPlacement && !isActivePlayer && spectatorPreviewGap !== null && spectatorPreview?.phase === PLACEMENT_PREVIEW_DROPPED_PHASE) {
    slots.set(spectatorPreviewGap, <div data-timeline-focus=""><MysteryCard levelsSource={audioLevelsSource} /></div>);
    slotKeys.set(spectatorPreviewGap, "spectator-dropped-card");
  }
  if (isLocked && !isRevealed && placedPosition !== undefined) slots.set(placedPosition, <div data-timeline-focus=""><QuestionCard className={prefersReducedMotion ? undefined : "gameplay-locked-card"} /></div>);
  if (isRevealed && placedPosition !== undefined) {
    slots.set(placedPosition, <div data-timeline-focus="" className="relative">
      <SongCard artist={currentRound?.revealedArtist} title={currentRound?.revealedTitle} year={currentRound?.revealedYear} color={currentRound?.revealedColor} className={`gameplay-reveal-flip ${currentRound?.placementCorrect ? "" : "opacity-70"}`} />
      <span className={`absolute -right-2 -top-2 flex size-8 items-center justify-center rounded-full border-[3px] border-background ${currentRound?.placementCorrect ? "bg-green" : "bg-destructive"}`}>{currentRound?.placementCorrect ? <Check className="size-4 text-[#11111b]" strokeWidth={3} /> : <X className="size-4 text-[#11111b]" strokeWidth={3} />}</span>
    </div>);
  }
  if (isLocked) {
    bets.forEach((bet) => {
      if (bet.position === undefined) return;
      const bettor = players.find((player) => player.id === bet.playerId);
      slots.set(bet.position, <BetCoin bettorName={bettor?.displayName} colorIndex={colorIndexOf(bettor)} />);
    });
  }
  const stakeGap = betDrag ? betDrag.hoverGap : stagedBetGap;
  if ((canStakeBet || isBetPending) && stakeGap !== null) slots.set(stakeGap, <DashedGap tone="green" isSmall>{betDrag ? null : <Coin size="small" className="gameplay-wobble" />}</DashedGap>);

  const tiltGapIndex = isAwaitingPlacement ? (isActivePlayer ? placementDrag?.hoverGap ?? null : spectatorPreviewGap) : null;
  const canCurrentViewerBet = canStakeBet || isBetPending || Boolean(myBet);
  const isTimelineDimmed = (isAwaitingPlacement && !isActivePlayer) || (isLocked && !isRevealed && !canCurrentViewerBet);
  const focusKey = isRevealed ? `revealed-${currentRound?.id}` : isLocked ? `locked-${currentRound?.id}` : droppedGap !== null && !placementDrag ? `dropped-${droppedGap}` : null;

  let statusDetail: ReactNode = `Target: ${pluralize(winConditionCardCount, "card")}. Everyone finishes the round.`;
  let statusLabel: ReactNode = null;
  let statusClassName = "text-primary";
  if (isAwaitingPlacement) {
    if (isActivePlayer && placementDrag) statusLabel = "Placing your card...";
    else if (isActivePlayer && droppedGap !== null) { statusDetail = "You can still drag it to a different spot"; statusLabel = "Confirm your placement"; }
    else if (isActivePlayer) statusLabel = "Your turn";
    else if (isDj) { statusDetail = `${activePlayer?.displayName ?? "The active player"} is placing their card once the song starts`; statusLabel = "You're the DJ"; statusClassName = "text-accent"; }
    else { statusDetail = <><b className="text-foreground">{activePlayer?.displayName ?? "A player"}</b> is placing their card</>; statusLabel = `${activePlayer?.displayName ?? "A player"}'s turn`; statusClassName = "text-muted-foreground"; }
  } else if (roundStatus === COUNTDOWN_STATUS) {
    if (isActivePlayer) { statusDetail = null; statusLabel = <span className="flex items-center gap-2 font-sans text-xs font-semibold text-green">Card locked in<StatusDot /><span className="flex items-center gap-1 text-muted-foreground"><VolumeX className="size-3.5" />Audio stopped</span></span>; }
    else if (canStakeBet) { statusDetail = "Get in position, you can't drop it until betting opens"; statusLabel = "Betting opens soon"; }
    else statusLabel = "Betting opens soon";
  } else if (roundStatus === BETTING_STATUS) {
    statusClassName = "text-destructive";
    statusLabel = "Betting window";
    if (isActivePlayer) statusDetail = "You can't bet on your own card";
    else if (myBet || isBetPending) statusDetail = "You staked your token";
    else if (canStakeBet) statusDetail = "Drag a token into a gap you think is right";
    else if (isDj) statusDetail = "The DJ sits out the betting";
    else statusDetail = "No tokens to bet this round";
  } else if (isRevealed) {
    statusDetail = null;
    statusClassName = currentRound?.placementCorrect ? "text-green" : "text-destructive";
    statusLabel = <span className="flex items-center gap-1.5 font-sans text-xs font-semibold">{currentRound?.placementCorrect ? <Check className="size-3.5" strokeWidth={3} /> : <X className="size-3.5" strokeWidth={3} />}{currentRound?.placementCorrect ? "Correct! Card locked in" : "Wrong spot"}</span>;
  }

  let caption: ReactNode = null;
  if (isAwaitingPlacement && isActivePlayer && placementDrag?.hoverGap !== null && placementDrag?.hoverGap !== undefined) caption = <GapCaption verb="Dropping" cards={cards} gapIndex={placementDrag.hoverGap} />;
  else if (isAwaitingPlacement && isActivePlayer && droppedGap !== null && !placementDrag) caption = <GapCaption verb="Placed" cards={cards} gapIndex={droppedGap} />;
  else if (isAwaitingPlacement && !isActivePlayer && !isDj) caption = "Watching live. It's not your turn to place a card.";
  else if ((canStakeBet || isBetPending) && stakeGap !== null) caption = <GapCaption verb={roundStatus === BETTING_STATUS ? "Staking" : "Lining up"} cards={cards} gapIndex={stakeGap} />;
  else if (isLocked && !isRevealed && myBet?.position !== undefined) caption = <GapCaption verb="You staked" cards={cards} gapIndex={myBet.position} />;
  else if (isLocked && !isRevealed && bets.length > 0) caption = `${bets.length === 1 ? "One token is" : `${bets.length} tokens are`} staked on this card.`;
  else if (isRevealed) {
    const isWinnerTimelineScored = roundStatus === SCORED_STATUS;
    const winnerCardCount = (cardWinner?.timeline?.length ?? 0) + (isWinnerTimelineScored ? 0 : 1);
    caption = cardWinner
      ? <><b className="text-foreground">{cardWinner.displayName}</b> {cardWinner.id === activePlayer?.id ? "takes" : "steals"} the card. {winnerCardCount} of {winConditionCardCount} to win.</>
      : "Nobody called it. The card is discarded.";
  }

  let aboveTimeline: ReactNode = null;
  if (isAwaitingPlacement && isActivePlayer && droppedGap === null && !placementDrag) {
    aboveTimeline = <ActivePlacementHand idleCardReference={idleCardReference} levelsSource={audioLevelsSource} onPointerDown={startPlacementDrag} onKeyDown={moveDroppedCard} />;
  } else if (isAwaitingPlacement && isDj) {
    aboveTimeline = <DjPlayInstructions linkOut={linkOutForRound(linkOutQuery.data, currentRound?.id)} isCapturing={songMesh.isCapturing} userAgent={typeof navigator === "undefined" ? "" : navigator.userAgent} />;
  } else if (roundStatus === COUNTDOWN_STATUS) {
    if (!isPaused) {
      const secondsLeft = secondsUntil(currentRound?.countdownEndsAt, now);
      const ringFraction = fractionRemaining(currentRound?.countdownEndsAt, LOCK_IN_COUNTDOWN_MILLISECONDS, now);
      const countdownDeadlineMilliseconds = currentRound?.countdownEndsAt ? Date.parse(currentRound.countdownEndsAt) : undefined;
      const elapsedMilliseconds = countdownDeadlineMilliseconds === undefined
        ? 0
        : Math.min(LOCK_IN_COUNTDOWN_MILLISECONDS, Math.max(0, LOCK_IN_COUNTDOWN_MILLISECONDS - (countdownDeadlineMilliseconds - now)));
      const ringStyle = prefersReducedMotion
        ? { strokeDashoffset: COUNTDOWN_RING_CIRCUMFERENCE * (1 - ringFraction) }
        : {
            strokeDashoffset: 0,
            animation: `gameplay-ring-drain ${LOCK_IN_COUNTDOWN_MILLISECONDS}ms linear forwards`,
            animationDelay: `-${elapsedMilliseconds}ms`,
            ["--ring-circumference" as string]: `${COUNTDOWN_RING_CIRCUMFERENCE}`,
          };
      aboveTimeline = <div className="relative size-14" aria-label={`Betting opens in ${secondsLeft}`}>
        <svg viewBox={`0 0 ${COUNTDOWN_RING_SIZE} ${COUNTDOWN_RING_SIZE}`} className="size-full -rotate-90" aria-hidden="true">
          <circle cx={COUNTDOWN_RING_CENTER} cy={COUNTDOWN_RING_CENTER} r={COUNTDOWN_RING_RADIUS} fill="none" strokeWidth="5" className="stroke-card" />
          <circle cx={COUNTDOWN_RING_CENTER} cy={COUNTDOWN_RING_CENTER} r={COUNTDOWN_RING_RADIUS} fill="none" strokeWidth="5" strokeLinecap="round" strokeDasharray={COUNTDOWN_RING_CIRCUMFERENCE} className="stroke-primary" style={ringStyle as CSSProperties} />
        </svg>
        <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center font-display text-lg tabular-nums text-foreground">{Math.max(secondsLeft, 1)}</span>
      </div>;
    }
  } else if (roundStatus === BETTING_STATUS) {
    if (!isPaused) {
      aboveTimeline = <div className="flex flex-col items-center gap-1.5">
        <span className="gameplay-timer-blink font-display text-[28px] tabular-nums text-destructive">{formatClock(secondsUntil(currentRound?.bettingWindowEndsAt, now))}</span>
        <span className="text-[11px] font-bold uppercase tracking-[2px] text-muted-foreground">Betting closes</span>
        {hasSkippedBetting ? <span className="mt-1 text-[11px] text-muted-foreground">Skipped. Waiting for the others.</span> : null}
        {canSkipBetting ? <button type="button" onClick={skipBetting} disabled={isSkipBettingPending} className="mt-1 rounded-full border-2 border-border bg-card px-3.5 py-1 text-[11px] font-semibold text-card-foreground transition-colors hover:border-primary disabled:cursor-not-allowed disabled:opacity-60">{isSkipBettingPending ? "Skipping…" : "Skip betting"}</button> : null}
      </div>;
    }
  } else if (isRevealed && currentRound?.nextRoundStartsAt) {
    const revealFraction = fractionRemaining(currentRound.nextRoundStartsAt, REVEAL_HOLD_MILLISECONDS, now);
    const revealDeadlineMilliseconds = Date.parse(currentRound.nextRoundStartsAt);
    const revealElapsedMilliseconds = Number.isFinite(revealDeadlineMilliseconds)
      ? Math.min(REVEAL_HOLD_MILLISECONDS, Math.max(0, REVEAL_HOLD_MILLISECONDS - (revealDeadlineMilliseconds - now)))
      : 0;
    const revealBarStyle = prefersReducedMotion
      ? { transform: `scaleX(${revealFraction})` }
      : { animation: `gameplay-progress-drain ${REVEAL_HOLD_MILLISECONDS}ms linear forwards`, animationDelay: `-${revealElapsedMilliseconds}ms` };
    aboveTimeline = <div className="flex flex-col items-center gap-3.5">
      <span className="text-xs font-bold uppercase tracking-[2px] text-muted-foreground">Next turn starts in</span>
      <div className="flex items-center gap-7 rounded-full border-2 border-border bg-card px-7 py-3.5 shadow-[4px_4px_0_var(--shadow-color)]">
        <RolePill label="DJ" name={nextTurn.nextDj?.displayName} colorIndex={colorIndexOf(nextTurn.nextDj)} size="large" />
        <span className="h-[30px] w-px bg-border" />
        <RolePill label="Turn" name={nextTurn.nextActive?.displayName} colorIndex={colorIndexOf(nextTurn.nextActive)} size="large" />
      </div>
      {!isPaused ? <div className="h-1.5 w-[220px] overflow-hidden rounded-full bg-border">
        <div className="h-full w-full origin-left rounded-full bg-primary" style={revealBarStyle} />
      </div> : null}
    </div>;
  }

  const isArtistGuessClosed = Boolean(guessState?.artistGuessingClosed);
  const isTitleGuessClosed = Boolean(guessState?.titleGuessed);
  const artistPlaceholder = isArtistGuessClosed
    ? `Artists: ${guessState?.correctArtistCount ?? 0} of ${guessState?.artistCount ?? 0}`
    : (guessState?.correctArtistCount ?? 0) > 0 ? "Guess another artist" : "Guess the artist";
  const titlePlaceholder = isTitleGuessClosed ? (guessState?.titleCorrect ? "Title guessed" : "Title missed") : "Guess the title";
  const guessFields = <>
    <GuessPill icon={<UserRound className="size-[18px] shrink-0" />} placeholder={artistPlaceholder} label="Guess the artist" sendLabel="Send artist guess" value={artistGuess} onChange={setArtistGuess} onSubmit={() => submitGuess("artist")} isClosed={isArtistGuessClosed} />
    <GuessPill icon={<Music2 className="size-[18px] shrink-0" />} placeholder={titlePlaceholder} label="Guess the title" sendLabel="Send title guess" value={titleGuess} onChange={setTitleGuess} onSubmit={() => submitGuess("title")} isClosed={isTitleGuessClosed} />
  </>;
  const shouldShowGuessFields = isAwaitingPlacement && !isDj;
  const isLockInVisible = isAwaitingPlacement && isActivePlayer && droppedGap !== null && !placementDrag;
  let belowFieldsMessage: ReactNode = null;
  if (isAwaitingPlacement && !isDj) {
    belowFieldsMessage = <p>{isActivePlayer ? "One title guess. Artists one at a time: a wrong artist ends artist guessing. The title plus one artist earns a token." : "Anyone can guess, anytime, no matter whose turn it is."}</p>;
  } else if (isRevealed) {
    belowFieldsMessage = <p className="flex items-center justify-center gap-2"><Lock className="size-3.5" aria-hidden="true" />Round closed. Next card is dealt in a moment.</p>;
  } else if (isLocked && !isDj) {
    belowFieldsMessage = <p className="flex items-center justify-center gap-2"><Lock className="size-3.5" aria-hidden="true" />Guessing is closed for this card</p>;
  }

  const isSittingOut = isActivePlayer && (roundStatus === COUNTDOWN_STATUS || roundStatus === BETTING_STATUS);
  const stackPlayers = players.slice(0, STACK_VISIBLE_AVATARS);
  const overflowingPlayers = Math.max(0, players.length - stackPlayers.length);
  const unreadBadgeText = unreadChatCount > CHAT_BADGE_MAXIMUM_COUNT ? `${CHAT_BADGE_MAXIMUM_COUNT}+` : String(unreadChatCount);
  const chatButtonLabel = unreadChatCount > 0 ? `Chat, ${unreadChatCount} unread` : isChatOpen ? "Close chat" : "Open chat";
  const turnNoticeText = turnNoticePlayer ? (turnNoticePlayer.id === currentPlayer?.id ? "Your turn: get ready" : `${turnNoticePlayer.displayName ?? "A player"}'s turn: get ready`) : "";
  let liveAnnouncement = "";
  if (isTurnNoticeVisible && turnNoticePlayer) liveAnnouncement = `${turnNoticeText} Round ${roundNumber}`;
  else if (correctGuessToast && correctGuessToast.playerId !== currentPlayer?.id) liveAnnouncement = correctGuessHeadline(correctGuessToast);
  else if (feedbackMessage) liveAnnouncement = feedbackMessage;
  let turnDeadline: string | undefined;
  if (roundStatus === AWAITING_PLACEMENT_STATUS) turnDeadline = currentRound?.placementEndsAt;
  else if (roundStatus === COUNTDOWN_STATUS) turnDeadline = currentRound?.countdownEndsAt;
  else if (roundStatus === BETTING_STATUS) turnDeadline = currentRound?.bettingWindowEndsAt;
  else if (isRevealed) turnDeadline = currentRound?.nextRoundStartsAt;
  const turnSecondsLeft = turnDeadline ? Math.max(0, secondsUntil(turnDeadline, now)) : undefined;

  function toggleChat() {
    if (!isChatOpen) markChatRead?.();
    setIsChatOpen(!isChatOpen);
  }

  return <main ref={setScreenElement} style={{ [CARD_SIZE_VARIABLE]: `${cardSizePixels}px`, [HIDDEN_CARD_SIZE_VARIABLE]: `${hiddenCardSizePixels}px` } as CSSProperties} className="relative flex h-full min-h-0 flex-col gap-4 [@media(max-height:780px)]:gap-2 [@media(max-height:480px)]:gap-2 overflow-hidden pb-[max(1.5rem,env(safe-area-inset-bottom))] [@media(max-height:780px)]:pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))] pt-[max(1.5rem,env(safe-area-inset-top))] [@media(max-height:780px)]:pt-[max(0.75rem,env(safe-area-inset-top))]">
    <div className="contents" inert={isPaused}>
      {showsIntro ? <RoundIntro winConditionCardCount={winConditionCardCount} roundNumber={roundNumber} countdownSeconds={ROUND_INTRO_SECONDS} endsAt={introEndsAt} dj={{ name: djPlayer?.displayName, colorIndex: colorIndexOf(djPlayer) }} activePlayer={{ name: activePlayer?.displayName, colorIndex: colorIndexOf(activePlayer) }} onFinished={dismissIntro} /> : null}
      <header className="absolute inset-x-4 top-6 z-20 flex h-12 items-center justify-between gap-3.5 xl:inset-x-6">
        <div className="relative z-10 ml-[60px] min-w-0 xl:ml-0">
          <h1 className="font-display text-[28px] leading-none text-foreground [text-shadow:3px_3px_0_var(--text-shadow-on-page)] [@media(max-height:480px)]:text-xl">Round {roundNumber}</h1>
          <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="size-3 rounded-[4px]" style={{ background: playlistColor ? (playlistColor.startsWith("#") ? playlistColor : `#${playlistColor}`) : "var(--accent)" }} />
            <span className="max-w-[160px] truncate font-semibold text-card-foreground">{sessionSourceLabel}</span>
            {songCount > 0 ? <><StatusDot /><span>{pluralize(songCount, "song")}</span></> : null}
            <span className={`ml-1 size-2 rounded-full ${realtime.connectionState === "connected" ? "bg-green" : "bg-muted-foreground"}`} role="img" aria-label={`Session connection ${realtime.connectionState}`} />
          </div>
          {currentPlayer ? <div className="mt-1"><AudioShareWarning canShareAudio={isSharingTabAudioSupported} isDj={isDj} djCanShareAudio={djPlayer?.canDj} /></div> : null}
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col items-center gap-1">
          <div className={`pointer-events-auto inline-flex h-12 items-center gap-3 whitespace-nowrap rounded-full border-2 border-peach bg-card px-6 font-display text-[17px] ${statusClassName}`}>
            <span role="status" aria-live="polite" className="sr-only">{liveAnnouncement}</span>
            <span className="flex items-center gap-2">{statusLabel}</span>
            {turnSecondsLeft !== undefined && !isPaused ? <b className="font-sans text-xl font-bold tabular-nums text-foreground">{formatClock(turnSecondsLeft)}</b> : null}
          </div>
          {statusDetail ? <span className="max-w-[min(520px,calc(100vw-2rem))] px-2 text-center text-[11px] text-muted-foreground">{statusDetail}</span> : null}
        </div>
        <div className="relative z-10 ml-auto flex items-center gap-3.5">
          <div ref={volumeControlReference} className="relative">
            <button type="button" onClick={() => setIsVolumeOpen((isOpen) => !isOpen)} aria-label="Song volume" aria-expanded={isVolumeOpen} className="flex size-12 items-center justify-center rounded-full border-2 border-border bg-card text-card-foreground shadow-[4px_4px_0_rgba(0,0,0,0.3)] transition-colors hover:border-primary">
              {songVolume > MINIMUM_SONG_VOLUME_PERCENT ? <Volume2 className="size-[22px]" aria-hidden="true" /> : <VolumeX className="size-[22px]" aria-hidden="true" />}
            </button>
            {isVolumeOpen ? <div className="absolute right-0 top-full z-30 mt-2 flex w-56 items-center gap-2.5 rounded-full border-2 border-border bg-card px-4 py-2.5 shadow-[4px_4px_0_var(--shadow-color)]">
              <VolumeX className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input type="range" aria-label="Song volume" min={MINIMUM_SONG_VOLUME_PERCENT} max={MAX_SONG_VOLUME_PERCENT} value={songVolume} onChange={(event) => setSongVolume(Number(event.target.value))} className="h-1 min-w-0 flex-1 cursor-pointer accent-primary" />
            </div> : null}
          </div>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button type="button" disabled={leaveSession.isPending} aria-label="Leave game" className="flex size-12 items-center justify-center rounded-full border-2 border-destructive bg-transparent text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-60">
                {leaveSession.isPending ? <Loader2 className="size-[22px] animate-spin" aria-hidden="true" /> : <LogOut className="size-[22px]" aria-hidden="true" />}
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Leave this game?</AlertDialogTitle>
                <AlertDialogDescription>The game carries on without you and you leave the group. You can rejoin the group later with its invite link or code once the game is over.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Stay</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={leaveGame}>Leave game</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </header>

      {turnNoticePlayer && !showsIntro ? <div className={`absolute left-1/2 top-[88px] z-30 flex w-[min(520px,calc(100vw-2rem))] -translate-x-1/2 items-center justify-between gap-4 rounded-full border-[3px] border-primary bg-card px-5 py-2.5 shadow-[4px_4px_0_var(--shadow-color)] ${prefersReducedMotion ? "" : "animate-in fade-in-0 slide-in-from-top-2"}`}>
        <span className="flex min-w-0 items-center gap-3"><Bell className="size-5 shrink-0 text-primary" aria-hidden="true" /><span className="truncate text-sm font-bold text-primary">{turnNoticeText}</span></span>
        <span className="shrink-0 text-xs text-muted-foreground">Round {roundNumber}</span>
      </div> : null}

      {correctGuessToast && correctGuessToast.playerId !== currentPlayer?.id ? <div data-correct-guess-toast className={`absolute right-4 top-[84px] z-30 flex max-w-[calc(100vw-2rem)] items-center gap-2.5 rounded-2xl border-2 border-border bg-card px-4 py-2.5 shadow-[4px_4px_0_var(--shadow-color)] xl:right-6 ${prefersReducedMotion ? "" : "animate-in fade-in-0 slide-in-from-right-4"}`}>
        <PlayerAvatar name={correctGuessToast.displayName} colorIndex={Math.max(0, players.findIndex((player) => player.id === correctGuessToast.playerId))} />
        <span className="text-xs font-bold text-card-foreground">{correctGuessHeadline(correctGuessToast)}</span>
        <Check className="size-4 text-green" strokeWidth={3} aria-hidden="true" />
      </div> : null}
      {songMesh.isPlaybackBlocked ? <button type="button" onClick={songMesh.resumePlayback} className="absolute left-4 top-[84px] z-30 inline-flex items-center gap-2 rounded-full border-2 border-primary bg-card px-4 py-2 text-xs font-semibold text-primary shadow-[3px_3px_0_var(--shadow-color)] transition-transform hover:-translate-y-0.5 xl:left-6"><Volume2 className="size-3.5" aria-hidden="true" />Click to enable sound</button> : null}

      <section className="absolute inset-0 grid grid-cols-1 grid-rows-[1fr_auto_1fr] overflow-hidden px-1" aria-label="Game stage">
        <div className="relative z-30 flex min-w-0 flex-col items-center justify-end gap-3 pb-1 [@media(max-height:780px)]:gap-1.5">
          {aboveTimeline}
        </div>
        <div className="relative w-full justify-self-center">
          {currentRound ? <GameplayTimeline cards={cards} slots={slots} slotKeys={slotKeys} floatingGapIndices={floatingGapIndices} tiltGapIndex={tiltGapIndex} focusKey={focusKey} isDimmed={isTimelineDimmed} trackReference={trackReference} /> : <p className="py-12 text-center text-sm text-muted-foreground">Your timeline will appear when the round starts.</p>}
          {spectatorCardPreview ? <SpectatorCardPreview preview={spectatorCardPreview} levelsSource={audioLevelsSource} horizontalFraction={spectatorCardX} verticalFraction={spectatorCardY} isReducedMotion={prefersReducedMotion} /> : null}
        </div>
        <div />
        {(caption || feedbackMessage) ? <div className="pointer-events-none absolute bottom-[84px] left-1/2 z-20 flex w-[min(460px,calc(100vw-2rem))] -translate-x-1/2 flex-col items-center gap-2 text-center">
          {caption ? <p className="text-xs text-muted-foreground">{caption}</p> : null}
          {feedbackMessage ? <p key={guessFeedbackSequence} data-feedback-toast aria-hidden="true" className={`rounded-full border-2 border-border bg-card px-4 py-1.5 text-xs shadow-[3px_3px_0_var(--shadow-color)] ${isGuessResultCorrect === true ? "font-semibold text-green" : isGuessResultCorrect === false ? "incorrect-guess-feedback text-destructive" : "text-muted-foreground"}`}>{feedbackMessage}</p> : null}
        </div> : null}
      </section>

      {shouldShowGuessFields ? <div className="absolute inset-x-4 top-[619px] z-10 flex justify-center gap-3 xl:top-[612px]">
        {guessFields}
      </div> : null}
      {isLockInVisible ? <button ref={lockInButtonReference} type="button" onClick={lockIn} disabled={isPlacementPending} className="absolute left-1/2 top-[683px] z-10 inline-flex min-h-[52px] w-[180px] -translate-x-1/2 items-center justify-center gap-2 rounded-full bg-primary px-0 font-display text-[17px] text-primary-foreground shadow-[4px_4px_0_rgba(0,0,0,0.4)] disabled:cursor-not-allowed disabled:opacity-60 xl:top-[672px] xl:min-h-12">
        <Lock className="size-4" strokeWidth={2.5} aria-hidden="true" />{isPlacementPending ? "Locking in…" : "Lock in answer"}
      </button> : null}
      <div className="absolute left-1/2 top-[741px] z-10 w-[min(420px,calc(100vw-2rem))] -translate-x-1/2 text-center text-[11px] text-muted-foreground xl:top-[728px]">{belowFieldsMessage}</div>


      <footer className="absolute inset-x-4 bottom-6 z-20 flex h-12 items-center justify-between gap-3.5 xl:inset-x-6">
        <div ref={playersPanelReference} className="relative flex items-center">
          <button type="button" onClick={() => setIsPlayersPanelOpen((isOpen) => !isOpen)} aria-label={`Players (${players.length})`} aria-expanded={isPlayersPanelOpen} className={`inline-flex min-h-12 items-center rounded-full p-0 ${isPlayersPanelOpen ? "bg-card" : ""}`}>
            {stackPlayers.map((player, playerIndex) => <PlayerAvatar key={player.id ?? playerIndex} name={player.displayName} colorIndex={colorIndexOf(player)} className={`size-11 border-[3px] border-background text-base ${playerIndex > 0 ? "-ml-2.5" : ""} ${player.id === activePlayer?.id ? "relative z-[1] shadow-[0_0_0_3px_var(--peach)]" : ""}`} />)}
            {overflowingPlayers > 0 ? <span className="flex size-11 items-center justify-center rounded-full border-[3px] border-background bg-border text-xs font-display text-foreground -ml-2.5">+{overflowingPlayers}</span> : null}
          </button>
          {isPlayersPanelOpen ? <section aria-label="Players" className="absolute bottom-[calc(100%+12px)] left-0 z-30 w-[460px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[18px] border-[3px] border-sidebar bg-card shadow-[6px_6px_0_rgba(0,0,0,0.4)]">
            <div className="grid grid-cols-[minmax(0,1fr)_repeat(4,60px)] items-end border-b-2 border-background px-3 pb-2 pl-4 pt-3 text-center text-xs text-muted-foreground">
              <span className="text-left font-display text-card-foreground">Players ({players.length})</span>
              <span className="flex flex-col items-center gap-1"><Square className="size-4" aria-hidden="true" />Cards</span>
              <span className="flex flex-col items-center gap-1"><UserRound className="size-4" aria-hidden="true" />Artists</span>
              <span className="flex flex-col items-center gap-1"><Music2 className="size-4" aria-hidden="true" />Songs</span>
              <span className="flex flex-col items-center gap-1"><Coins className="size-4" aria-hidden="true" />Tokens</span>
            </div>
            {players.map((player) => <div key={player.id} className="grid h-14 grid-cols-[minmax(0,1fr)_repeat(4,60px)] items-center border-b border-background px-3 pl-4 text-center last:border-b-0">
              <span className="flex min-w-0 items-center gap-2 text-left text-sm font-semibold text-card-foreground">
                <PlayerAvatar name={player.displayName} colorIndex={colorIndexOf(player)} className="size-[30px] text-xs" />
                <span className="truncate">{player.displayName}</span>
                {isGroupAdmin(player) ? <span title="Group admin" aria-label="Group admin" role="img" className="flex shrink-0 text-peach"><Crown className="size-3.5" aria-hidden="true" /></span> : null}
                {player.id === activePlayer?.id ? <span className="shrink-0 rounded-full bg-peach px-[7px] py-px text-xs font-bold text-peach-foreground">Turn</span> : null}
                {player.id === djPlayer?.id ? <span className={`shrink-0 rounded-full px-[7px] py-px text-xs font-bold ${avatarForegroundColorClass(colorIndexOf(player))} ${avatarColorClass(colorIndexOf(player))}`}>DJ</span> : null}
              </span>
              <span className="font-display text-xl tabular-nums text-card-foreground">{player.timeline?.length ?? 0}</span>
              <span className="font-display text-base tabular-nums text-green">{player.totalArtistsGuessed ?? 0}</span>
              <span className="font-display text-base tabular-nums text-blue">{player.totalTitlesGuessed ?? 0}</span>
              <span className="font-display text-base tabular-nums text-warning">{player.tokenCount ?? 0}</span>
            </div>)}
          </section> : null}
        </div>
        <div className="flex items-center gap-4">
          <div className="relative">
            {isChatOpen ? <GroupChatOverlay floating floatingAlign="right" groupId={session.groupId ?? 0} connectionState={groupRealtime.connectionState} sendChat={groupRealtime.sendChat} onClose={() => setIsChatOpen(false)} /> : null}
            <button type="button" onClick={toggleChat} aria-label={chatButtonLabel} className={`relative flex size-12 items-center justify-center rounded-full border-2 bg-card transition-colors ${isChatOpen ? "border-primary text-primary" : "border-border text-card-foreground hover:border-primary"}`}>
              <MessageCircle className="size-5" aria-hidden="true" />
              {unreadChatCount > 0 ? <span className="absolute -right-[6px] -top-[6px] min-w-5 rounded-full bg-destructive px-1 text-center text-xs font-bold leading-5 text-[#11111b] tabular-nums">{unreadBadgeText}</span> : null}
            </button>
          </div>
          <div onPointerDown={startBetDrag} className={`ml-auto ${canStakeBet ? "cursor-grab touch-none select-none active:cursor-grabbing" : ""}`} title={canStakeBet ? "Drag a token onto the timeline to bet" : undefined}>
            <TokenPile tokenCount={Math.max(0, tokenCount - (betDrag ? 1 : 0))} label={isSittingOut ? "Sitting out" : "Your tokens"} isDimmed={isSittingOut} earnedTokenRoundId={earnedTokenRoundId} />
          </div>
        </div>
      </footer>

      {placementDrag ? <DraggedPlacementCard ghostReference={placementGhostReference} levelsSource={audioLevelsSource} liftPixels={draggedCardLiftPixels} isReducedMotion={prefersReducedMotion} /> : null}
      {betDrag ? <div className="pointer-events-none fixed left-0 top-0 z-50" style={{ transform: `translate(${betDrag.pointerX}px, ${betDrag.pointerY}px)` }}>
        <div className="-translate-x-1/2 -translate-y-1/2"><Coin size="large" className="gameplay-wobble" /></div>
      </div> : null}
    </div>
    {isPaused ? <AudioPauseOverlay
      waitingForNames={players.filter((player) => player.id !== undefined && pausedForPlayerIds.includes(player.id)).map((player) => player.displayName ?? "A player")}
      isWaitingForCurrentPlayer={isPausedForCurrentPlayer}
      shareTest={sessionAudioShare}
    /> : null}
  </main>;
}

function GuessPill({ icon, placeholder, label, sendLabel, value, onChange, onSubmit, isClosed }: { icon: ReactNode; placeholder: string; label: string; sendLabel: string; value: string; onChange: (value: string) => void; onSubmit: () => void; isClosed: boolean }) {
  return <label className={`flex h-12 w-[calc(50%-6px)] min-w-0 items-center gap-2 rounded-full border-2 border-border bg-card pl-3.5 pr-px text-muted-foreground shadow-[3px_3px_0_rgba(0,0,0,0.3)] md:w-[240px] xl:h-11 xl:w-[220px] xl:pr-0 ${isClosed ? "opacity-60" : ""}`}>
    {icon}
    <input aria-label={label} value={isClosed ? "" : value} disabled={isClosed} onChange={(event) => onChange(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") onSubmit(); }} placeholder={placeholder} className="h-11 min-w-0 flex-1 bg-transparent text-[14px] text-card-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed xl:h-10 xl:text-[15px]" />
    <button type="button" onClick={onSubmit} disabled={isClosed || !value.trim()} aria-label={sendLabel} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-transform enabled:hover:scale-105 disabled:opacity-45 xl:size-10">{isClosed ? <Lock className="size-[18px]" strokeWidth={2.5} aria-hidden="true" /> : <ArrowRight className="size-[18px]" strokeWidth={2.5} aria-hidden="true" />}</button>
  </label>;
}
