import type { RoundDTO } from "@/hooks/models/roundDTO";
import type { PlayerCardDTO } from "@/hooks/models/playerCardDTO";
import type { PlayerDTO } from "@/hooks/models/playerDTO";

export const AWAITING_PLACEMENT_STATUS = "AWAITING_PLACEMENT";
export const COUNTDOWN_STATUS = "COUNTDOWN";
export const BETTING_STATUS = "BETTING";
export const REVEALED_STATUS = "REVEALED";
export const SCORED_STATUS = "SCORED";
export const LOCK_IN_COUNTDOWN_MILLISECONDS = 4_000;
export const BETTING_WINDOW_MILLISECONDS = 30_000;
export const REVEAL_HOLD_MILLISECONDS = 6_000;
export const ACTIVE_PLAYER_STATUS = "ACTIVE";
export const FIXED_DJ_MODE = "FIXED";

const LOCKED_STATUSES = new Set([COUNTDOWN_STATUS, BETTING_STATUS, REVEALED_STATUS, SCORED_STATUS]);

export function isPlacementLocked(status: string | undefined): boolean {
  return LOCKED_STATUSES.has(status ?? "");
}

export function isRoundRevealed(status: string | undefined): boolean {
  return status === REVEALED_STATUS || status === SCORED_STATUS;
}

export function phaseDeadline(round: RoundDTO | undefined): string | undefined {
  switch (round?.status) {
    case AWAITING_PLACEMENT_STATUS: return round.placementEndsAt;
    case COUNTDOWN_STATUS: return round.countdownEndsAt;
    case BETTING_STATUS: return round.bettingWindowEndsAt;
    case REVEALED_STATUS:
    case SCORED_STATUS: return round.nextRoundStartsAt;
    default: return undefined;
  }
}

// A scored round shows its card in the reveal slot, so the timeline drops that card once the
// server timeline holds it. A timeline that does not hold it yet keeps every card.
export function timelineBeforeScoredCard(timeline: PlayerCardDTO[], round: RoundDTO | undefined): PlayerCardDTO[] {
  if (round?.status !== SCORED_STATUS || round.placementCorrect !== true || round.placedPosition === undefined) return timeline;
  const scoredCard = timeline.at(round.placedPosition);
  const holdsRevealedCard = scoredCard !== undefined
    && scoredCard.title === round.revealedTitle
    && scoredCard.artist === round.revealedArtist
    && scoredCard.releaseYear === round.revealedYear;
  return holdsRevealedCard ? timeline.filter((_, cardIndex) => cardIndex !== round.placedPosition) : timeline;
}

// Gap indices use 0-based insertion positions matching backend placements and bets.
export type TimelineEntry =
  | { kind: "card"; card: PlayerCardDTO; cardIndex: number }
  | { kind: "gap"; gapIndex: number };

export function timelineEntries(cards: PlayerCardDTO[]): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  cards.forEach((card, cardIndex) => {
    entries.push({ kind: "gap", gapIndex: cardIndex });
    entries.push({ kind: "card", card, cardIndex });
  });
  entries.push({ kind: "gap", gapIndex: cards.length });
  return entries;
}

export function gapIndexForPointer(pointerX: number, cardCenters: number[]): number {
  return cardCenters.filter((cardCenter) => cardCenter < pointerX).length;
}

export interface GapNeighbors {
  before?: PlayerCardDTO;
  after?: PlayerCardDTO;
}

export function gapNeighbors(cards: PlayerCardDTO[], gapIndex: number): GapNeighbors {
  const previousCardIndex = gapIndex - 1;
  return { before: cards.at(previousCardIndex >= 0 ? previousCardIndex : cards.length), after: cards.at(gapIndex) };
}

export function describeGap(cards: PlayerCardDTO[], gapIndex: number): { before?: string; beforeYear?: number; after?: string; afterYear?: number } {
  const { before, after } = gapNeighbors(cards, gapIndex);
  return { before: before?.title, beforeYear: before?.releaseYear, after: after?.title, afterYear: after?.releaseYear };
}

const SWAY_DEGREES_BY_DISTANCE = [2, 1, 0.5];

