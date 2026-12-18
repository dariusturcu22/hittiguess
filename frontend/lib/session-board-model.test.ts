import { describe, expect, it } from "vitest";

import type { PlayerCardDTO } from "@/hooks/models/playerCardDTO";
import type { GameSessionDTO } from "@/hooks/models/gameSessionDTO";
import { buildSessionBoardModel } from "./session-board-model";

const TORN: PlayerCardDTO = { songId: 1, artist: "Natalie Imbruglia", title: "Torn", releaseYear: 1998, color: "89b4fa" };
const HEY_YA: PlayerCardDTO = { songId: 2, artist: "OutKast", title: "Hey Ya!", releaseYear: 2003, color: "a6e3a1" };
const CURRENT_USER_ID = 11;
const OTHER_USER_ID = 7;
const CURRENT_PLAYER_ID = 10;
const OTHER_PLAYER_ID = 20;

interface SessionInput {
  status?: GameSessionDTO["currentRound"] extends infer Round ? Round extends { status?: infer Status } ? Status : never : never;
  activePlayerId?: number;
  djPlayerId?: number;
  placementCorrect?: boolean;
  placedPosition?: number;
  revealedTitle?: string;
  revealedArtist?: string;
  revealedYear?: number;
}

function buildSession({ status = "AWAITING_PLACEMENT", activePlayerId = 10, djPlayerId = 20, placementCorrect, placedPosition, revealedTitle, revealedArtist, revealedYear }: SessionInput = {}): GameSessionDTO {
  return {
    id: 5,
    groupId: 3,
    winConditionCardCount: 8,
    currentRoundNumber: 2,
    players: [
      { id: 20, userId: OTHER_USER_ID, displayName: "Ben", turnOrder: 1, status: "ACTIVE", tokenCount: 1, timeline: [HEY_YA] },
      { id: 10, userId: CURRENT_USER_ID, displayName: "Ana", turnOrder: 0, status: "ACTIVE", tokenCount: 3, timeline: [TORN, HEY_YA] },
    ],
    currentRound: {
      id: 30,
      roundNumber: 4,
      turnNumber: 2,
      status,
      activePlayerId,
      djPlayerId,
      placedPosition,
      placementCorrect,
      revealedTitle,
      revealedArtist,
      revealedYear,
      bettingSkippedPlayerIds: [CURRENT_PLAYER_ID],
      bets: [
        { playerId: OTHER_PLAYER_ID, position: 1 },
        { playerId: CURRENT_PLAYER_ID, position: 2 },
      ],
    },
  };
}

describe("buildSessionBoardModel", () => {
  it("builds the active player board from the session snapshot", () => {
    const board = buildSessionBoardModel({ session: buildSession(), currentUserId: CURRENT_USER_ID });

    expect(board.players.map((player) => player.displayName)).toEqual(["Ana", "Ben"]);
    expect(board.currentPlayer?.id).toBe(10);
    expect(board.activePlayer?.id).toBe(10);
    expect(board.djPlayer?.id).toBe(20);
    expect(board.role).toBe("active");
    expect(board.isActivePlayer).toBe(true);
    expect(board.isDj).toBe(false);
    expect(board.tokenCount).toBe(3);
    expect(board.cards).toHaveLength(2);
    expect(board.myBet?.position).toBe(2);
    expect(board.takenBetPositions).toEqual([1, 2]);
    expect(board.hasSkippedBetting).toBe(true);
    expect(board.roundNumber).toBe(4);
    expect(board.turnNumber).toBe(2);
    expect(board.winConditionCardCount).toBe(8);
    expect(board.isAwaitingPlacement).toBe(true);
    expect(board.isLocked).toBe(false);
    expect(board.isRevealed).toBe(false);
  });

  it("marks the DJ and keeps the DJ off the active placement role", () => {
    const board = buildSessionBoardModel({ session: buildSession({ activePlayerId: 10, djPlayerId: 20 }), currentUserId: OTHER_USER_ID });

    expect(board.role).toBe("dj");
    expect(board.isDj).toBe(true);
    expect(board.isActivePlayer).toBe(false);
    expect(board.currentPlayer?.id).toBe(20);
  });

  it("treats the round DJ as a spectator in room mode", () => {
    const board = buildSessionBoardModel({
      session: { ...buildSession(), playMode: "ROOM" },
      currentUserId: OTHER_USER_ID,
    });

    expect(board.isDj).toBe(false);
    expect(board.role).toBe("spectator");
    expect(board.isActivePlayer).toBe(false);
  });

  it("marks a signed-in non-player as a spectator with no own bet", () => {
    const board = buildSessionBoardModel({ session: buildSession(), currentUserId: 999 });

    expect(board.role).toBe("spectator");
    expect(board.currentPlayer).toBeUndefined();
    expect(board.myBet).toBeUndefined();
    expect(board.tokenCount).toBe(0);
    expect(board.hasSkippedBetting).toBe(false);
  });

  it("falls back to session defaults when no round exists", () => {
    const board = buildSessionBoardModel({ session: { id: 5, currentRoundNumber: 6, winConditionCardCount: 8, players: [] }, currentUserId: CURRENT_USER_ID });

    expect(board.cards).toEqual([]);
    expect(board.roundNumber).toBe(6);
    expect(board.turnNumber).toBe(1);
    expect(board.role).toBe("spectator");
    expect(board.isAwaitingPlacement).toBe(false);
    expect(board.isLocked).toBe(false);
    expect(board.isRevealed).toBe(false);
  });

  it("removes the revealed scored card from the active timeline until the new timeline arrives", () => {
    const session = buildSession({
      status: "SCORED",
      placementCorrect: true,
      placedPosition: 0,
      revealedTitle: TORN.title,
      revealedArtist: TORN.artist,
      revealedYear: TORN.releaseYear,
    });
    const board = buildSessionBoardModel({ session, currentUserId: CURRENT_USER_ID });

    expect(board.isLocked).toBe(true);
    expect(board.isRevealed).toBe(true);
    expect(board.cards).toEqual([HEY_YA]);
  });
});
