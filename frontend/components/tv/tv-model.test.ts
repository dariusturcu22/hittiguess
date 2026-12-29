import { describe, expect, it } from "vitest";

import { HIDDEN_CARD_KEY, bettingTimeline, guessCredits, guessText, placingTimeline, shortGuessText, tvOutcome, tvPlayers } from "./tv-model";

const CARDS = [
  { songId: 1, releaseYear: 1970, position: 0 },
  { songId: 2, releaseYear: 1980, position: 1 },
  { songId: 3, releaseYear: 1990, position: 2 },
];
const PLAYERS = [
  { id: 10, displayName: "Mara", status: "ACTIVE" as const },
  { id: 20, displayName: "Theo", status: "ACTIVE" as const },
  { id: 30, displayName: "Lena", status: "LEFT" as const },
];

describe("timelines", () => {
  it("puts the hidden card where the player holds it, and last while it is not held", () => {
    expect(placingTimeline(CARDS, 1).items.map((item) => item.key)).toEqual(["1", HIDDEN_CARD_KEY, "2", "3"]);
    expect(placingTimeline(CARDS, null).items.map((item) => item.key)).toEqual(["1", "2", "3", HIDDEN_CARD_KEY]);
  });

  it("marks the free, taken and blocked betting spots", () => {
    const timeline = bettingTimeline(CARDS, 1, [{ playerId: 20, position: 0 }, { playerId: 30, position: 3 }]);

    expect(timeline.items.map((item) => [item.key, item.gap, item.bettorId])).toEqual([
      ["1", "bet", 20],
      [HIDDEN_CARD_KEY, "blank", undefined],
      ["2", "blank", undefined],
      ["3", "free", undefined],
    ]);
    expect(timeline.trailingGap).toBe("bet");
    expect(timeline.trailingBettorId).toBe(30);
  });

  it("blocks the last spot when the card is placed at the end", () => {
    const timeline = bettingTimeline(CARDS, 3, []);

    expect(timeline.items.at(-1)).toEqual({ key: HIDDEN_CARD_KEY, gap: "blank" });
    expect(timeline.trailingGap).toBe("blank");
  });
});

describe("tvPlayers", () => {
  it("leaves out players who left and a fixed DJ, and keeps the colors of the turn order", () => {
    expect(tvPlayers(PLAYERS, "ROTATING", 10).map((player) => player.name)).toEqual(["Mara", "Theo"]);
    expect(tvPlayers(PLAYERS, "FIXED", 10)).toEqual([expect.objectContaining({ name: "Theo", colorIndex: 1 })]);
  });
});

describe("guessCredits", () => {
  it("joins the guesses of one player", () => {
    const credits = guessCredits([
      { playerId: 20, displayName: "Theo", artistGuessed: true },
      { playerId: 30, displayName: "Lena", titleGuessed: true },
      { playerId: 20, displayName: "Theo", titleGuessed: true },
    ]);

    expect(credits.map(guessText)).toEqual(["Theo got the artist and title", "Lena got the title"]);
    expect(credits.map(shortGuessText)).toEqual(["got both", "got the title"]);
  });
});

describe("tvOutcome", () => {
  const base = { cards: CARDS, activePlayer: PLAYERS.at(0), players: PLAYERS, releaseYear: 1985 };

  it("gives a correct card to the active player", () => {
    expect(tvOutcome({ ...base, isCorrect: true, bets: [] })).toMatchObject({ winnerId: 10, text: "Mara keeps the card" });
  });

  it("gives a wrong card to the correct bet", () => {
    expect(tvOutcome({ ...base, isCorrect: false, bets: [{ playerId: 30, position: 0 }, { playerId: 20, position: 2 }] })).toMatchObject({ winnerId: 20, text: "Theo gets the card" });
  });

  it("gives a wrong card to nobody without a correct bet", () => {
    expect(tvOutcome({ ...base, isCorrect: false, bets: [{ playerId: 20, position: 0 }] })).toMatchObject({ winnerId: undefined, text: "Nobody gets the card" });
  });
});