// Cards part by half a card and gap on each side of the landing gap, opening room for the dragged card.
export function cardTiltAwayFromGap(cardIndex: number, gapIndex: number, cardSizePixels: number, gapPixels: number): { rotateDegrees: number; shiftPixels: number } {
  const isBeforeGap = cardIndex < gapIndex;
  const distance = isBeforeGap ? gapIndex - cardIndex : cardIndex - gapIndex + 1;
  const tableIndex = Math.min(distance, SWAY_DEGREES_BY_DISTANCE.length) - 1;
  const direction = isBeforeGap ? -1 : 1;
  return {
    rotateDegrees: direction * (SWAY_DEGREES_BY_DISTANCE.at(tableIndex) ?? 0),
    shiftPixels: direction * ((cardSizePixels + gapPixels) / 2),
  };
}

// Matches backend scoring: years equal to a neighbor count as a fit.
export function isGapCorrectForYear(cards: PlayerCardDTO[], gapIndex: number, releaseYear: number | undefined): boolean {
  if (releaseYear === undefined) return false;
  const previousCard = gapIndex > 0 ? cards.at(gapIndex - 1) : undefined;
  const nextCard = gapIndex < cards.length ? cards.at(gapIndex) : undefined;
  const fitsAfterPrevious = !previousCard || (previousCard.releaseYear ?? 0) <= releaseYear;
  const fitsBeforeNext = !nextCard || releaseYear <= (nextCard.releaseYear ?? 0);
  return fitsAfterPrevious && fitsBeforeNext;
}

export function isGapOpenForBet(gapIndex: number, placedPosition: number | undefined, takenPositions: number[]): boolean {
  return gapIndex !== placedPosition && !takenPositions.includes(gapIndex);
}

// Mirrors GameSessionService.advanceRound so the reveal can preview the next turn.
export function predictNextTurn(
  players: PlayerDTO[],
  activePlayerId: number | undefined,
  djPlayerId: number | undefined,
  djMode: string | undefined,
): { nextActive?: PlayerDTO; nextDj?: PlayerDTO } {
  const eligiblePlayers = players
    .filter((player) => player.status === ACTIVE_PLAYER_STATUS)
    .sort((first, second) => (first.turnOrder ?? 0) - (second.turnOrder ?? 0));
  const activePlayer = players.find((player) => player.id === activePlayerId);
  const nextAfter = (turnOrder: number, excludedIds: Set<number | undefined>) =>
    eligiblePlayers.find((player) => (player.turnOrder ?? 0) > turnOrder && !excludedIds.has(player.id))
    ?? eligiblePlayers.find((player) => !excludedIds.has(player.id));
  const fixedDj = djMode === FIXED_DJ_MODE ? eligiblePlayers.find((player) => player.id === djPlayerId) : undefined;
  const nextActive = nextAfter(activePlayer?.turnOrder ?? 0, new Set(fixedDj ? [fixedDj.id] : []));
  const nextDj = fixedDj ?? (nextActive ? nextAfter(nextActive.turnOrder ?? 0, new Set([nextActive.id])) : undefined);
  return { nextActive, nextDj };
}

// The estimated server clock can run a little late, which would show one second more than the phase has.
const CLOCK_TOLERANCE_MILLISECONDS = 250;
const MILLISECONDS_PER_SECOND = 1_000;

export function wholeSecondsLeft(remainingMilliseconds: number): number {
  return Math.max(0, Math.ceil((remainingMilliseconds - CLOCK_TOLERANCE_MILLISECONDS) / MILLISECONDS_PER_SECOND));
}

export function secondsUntil(deadline: string | undefined, now: number): number {
  if (!deadline) return 0;
  return wholeSecondsLeft(Date.parse(deadline) - now);
}

export function fractionRemaining(deadline: string | undefined, totalMilliseconds: number, now: number): number {
  if (!deadline) return 0;
  return Math.min(1, Math.max(0, (Date.parse(deadline) - now) / totalMilliseconds));
}

// The session is purged once it ends, so the results screen takes its group from the URL.
export const RESULTS_GROUP_SEARCH_PARAM = "group";

export function resultsPath(sessionId: number, groupId: number): string {
  return `/sessions/${sessionId}/results?${RESULTS_GROUP_SEARCH_PARAM}=${groupId}`;
}
