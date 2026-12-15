"use client";

import { use, useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { FORBIDDEN_HTTP_STATUS, NOT_FOUND_HTTP_STATUS, queryErrorStatus } from "@/lib/query-error";
import { ArrowDown, ArrowRight, Bell, Check, ExternalLink, Loader2, Lock, LogOut, MessageCircle, Music2, TriangleAlert, UserRound, Volume2, VolumeX, X } from "lucide-react";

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
import { useSessionAudioShare } from "@/hooks/use-session-audio-share";
import { AudioPauseOverlay } from "@/components/audio-check/audio-pause-overlay";
import { shouldSilenceDjForActivePlayer } from "@/hooks/use-voice-mesh";
import { YOUTUBE_LINK_OUT_REL, YOUTUBE_LINK_OUT_TARGET, canShareSongAudio, youtubeLinkOutHref } from "@/lib/youtube-link-out";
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
  isPlacementLocked,
  LOCK_IN_COUNTDOWN_MILLISECONDS,
  REVEAL_HOLD_MILLISECONDS,
  SCORED_STATUS,
  isRoundRevealed,
  predictNextTurn,
  resultsPath,
  secondsUntil,
  timelineBeforeScoredCard,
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
import { CARD_SIZE_VARIABLE, Coin, MysteryCard, PlayerAvatar, QuestionCard, SongCard, TokenPile } from "@/components/gameplay/game-pieces";
import { GameplayTimeline, TIMELINE_CARD_SELECTOR, TIMELINE_FOCUS_SELECTOR } from "@/components/gameplay/gameplay-timeline";
import { RoundIntro } from "@/components/gameplay/round-intro";
import { computeGameplayCardSize } from "@/lib/gameplay-layout";
import { recordServerTime, useServerNow } from "@/lib/server-clock";
import { scrollTimelineAtEdge } from "@/lib/gameplay-drag";
import { pluralize } from "@/lib/pluralize";

const COMPLETED_SESSION_STATUS = "COMPLETED";
const SESSION_GONE_HTTP_STATUS = NOT_FOUND_HTTP_STATUS;
const SESSION_FORBIDDEN_HTTP_STATUS = FORBIDDEN_HTTP_STATUS;
const FIRST_ROUND_NUMBER = 1;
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
const INITIAL_SCREEN_HEIGHT_PIXELS = 800;
const DEFAULT_PREVIEW_HORIZONTAL_FRACTION = 0.5;
const DEFAULT_IDLE_PREVIEW_VERTICAL_FRACTION = -0.4;
const DEFAULT_DRAGGING_PREVIEW_VERTICAL_FRACTION = 0;
const SECONDS_PER_MINUTE = 60;
const PERCENT = 100;
const MINIMUM_SONG_VOLUME_PERCENT = 0;
const COUNTDOWN_RING_SIZE = 56;
const COUNTDOWN_RING_CENTER = COUNTDOWN_RING_SIZE / 2;
const COUNTDOWN_RING_RADIUS = 24;
const COUNTDOWN_RING_CIRCUMFERENCE = 2 * Math.PI * COUNTDOWN_RING_RADIUS;
const TWO_DIGITS = 2;
const ROUND_STARTED_EVENT = "ROUND_STARTED";
const NEXT_ROUND_EVENT = "NEXT_ROUND";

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

type Role = "active" | "dj" | "spectator";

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
  const [cardSizePixels, setCardSizePixels] = useState(() => computeGameplayCardSize(INITIAL_SCREEN_WIDTH_PIXELS, INITIAL_SCREEN_HEIGHT_PIXELS));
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
  const groupRealtime = useGroupRealtime(session?.groupId ?? 0);
  const groupQuery = useGetGroup(session?.groupId ?? 0, { query: { enabled: Boolean(session?.groupId), retry: false } });
  const currentRound = session?.currentRound;
  const roundStatus = currentRound?.status;
  const players = [...(session?.players ?? [])].sort((first, second) => (first.turnOrder ?? 0) - (second.turnOrder ?? 0));
  const currentPlayer = players.find((player) => player.userId === currentUserQuery.data?.id);
  const isDj = currentPlayer?.id !== undefined && currentPlayer.id === currentRound?.djPlayerId;
  const isActivePlayer = currentPlayer?.id !== undefined && currentPlayer.id === currentRound?.activePlayerId;
  const role: Role = isActivePlayer ? "active" : isDj ? "dj" : "spectator";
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
      if (screenElement) setCardSizePixels(computeGameplayCardSize(screenElement.clientWidth, screenElement.clientHeight));
    }
    measureScreen();
    const resizeObserver = new ResizeObserver(measureScreen);
    resizeObserver.observe(screenElement);
    return () => resizeObserver.disconnect();
  }, [screenElement]);
  const draggedCardLiftPixels = cardSizePixels * DRAGGED_CARD_LIFT_RATIO;

  const [trackedRoundId, setTrackedRoundId] = useState<number | undefined>(undefined);
  const [placementDrag, setPlacementDrag] = useState<PointerDrag | null>(null);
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
  const [guessFeedbackSequence, setGuessFeedbackSequence] = useState(0);
  const awardedRoundsReference = useRef(new Set<number>());
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isTurnNoticeVisible, setIsTurnNoticeVisible] = useState(false);
  const [correctGuessToast, setCorrectGuessToast] = useState<CorrectGuessToast | null>(null);
  const [isGuessResultCorrect, setIsGuessResultCorrect] = useState<boolean | null>(null);
  const [isIntroDismissed, setIsIntroDismissed] = useState(() => typeof window !== "undefined" && readIntroSeen(sessionId));
  const trackReference = useRef<HTMLDivElement>(null);
  const idleCardReference = useRef<HTMLDivElement>(null);
  const placementPointerReference = useRef<{ clientX: number; clientY: number } | null>(null);
  const betPointerReference = useRef<{ clientX: number; clientY: number } | null>(null);
  const shouldRestoreTimelineFocusReference = useRef(false);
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

  if (trackedRoundId !== currentRound?.id) {
    setTrackedRoundId(currentRound?.id);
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

  const isTimed = roundStatus === COUNTDOWN_STATUS || roundStatus === BETTING_STATUS || isRoundRevealed(roundStatus);
  const now = useServerNow(isTimed ? CLOCK_TICK_MILLISECONDS : 0);

  const activePlayer = players.find((player) => player.id === currentRound?.activePlayerId);
  const djPlayer = players.find((player) => player.id === currentRound?.djPlayerId);
  // The newly scored card stays in its revealed slot, so gap indices match pre-scoring values.
  const cards = timelineBeforeScoredCard(activePlayer?.timeline ?? [], currentRound);
  const bets = currentRound?.bets ?? [];
  const myBet = bets.find((bet) => bet.playerId === currentPlayer?.id);
  const takenBetPositions = bets.flatMap((bet) => (bet.position === undefined ? [] : [bet.position]));
  const tokenCount = currentPlayer?.tokenCount ?? 0;
  const hasSkippedBetting = currentPlayer?.id !== undefined && (currentRound?.bettingSkippedPlayerIds ?? []).includes(currentPlayer.id);
  const isSkipBettingPending = pendingSkipBettingRoundId === currentRound?.id && !hasSkippedBetting && roundStatus === BETTING_STATUS;
  const isAwaitingPlacement = roundStatus === AWAITING_PLACEMENT_STATUS;
  const isPlacementPending = pendingPlacementRoundId === currentRound?.id && roundStatus === AWAITING_PLACEMENT_STATUS;
  const isBetPending = !myBet && (pendingBetRoundId === currentRound?.id || (roundStatus === BETTING_STATUS && stagedBetGap !== null));
  const canSkipBetting = !isActivePlayer && !isDj && !myBet && !isBetPending && tokenCount > 0 && !hasSkippedBetting;
  const canStakeBet = role === "spectator" && tokenCount > 0 && !myBet && !isBetPending && (roundStatus === COUNTDOWN_STATUS || roundStatus === BETTING_STATUS);
  const colorIndexOf = (player?: PlayerDTO) => Math.max(0, players.findIndex((candidate) => candidate.id === player?.id));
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
  useEffect(() => {
    if (!isPlacementDragging) return;
    function movePlacement(event: PointerEvent) {
      placementPointerReference.current = { clientX: event.clientX, clientY: event.clientY };
      const hoverGap = hoverGapAt(trackReference.current, betGapContextReference.current, event.clientX, event.clientY, false, cardSizePixels);
      setPlacementDrag({ pointerX: event.clientX, pointerY: event.clientY, hoverGap });
      const fractions = placementPreviewFractions(trackReference.current, event.clientX, event.clientY, draggedCardLiftPixels);
      if (!fractions) return;
      previewThrottleReference.current?.push({ position: hoverGap, ...fractions, phase: PLACEMENT_PREVIEW_DRAGGING_PHASE });
    }
    function dropPlacement(event: PointerEvent) {
      const gapIndex = hoverGapAt(trackReference.current, betGapContextReference.current, event.clientX, event.clientY, false, cardSizePixels);
      if (gapIndex !== null) setDroppedGap(gapIndex);
      setPlacementDrag(null);
    }
    function cancelPlacement() {
      setPlacementDrag(null);
    }
    let animationFrame = window.requestAnimationFrame(function edgeScrollPlacement() {
      const pointer = placementPointerReference.current;
      if (pointer && scrollTimelineAtEdge(trackReference.current, pointer.clientX)) {
        const hoverGap = hoverGapAt(trackReference.current, betGapContextReference.current, pointer.clientX, pointer.clientY, false, cardSizePixels);
        setPlacementDrag((previous) =>
          previous?.hoverGap === hoverGap
            ? previous
            : { pointerX: pointer.clientX, pointerY: pointer.clientY, hoverGap },
        );
        const fractions = placementPreviewFractions(trackReference.current, pointer.clientX, pointer.clientY, draggedCardLiftPixels);
        if (fractions) previewThrottleReference.current?.push({ position: hoverGap, ...fractions, phase: PLACEMENT_PREVIEW_DRAGGING_PHASE });
      }
      animationFrame = window.requestAnimationFrame(edgeScrollPlacement);
    });
    window.addEventListener("pointermove", movePlacement);
    window.addEventListener("pointerup", dropPlacement);
    window.addEventListener("pointercancel", cancelPlacement);
    return () => {
      window.cancelAnimationFrame(animationFrame);
      placementPointerReference.current = null;
      window.removeEventListener("pointermove", movePlacement);
      window.removeEventListener("pointerup", dropPlacement);
      window.removeEventListener("pointercancel", cancelPlacement);
    };
  }, [cardSizePixels, draggedCardLiftPixels, isPlacementDragging]);

  const isBetDragging = betDrag !== null;
  useEffect(() => {
    if (!isBetDragging) return;
    function moveBet(event: PointerEvent) {
      betPointerReference.current = { clientX: event.clientX, clientY: event.clientY };
      setBetDrag({ pointerX: event.clientX, pointerY: event.clientY, hoverGap: hoverGapAt(trackReference.current, betGapContextReference.current, event.clientX, event.clientY, true, cardSizePixels) });
    }
    function dropBet(event: PointerEvent) {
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
    }
    function cancelBet() {
      setBetDrag(null);
    }
    let animationFrame = window.requestAnimationFrame(function edgeScrollBet() {
      const pointer = betPointerReference.current;
      if (pointer && scrollTimelineAtEdge(trackReference.current, pointer.clientX)) {
        const hoverGap = hoverGapAt(trackReference.current, betGapContextReference.current, pointer.clientX, pointer.clientY, true, cardSizePixels);
        setBetDrag((previous) =>
          previous?.hoverGap === hoverGap
            ? previous
            : { pointerX: pointer.clientX, pointerY: pointer.clientY, hoverGap },
        );
      }
      animationFrame = window.requestAnimationFrame(edgeScrollBet);
    });
    window.addEventListener("pointermove", moveBet);
    window.addEventListener("pointerup", dropBet);
    window.addEventListener("pointercancel", cancelBet);
    return () => {
      window.cancelAnimationFrame(animationFrame);
      betPointerReference.current = null;
      window.removeEventListener("pointermove", moveBet);
      window.removeEventListener("pointerup", dropBet);
      window.removeEventListener("pointercancel", cancelBet);
    };
  }, [cardSizePixels, connectionState, currentRound?.id, isBetDragging, placeBet, roundStatus]);

  useEffect(() => {
    if (!shouldRestoreTimelineFocusReference.current) return;
    if (!isAwaitingPlacement || !isActivePlayer || droppedGap === null || placementDrag) return;
    shouldRestoreTimelineFocusReference.current = false;
    trackReference.current?.querySelector<HTMLElement>(`${TIMELINE_FOCUS_SELECTOR} button`)?.focus();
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

  const roundNumber = currentRound?.roundNumber ?? session.currentRoundNumber ?? FIRST_ROUND_NUMBER;
  const turnNumber = currentRound?.turnNumber ?? FIRST_TURN_NUMBER;
  const winConditionCardCount = session.winConditionCardCount ?? 0;
  const isLocked = isPlacementLocked(roundStatus);
  const isRevealed = isRoundRevealed(roundStatus);
  const placedPosition = currentRound?.placedPosition;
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

  function startPlacementDrag(event: ReactPointerEvent<HTMLElement>) {
    if (!isActivePlayer || !isAwaitingPlacement || isPlacementPending) return;
    event.preventDefault();
    shouldRestoreTimelineFocusReference.current = false;
    placementPointerReference.current = { clientX: event.clientX, clientY: event.clientY };
    setPlacementDrag({ pointerX: event.clientX, pointerY: event.clientY, hoverGap: droppedGap });
    const fractions = placementPreviewFractions(trackReference.current, event.clientX, event.clientY, draggedCardLiftPixels);
    if (!fractions) return;
    previewThrottleReference.current?.sendNow({ position: droppedGap, ...fractions, phase: PLACEMENT_PREVIEW_DRAGGING_PHASE });
  }

  function moveDroppedCard(event: KeyboardEvent<HTMLElement>) {
    if (!isActivePlayer || !isAwaitingPlacement || isPlacementPending) return;
    const lastGap = cards.length;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (droppedGap === null) {
        shouldRestoreTimelineFocusReference.current = true;
        setDroppedGap(lastGap);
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
  if (isAwaitingPlacement && isActivePlayer) {
    if (placementDrag?.hoverGap !== null && placementDrag?.hoverGap !== undefined) slots.set(placementDrag.hoverGap, <DashedGap />);
    else if (!placementDrag && droppedGap !== null) {
      slots.set(droppedGap, <div data-timeline-focus=""><MysteryCard isInteractive levelsSource={audioLevelsSource} label="Your card. Choose a timeline position." onPointerDown={startPlacementDrag} onKeyDown={moveDroppedCard} /></div>);
      slotKeys.set(droppedGap, "dropped-card");
    }
  }
  if (isAwaitingPlacement && !isActivePlayer && spectatorPreviewGap !== null && spectatorPreview?.phase !== PLACEMENT_PREVIEW_DROPPED_PHASE) {
    slots.set(spectatorPreviewGap, <DashedGap />);
  }
  if (isAwaitingPlacement && !isActivePlayer && spectatorPreviewGap !== null && spectatorPreview?.phase === PLACEMENT_PREVIEW_DROPPED_PHASE) {
    slots.set(spectatorPreviewGap, <div data-timeline-focus=""><MysteryCard levelsSource={audioLevelsSource} /></div>);
  }
  if (isLocked && !isRevealed && placedPosition !== undefined) slots.set(placedPosition, <div data-timeline-focus=""><QuestionCard /></div>);
  if (isRevealed && placedPosition !== undefined) {
    slots.set(placedPosition, <div data-timeline-focus="" className="relative">
      <SongCard artist={currentRound?.revealedArtist} title={currentRound?.revealedTitle} year={currentRound?.revealedYear} color={currentRound?.revealedColor} className={`gameplay-reveal-flip shadow-[6px_6px_0_var(--shadow-color)] ${currentRound?.placementCorrect ? "" : "opacity-70"}`} />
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
    else { statusDetail = <><b className="text-foreground">{activePlayer?.displayName ?? "A player"}</b> is placing their card</>; statusLabel = <span className="tracking-[3px]">•••</span>; statusClassName = "text-muted-foreground"; }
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
    aboveTimeline = <div className="flex flex-col items-center gap-2.5 [@media(max-height:700px)]:gap-1">
      <span className="text-[11px] font-bold uppercase tracking-[2.5px] text-primary [@media(max-height:700px)]:hidden">Your card</span>
      <div ref={idleCardReference} className="gameplay-card-float"><MysteryCard size="small" isInteractive levelsSource={audioLevelsSource} label="Your card. Choose a timeline position." onPointerDown={startPlacementDrag} onKeyDown={moveDroppedCard} /></div>
      <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground [@media(max-height:700px)]:hidden"><ArrowDown className="size-3" strokeWidth={2.5} />Drag onto the timeline</span>
    </div>;
  } else if (isAwaitingPlacement && isDj) {
    const linkOut = linkOutForRound(linkOutQuery.data, currentRound?.id);
    const watchUrl = linkOut?.watchUrl;
    aboveTimeline = <div className="flex w-max max-w-full flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-8">
      <SongCard artist={linkOut?.artist} title={linkOut?.title} year={linkOut?.releaseYear} color={linkOut?.color} className="shadow-[6px_6px_0_var(--shadow-color)]" />
      <div className="flex max-w-[360px] flex-col items-center gap-3 text-center sm:items-start sm:text-left">
        {watchUrl
          ? <a href={youtubeLinkOutHref(watchUrl, navigator.userAgent)} target={YOUTUBE_LINK_OUT_TARGET} rel={YOUTUBE_LINK_OUT_REL} className="inline-flex items-center gap-[9px] rounded-full bg-primary p-[13px_24px] font-display text-[13px] text-primary-foreground shadow-[4px_4px_0_var(--shadow-color)] transition-transform hover:-translate-y-0.5">Open on YouTube to play<ExternalLink className="size-4" /></a>
          : <span className="inline-flex items-center gap-[9px] rounded-full bg-primary p-[13px_24px] font-display text-[13px] text-primary-foreground opacity-55">Open on YouTube to play<ExternalLink className="size-4" /></span>}
        <p className="text-xs leading-relaxed text-muted-foreground">Play it out loud. Everyone else finds out what it is when the card gets revealed.</p>
        {songMesh.isCapturing
          ? <div className="inline-flex items-center gap-2 rounded-full border-2 border-warning bg-warning/10 px-3.5 py-1.5 text-[11px] font-bold text-warning"><Volume2 className="size-3.5" />Sharing your audio with the group</div>
          : <div className="inline-flex items-center gap-2 rounded-full border-2 border-warning bg-warning/10 px-3.5 py-1.5 text-[11px] font-bold text-warning"><TriangleAlert className="size-3.5" />Play it out loud for the room.</div>}
      </div>
    </div>;
  } else if (roundStatus === COUNTDOWN_STATUS) {
    const secondsLeft = secondsUntil(currentRound?.countdownEndsAt, now);
    aboveTimeline = <div className="relative size-14" aria-label={`Betting opens in ${secondsLeft}`}>
      <svg viewBox={`0 0 ${COUNTDOWN_RING_SIZE} ${COUNTDOWN_RING_SIZE}`} className="size-full -rotate-90" aria-hidden="true"><circle cx={COUNTDOWN_RING_CENTER} cy={COUNTDOWN_RING_CENTER} r={COUNTDOWN_RING_RADIUS} fill="none" strokeWidth="5" className="stroke-card" /><circle cx={COUNTDOWN_RING_CENTER} cy={COUNTDOWN_RING_CENTER} r={COUNTDOWN_RING_RADIUS} fill="none" strokeWidth="5" strokeLinecap="round" className="stroke-primary transition-[stroke-dashoffset] duration-200" strokeDasharray={COUNTDOWN_RING_CIRCUMFERENCE} strokeDashoffset={COUNTDOWN_RING_CIRCUMFERENCE * (1 - fractionRemaining(currentRound?.countdownEndsAt, LOCK_IN_COUNTDOWN_MILLISECONDS, now))} /></svg>
      <span className="absolute inset-0 flex items-center justify-center font-display text-lg text-foreground">{Math.max(secondsLeft, 1)}</span>
    </div>;
  } else if (roundStatus === BETTING_STATUS) {
    aboveTimeline = <div className="flex flex-col items-center gap-1.5">
      <span className="gameplay-timer-blink font-display text-[28px] text-destructive">{formatClock(secondsUntil(currentRound?.bettingWindowEndsAt, now))}</span>
      <span className="text-[11px] font-bold uppercase tracking-[2px] text-muted-foreground">Betting closes</span>
      {hasSkippedBetting ? <span className="mt-1 text-[11px] text-muted-foreground">Skipped. Waiting for the others.</span> : null}
      {canSkipBetting ? <button type="button" onClick={skipBetting} disabled={isSkipBettingPending} className="mt-1 rounded-full border-2 border-border bg-card px-3.5 py-1 text-[11px] font-semibold text-card-foreground transition-colors hover:border-primary disabled:cursor-not-allowed disabled:opacity-60">{isSkipBettingPending ? "Skipping…" : "Skip betting"}</button> : null}
    </div>;
  } else if (isRevealed && currentRound?.nextRoundStartsAt) {
    aboveTimeline = <div className="flex flex-col items-center gap-3.5">
      <span className="text-xs font-bold uppercase tracking-[2px] text-muted-foreground">Next turn starts in</span>
      <div className="flex items-center gap-7 rounded-full border-2 border-border bg-card px-7 py-3.5 shadow-[4px_4px_0_var(--shadow-color)]">
        <RolePill label="DJ" name={nextTurn.nextDj?.displayName} colorIndex={colorIndexOf(nextTurn.nextDj)} size="large" />
        <span className="h-[30px] w-px bg-border" />
        <RolePill label="Turn" name={nextTurn.nextActive?.displayName} colorIndex={colorIndexOf(nextTurn.nextActive)} size="large" />
      </div>
      <div className="h-1.5 w-[220px] overflow-hidden rounded-full bg-border"><div className="h-full rounded-full bg-primary transition-[width] duration-200 ease-linear" style={{ width: `${Math.round(fractionRemaining(currentRound.nextRoundStartsAt, REVEAL_HOLD_MILLISECONDS, now) * PERCENT)}%` }} /></div>
    </div>;
  }

  const isArtistGuessClosed = Boolean(guessState?.artistGuessingClosed);
  const isTitleGuessClosed = Boolean(guessState?.titleGuessed);
  const artistPlaceholder = isArtistGuessClosed
    ? `Artists: ${guessState?.correctArtistCount ?? 0} of ${guessState?.artistCount ?? 0}`
    : (guessState?.correctArtistCount ?? 0) > 0 ? "Guess another artist" : "Guess the artist";
  const titlePlaceholder = isTitleGuessClosed ? (guessState?.titleCorrect ? "Title guessed" : "Title missed") : "Guess the title";
  const guessFields = <div className="flex w-full flex-col gap-3 sm:flex-row sm:justify-center sm:gap-5">
    <GuessPill icon={<UserRound className="size-4 shrink-0" />} placeholder={artistPlaceholder} label="Guess the artist" value={artistGuess} onChange={setArtistGuess} onSubmit={() => submitGuess("artist")} isClosed={isArtistGuessClosed} />
    <GuessPill icon={<Music2 className="size-4 shrink-0" />} placeholder={titlePlaceholder} label="Guess the title" value={titleGuess} onChange={setTitleGuess} onSubmit={() => submitGuess("title")} isClosed={isTitleGuessClosed} />
  </div>;
  let belowTimeline: ReactNode = null;
  if (isAwaitingPlacement && isActivePlayer && droppedGap !== null && !placementDrag) {
    belowTimeline = <div className="flex w-full max-w-[880px] flex-col items-center gap-4 [@media(max-height:700px)]:gap-2">
      <button type="button" onClick={lockIn} disabled={isPlacementPending} className="inline-flex items-center gap-[9px] rounded-full bg-primary p-[13px_26px] font-display text-[13px] text-primary-foreground shadow-[4px_4px_0_var(--shadow-color)] transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"><Lock className="size-4" strokeWidth={2.5} />{isPlacementPending ? "Locking in…" : "Lock in answer"}</button>
      {guessFields}
    </div>;
  } else if (isAwaitingPlacement && !isDj) {
    belowTimeline = <div className="flex w-full max-w-[880px] flex-col items-center gap-3 [@media(max-height:700px)]:gap-1.5">
      {guessFields}
      <p className="text-center text-[11.5px] text-muted-foreground">{isActivePlayer ? "One title guess. Artists one at a time: a wrong artist ends artist guessing. The title plus one artist earns a token." : "Anyone can guess, anytime, no matter whose turn it is."}</p>
    </div>;
  } else if (isRevealed) {
    belowTimeline = <p className="flex items-center gap-2 text-xs text-muted-foreground"><Lock className="size-3.5" />Round closed. Next card is dealt in a moment.</p>;
  } else if (isLocked && !isDj) {
    belowTimeline = <p className="flex items-center gap-2 text-xs text-muted-foreground"><Lock className="size-3.5" />Guessing is closed for this card</p>;
  }

  const isSittingOut = isActivePlayer && (roundStatus === COUNTDOWN_STATUS || roundStatus === BETTING_STATUS);

  return <main ref={setScreenElement} style={{ [CARD_SIZE_VARIABLE]: `${cardSizePixels}px` } as CSSProperties} className="relative flex h-full min-h-0 flex-col gap-4 [@media(max-height:700px)]:gap-2 [@media(max-height:480px)]:gap-2 overflow-hidden pb-[max(1.5rem,env(safe-area-inset-bottom))] [@media(max-height:700px)]:pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))] pt-[max(1.5rem,env(safe-area-inset-top))] [@media(max-height:700px)]:pt-[max(0.75rem,env(safe-area-inset-top))]">
    {showsIntro ? <RoundIntro winConditionCardCount={winConditionCardCount} roundNumber={roundNumber} countdownSeconds={ROUND_INTRO_SECONDS} endsAt={introEndsAt} dj={{ name: djPlayer?.displayName, colorIndex: colorIndexOf(djPlayer) }} activePlayer={{ name: activePlayer?.displayName, colorIndex: colorIndexOf(activePlayer) }} onFinished={dismissIntro} /> : null}
    <header className="flex shrink-0 flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="font-display text-2xl sm:text-[32px] [@media(max-height:480px)]:!text-xl text-foreground [text-shadow:3px_3px_0_var(--text-shadow-on-page)]">Round {roundNumber}</h1>
        <div className="mt-2 flex items-center gap-2.5 text-[12px] text-muted-foreground">
          {statusDetail ? <span>{statusDetail}</span> : null}
          {statusDetail && statusLabel ? <StatusDot /> : null}
          {statusLabel ? <strong className={`font-display text-[12px] font-normal ${statusClassName}`}>{statusLabel}</strong> : null}
          <span className={`size-2 rounded-full ${realtime.connectionState === "connected" ? "bg-green" : "bg-muted-foreground"}`} role="img" aria-label={`Session connection ${realtime.connectionState}`} />
        </div>
        {currentPlayer ? <div className="mt-1.5"><AudioShareWarning canShareAudio={isSharingTabAudioSupported} isDj={isDj} djCanShareAudio={djPlayer?.canDj} /></div> : null}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3">
      <label className="inline-flex shrink-0 items-center gap-2 rounded-full border-2 border-border bg-card py-2 pl-3 pr-4">
        <Volume2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="text-[11px] font-semibold text-card-foreground max-sm:hidden">Song volume</span>
        <input type="range" aria-label="Song volume" min={MINIMUM_SONG_VOLUME_PERCENT} max={MAX_SONG_VOLUME_PERCENT} value={songVolume} onChange={(event) => setSongVolume(Number(event.target.value))} className="h-1 w-20 cursor-pointer accent-primary" />
      </label>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <button type="button" disabled={leaveSession.isPending} className="inline-flex items-center gap-2 rounded-full border-2 border-destructive bg-transparent px-4 py-2 text-xs font-semibold text-destructive disabled:opacity-60">
            {leaveSession.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <LogOut className="size-3.5" />}
            <span className="max-sm:sr-only">Leave game</span>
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
      <div className="inline-flex shrink-0 items-center gap-2.5 rounded-full border-2 border-border bg-card py-2 pl-2 pr-4 max-sm:hidden [@media(max-height:480px)]:hidden">
        <span className="size-[26px] rounded-lg" style={{ background: playlistColor ? (playlistColor.startsWith("#") ? playlistColor : `#${playlistColor}`) : "var(--accent)" }} />
        <span className="max-w-[200px] truncate text-[13px] font-semibold text-card-foreground">{sessionSourceLabel}</span>
        {songCount > 0 ? <><StatusDot /><span className="text-xs text-muted-foreground">{pluralize(songCount, "song")}</span></> : null}
      </div>
      </div>
    </header>

    <div className="relative min-h-0 flex-1">
      {turnNoticePlayer && !showsIntro ? <div role="status" className="absolute left-1/2 top-0 z-30 flex w-[min(520px,100%)] -translate-x-1/2 items-center justify-between gap-4 rounded-full border-[3px] border-primary bg-card px-7 py-4 shadow-[6px_6px_0_var(--shadow-color)] animate-in fade-in-0 slide-in-from-top-2">
        <span className="flex min-w-0 items-center gap-3"><Bell className="size-6 shrink-0 text-primary" /><span className="truncate text-base font-bold text-primary">{turnNoticePlayer.id === currentPlayer?.id ? "Your turn: get ready" : `${turnNoticePlayer.displayName ?? "A player"}'s turn: get ready`}</span></span>
        <span className="shrink-0 text-xs text-muted-foreground">Round {roundNumber}</span>
      </div> : null}

      {correctGuessToast && correctGuessToast.playerId !== currentPlayer?.id ? <div role="status" className="absolute right-0 top-0 z-30 flex max-w-full items-center gap-2.5 rounded-2xl border-2 border-border bg-card px-4 py-2.5 shadow-[4px_4px_0_var(--shadow-color)] animate-in fade-in-0 slide-in-from-right-4">
        <PlayerAvatar name={correctGuessToast.displayName} colorIndex={Math.max(0, players.findIndex((player) => player.id === correctGuessToast.playerId))} />
        <span className="text-xs font-bold text-card-foreground">{correctGuessHeadline(correctGuessToast)}</span>
        <Check className="size-4 text-green" strokeWidth={3} />
      </div> : null}
      {songMesh.isPlaybackBlocked ? <button type="button" onClick={songMesh.resumePlayback} className="absolute left-0 top-0 z-30 inline-flex items-center gap-2 rounded-full border-2 border-primary bg-card px-4 py-2 text-xs font-semibold text-primary shadow-[3px_3px_0_var(--shadow-color)] transition-transform hover:-translate-y-0.5"><Volume2 className="size-3.5" />Click to enable sound</button> : null}
      {session.pausedAt ? <AudioPauseOverlay
        waitingForNames={players.filter((player) => player.id !== undefined && pausedForPlayerIds.includes(player.id)).map((player) => player.displayName ?? "A player")}
        isWaitingForCurrentPlayer={isPausedForCurrentPlayer}
        shareTest={sessionAudioShare}
      /> : null}
      <section className="absolute inset-0 grid grid-cols-1 grid-rows-[1fr_auto_1fr] overflow-y-auto overflow-x-hidden px-1" aria-label="Game stage">
        <div className="relative z-30 flex min-w-0 flex-col items-center justify-end gap-3 pb-1 [@media(max-height:700px)]:gap-1.5">
          {aboveTimeline}
          {currentRound ? <p className="text-[12px] font-bold uppercase tracking-[3px] text-muted-foreground">Timeline</p> : null}
        </div>
        <div className="relative w-full max-w-[1500px] justify-self-center">
          {currentRound ? <GameplayTimeline cards={cards} slots={slots} slotKeys={slotKeys} tiltGapIndex={tiltGapIndex} focusKey={focusKey} isDimmed={isTimelineDimmed} trackReference={trackReference} /> : <p className="py-12 text-center text-sm text-muted-foreground">Your timeline will appear when the round starts.</p>}
          {spectatorCardPreview ? <div
            data-spectator-card-preview=""
            data-phase={spectatorCardPreview.phase}
            aria-hidden="true"
            className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 opacity-[0.72] saturate-[0.7] transition-[left,top] duration-[60ms] ease-out"
            style={{ left: `${spectatorCardX * PERCENT}%`, top: `${spectatorCardY * PERCENT}%` }}
          >
            {spectatorCardPreview.phase === PLACEMENT_PREVIEW_DRAGGING_PHASE
              ? <div className="gameplay-wobble"><MysteryCard levelsSource={audioLevelsSource} className="shadow-[10px_10px_0_var(--shadow-color)]" /></div>
              : <div className="gameplay-card-float"><MysteryCard size="small" levelsSource={audioLevelsSource} /></div>}
          </div> : null}
        </div>
        <div className="flex min-w-0 flex-col items-center justify-start gap-3 pt-1 [@media(max-height:700px)]:gap-1.5">
          {caption ? <p className="max-w-full text-center text-[12px] text-muted-foreground">{caption}</p> : null}
          {belowTimeline}
          <div aria-live="polite" className="max-w-full"><p key={guessFeedbackSequence} className={`text-center text-xs ${isGuessResultCorrect === true ? "font-semibold text-green" : isGuessResultCorrect === false ? "incorrect-guess-feedback text-destructive" : "text-muted-foreground"}`}>{feedbackMessage}</p></div>
        </div>
      </section>
    </div>

    <footer className="flex shrink-0 flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="relative flex flex-wrap items-center gap-3">
        {isChatOpen ? <GroupChatOverlay floating groupId={session.groupId ?? 0} connectionState={groupRealtime.connectionState} sendChat={groupRealtime.sendChat} onClose={() => setIsChatOpen(false)} /> : null}
        <div className="inline-flex items-center gap-4 rounded-full border-2 border-border bg-card py-2.5 pl-2.5 pr-5">
          <RolePill label="DJ" name={djPlayer?.displayName} colorIndex={colorIndexOf(djPlayer)} />
          <span className="h-7 w-px bg-border" />
          <RolePill label="Turn" name={activePlayer?.displayName} colorIndex={colorIndexOf(activePlayer)} />
        </div>
        <button type="button" onClick={() => setIsChatOpen((isOpen) => !isOpen)} aria-label={isChatOpen ? "Close chat" : "Open chat"} className={`relative z-20 flex size-11 items-center justify-center rounded-full border-2 bg-card text-card-foreground transition-colors ${isChatOpen ? "border-primary text-primary" : "border-border hover:border-primary"}`}><MessageCircle className="size-[18px]" /></button>
      </div>
      <div onPointerDown={startBetDrag} className={`ml-auto ${canStakeBet ? "cursor-grab touch-none select-none active:cursor-grabbing" : ""}`} title={canStakeBet ? "Drag a token onto the timeline to bet" : undefined}>
        <TokenPile tokenCount={Math.max(0, tokenCount - (betDrag ? 1 : 0))} label={isSittingOut ? "Sitting out" : "Your tokens"} isDimmed={isSittingOut} earnedTokenRoundId={earnedTokenRoundId} />
      </div>
    </footer>

    {placementDrag ? <div className="pointer-events-none fixed left-0 top-0 z-50" style={{ transform: `translate(${placementDrag.pointerX}px, ${placementDrag.pointerY}px)` }}>
      <div style={{ transform: `translate(-50%, calc(-50% - ${draggedCardLiftPixels}px))` }}>
        <div className="gameplay-wobble"><MysteryCard levelsSource={audioLevelsSource} className="shadow-[10px_10px_0_var(--shadow-color)]" /></div>
      </div>
    </div> : null}
    {betDrag ? <div className="pointer-events-none fixed left-0 top-0 z-50" style={{ transform: `translate(${betDrag.pointerX}px, ${betDrag.pointerY}px)` }}>
      <div className="-translate-x-1/2 -translate-y-1/2"><Coin size="large" className="gameplay-wobble" /></div>
    </div> : null}
  </main>;
}

function GuessPill({ icon, placeholder, label, value, onChange, onSubmit, isClosed }: { icon: ReactNode; placeholder: string; label: string; value: string; onChange: (value: string) => void; onSubmit: () => void; isClosed: boolean }) {
  return <label className={`flex h-[52px] w-full min-w-0 max-w-[400px] items-center gap-2.5 rounded-full border-2 border-border bg-card pl-5 pr-2 text-muted-foreground shadow-[3px_3px_0_var(--shadow-color)] ${isClosed ? "opacity-60" : ""}`}>
    {icon}
    <input aria-label={label} value={isClosed ? "" : value} disabled={isClosed} onChange={(event) => onChange(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") onSubmit(); }} placeholder={placeholder} className="min-w-0 flex-1 bg-transparent text-[13px] text-card-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed" />
    <button type="button" onClick={onSubmit} disabled={isClosed || !value.trim()} aria-label={`Submit ${label.toLowerCase()}`} className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground transition-transform enabled:hover:scale-105 disabled:opacity-45">{isClosed ? <Lock className="size-[15px]" strokeWidth={2.5} /> : <ArrowRight className="size-[15px]" strokeWidth={2.5} />}</button>
  </label>;
}
