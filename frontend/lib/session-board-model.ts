import type { BetDTO } from "@/hooks/models/betDTO";
import type { GameSessionDTO } from "@/hooks/models/gameSessionDTO";
import type { PlayerCardDTO } from "@/hooks/models/playerCardDTO";
import type { PlayerDTO } from "@/hooks/models/playerDTO";
import type { RoundDTO } from "@/hooks/models/roundDTO";
import { isPlacementLocked, isRoundRevealed, AWAITING_PLACEMENT_STATUS, timelineBeforeScoredCard } from "./gameplay-round";

export type SessionRole = "active" | "dj" | "spectator";

export interface SessionBoardModel {
  session?: GameSessionDTO;
  currentRound?: RoundDTO;
  roundStatus?: string;
  players: PlayerDTO[];
  currentPlayer?: PlayerDTO;
  activePlayer?: PlayerDTO;
  djPlayer?: PlayerDTO;
  role: SessionRole;
  isActivePlayer: boolean;
  isDj: boolean;
  cards: PlayerCardDTO[];
  bets: BetDTO[];
  myBet?: BetDTO;
  takenBetPositions: number[];
  tokenCount: number;
  hasSkippedBetting: boolean;
  roundNumber: number;
  turnNumber: number;
  winConditionCardCount: number;
  placedPosition?: number;
  isAwaitingPlacement: boolean;
  isLocked: boolean;
  isRevealed: boolean;
  skipsRemaining: number;
}

const FIRST_ROUND_NUMBER = 1;
const FIRST_TURN_NUMBER = 1;

export function buildSessionBoardModel({
  session,
  currentUserId,
}: {
  session?: GameSessionDTO;
  currentUserId?: number;
}): SessionBoardModel {
  const players = [...(session?.players ?? [])].sort((first, second) => (first.turnOrder ?? 0) - (second.turnOrder ?? 0));
  const currentRound = session?.currentRound;
  const roundStatus = currentRound?.status;
  const currentPlayer = players.find((player) => player.userId === currentUserId);
  // The round's DJ takes the DJ stage in both modes. Room mode has no audio share,
  // so the DJ opens the song on YouTube and plays it out loud for the room.
  const isDj = currentPlayer?.id !== undefined && currentPlayer.id === currentRound?.djPlayerId;
  const isActivePlayer = currentPlayer?.id !== undefined && currentPlayer.id === currentRound?.activePlayerId;
  const role: SessionRole = isActivePlayer ? "active" : isDj ? "dj" : "spectator";
  const activePlayer = players.find((player) => player.id === currentRound?.activePlayerId);
  const djPlayer = players.find((player) => player.id === currentRound?.djPlayerId);
  const cards = timelineBeforeScoredCard(activePlayer?.timeline ?? [], currentRound);
  const bets = currentRound?.bets ?? [];
  const myBet = bets.find((bet) => bet.playerId === currentPlayer?.id);
  const takenBetPositions = bets.flatMap((bet) => (bet.position === undefined ? [] : [bet.position]));
  const tokenCount = currentPlayer?.tokenCount ?? 0;
  const hasSkippedBetting = currentPlayer?.id !== undefined && (currentRound?.bettingSkippedPlayerIds ?? []).includes(currentPlayer.id);
  const roundNumber = currentRound?.roundNumber ?? session?.currentRoundNumber ?? FIRST_ROUND_NUMBER;
  const turnNumber = currentRound?.turnNumber ?? FIRST_TURN_NUMBER;
  return {
    session,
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
    winConditionCardCount: session?.winConditionCardCount ?? 0,
    placedPosition: currentRound?.placedPosition,
    isAwaitingPlacement: roundStatus === AWAITING_PLACEMENT_STATUS,
    isLocked: isPlacementLocked(roundStatus),
    isRevealed: isRoundRevealed(roundStatus),
    skipsRemaining: session?.skipsRemaining ?? 0,
  };
}
