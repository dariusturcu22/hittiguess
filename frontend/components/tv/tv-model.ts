import type { BetDTO } from "@/hooks/models/betDTO";
import type { PlayerCardDTO } from "@/hooks/models/playerCardDTO";
import type { PlayerDTO } from "@/hooks/models/playerDTO";
import { FIXED_DJ_MODE, isGapCorrectForYear } from "@/lib/gameplay-round";

const LEFT_PLAYER_STATUS = "LEFT";
export const FALLBACK_PLAYER_NAME = "A player";

export interface TvPlayer {
  id: number | undefined;
  name: string;
  avatarUrl?: string;
  colorIndex: number;
  cardCount: number;
  tokenCount: number;
  isAway: boolean;
}

// The color follows the turn order, as on every other screen. A fixed DJ and players who left are not on the board.
export function tvPlayers(players: PlayerDTO[], djMode: string | undefined, djPlayerId: number | undefined): TvPlayer[] {
  return players.flatMap((player, colorIndex) => {
    const isFixedDj = djMode === FIXED_DJ_MODE && player.id === djPlayerId;
    if (isFixedDj || player.status === LEFT_PLAYER_STATUS) return [];
    return [toTvPlayer(player, colorIndex)];
  });
}

export function toTvPlayer(player: PlayerDTO, colorIndex: number): TvPlayer {
  return {
    id: player.id,
    name: player.displayName?.trim() || FALLBACK_PLAYER_NAME,
    avatarUrl: player.avatarUrl ?? undefined,
    colorIndex,
    cardCount: player.timeline?.length ?? 0,
    tokenCount: player.tokenCount ?? 0,
    isAway: player.isConnected === false,
  };
}

export type TvGap = "none" | "blank" | "free" | "bet";

export interface TvTimelineItem {
  key: string;
  /** Undefined for the hidden card. */
  card?: PlayerCardDTO;
  gap: TvGap;
  bettorId?: number;
}

export interface TvTimelineModel {
  items: TvTimelineItem[];
  trailingGap: TvGap;
  trailingBettorId?: number;
}

export const HIDDEN_CARD_KEY = "hidden";

export function placingTimeline(cards: PlayerCardDTO[], hiddenPosition: number | null): TvTimelineModel {
  const items: TvTimelineItem[] = cards.map((card, cardIndex) => ({ key: `${card.songId ?? cardIndex}`, card, gap: "none" }));
  items.splice(hiddenPosition ?? items.length, 0, { key: HIDDEN_CARD_KEY, gap: "none" });
  return { items, trailingGap: "none" };
}

// Every gap is a betting spot. The two gaps beside the hidden card are its own place and stay blank.
export function bettingTimeline(cards: PlayerCardDTO[], placedPosition: number, bets: BetDTO[]): TvTimelineModel {
  const spotAt = (position: number): { gap: TvGap; bettorId?: number } => {
    if (position === placedPosition) return { gap: "blank" };
    const bet = bets.find((candidate) => candidate.position === position);
    return bet ? { gap: "bet", bettorId: bet.playerId } : { gap: "free" };
  };
  const items: TvTimelineItem[] = cards.map((card, cardIndex) => ({ key: `${card.songId ?? cardIndex}`, card, ...spotAt(cardIndex) }));
  items.splice(placedPosition, 0, { key: HIDDEN_CARD_KEY, gap: "blank" });
  const lastSpot = spotAt(cards.length);
  return { items, trailingGap: lastSpot.gap, trailingBettorId: lastSpot.bettorId };
}

export interface CorrectGuess {
  roundId?: number;
  playerId?: number;
  displayName?: string;
  artistGuessed?: boolean;
  titleGuessed?: boolean;
}

export interface GuessCredit {
  playerId: number | undefined;
  name: string;
  hasArtist: boolean;
  hasTitle: boolean;
}

/** One entry for each player, in the order of the first correct guess. */
export function guessCredits(guesses: CorrectGuess[]): GuessCredit[] {
  const credits = new Map<number | undefined, GuessCredit>();
  for (const guess of guesses) {
    const credit = credits.get(guess.playerId);
    credits.set(guess.playerId, {
      playerId: guess.playerId,
      name: guess.displayName?.trim() || FALLBACK_PLAYER_NAME,
      hasArtist: Boolean(credit?.hasArtist || guess.artistGuessed),
      hasTitle: Boolean(credit?.hasTitle || guess.titleGuessed),
    });
  }
  return [...credits.values()];
}

/** Follows the name in the small space beside the clock. */
export function shortGuessText({ hasArtist, hasTitle }: GuessCredit): string {
  if (hasArtist && hasTitle) return "got both";
  return hasArtist ? "got the artist" : "got the title";
}

export function guessText({ name, hasArtist, hasTitle }: GuessCredit): string {
  if (hasArtist && hasTitle) return `${name} got the artist and title`;
  return hasArtist ? `${name} got the artist` : `${name} got the title`;
}

export interface TvOutcome {
  isCorrect: boolean;
  winnerId: number | undefined;
  text: string;
}

export function tvOutcome({ isCorrect, cards, bets, releaseYear, activePlayer, players }: {
  isCorrect: boolean;
  cards: PlayerCardDTO[];
  bets: BetDTO[];
  releaseYear: number | undefined;
  activePlayer: PlayerDTO | undefined;
  players: PlayerDTO[];
}): TvOutcome {
  const nameOf = (player: PlayerDTO | undefined) => player?.displayName?.trim() || FALLBACK_PLAYER_NAME;
  if (isCorrect) return { isCorrect, winnerId: activePlayer?.id, text: `${nameOf(activePlayer)} keeps the card` };
  const winningBet = bets.find((bet) => bet.position !== undefined && isGapCorrectForYear(cards, bet.position, releaseYear));
  const winner = winningBet && players.find((player) => player.id === winningBet.playerId);
  return winner
    ? { isCorrect, winnerId: winner.id, text: `${nameOf(winner)} gets the card` }
    : { isCorrect, winnerId: undefined, text: "Nobody gets the card" };
}
