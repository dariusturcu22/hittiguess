import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  cardTiltAwayFromGap,
  describeGap,
  gapIndexForPointer,
  isGapCorrectForYear,
  isGapOpenForBet,
  predictNextTurn,
  secondsUntil,
  timelineBeforeScoredCard,
  timelineEntries,
} from "./gameplay-round";
import { recordServerTime, resetServerClock, serverNow } from "./server-clock";

const CARDS = [
  { songId: 1, title: "Torn", releaseYear: 1998 },
  { songId: 2, title: "Hey Ya!", releaseYear: 2003 },
  { songId: 3, title: "Rolling in the Deep", releaseYear: 2011 },
];

const PLAYERS = [
  { id: 1, displayName: "Ana", turnOrder: 0, status: "ACTIVE" },
  { id: 2, displayName: "Ben", turnOrder: 1, status: "ACTIVE" },
  { id: 3, displayName: "Cy", turnOrder: 2, status: "LEFT" },
  { id: 4, displayName: "Di", turnOrder: 3, status: "ACTIVE" },
] as const;

describe("timelineEntries", () => {
  it("puts a gap before, between, and after every card", () => {
    const entries = timelineEntries(CARDS);

    expect(entries.filter((entry) => entry.kind === "gap").map((entry) => entry.kind === "gap" && entry.gapIndex)).toEqual([0, 1, 2, 3]);
    expect(entries.filter((entry) => entry.kind === "card")).toHaveLength(CARDS.length);
  });
});

describe("gapIndexForPointer", () => {
  it("counts the cards whose center sits left of the pointer", () => {
    expect(gapIndexForPointer(50, [100, 300, 500])).toBe(0);
    expect(gapIndexForPointer(301, [100, 300, 500])).toBe(2);
    expect(gapIndexForPointer(900, [100, 300, 500])).toBe(3);
  });
});

describe("describeGap", () => {
  it("names both neighbors of an inner gap and one neighbor at either end", () => {
    expect(describeGap(CARDS, 1)).toEqual({ before: "Torn", beforeYear: 1998, after: "Hey Ya!", afterYear: 2003 });
    expect(describeGap(CARDS, 0)).toEqual({ before: undefined, beforeYear: undefined, after: "Torn", afterYear: 1998 });
    expect(describeGap(CARDS, 3)).toEqual({ before: "Rolling in the Deep", beforeYear: 2011, after: undefined, afterYear: undefined });
  });
});

describe("cardTiltAwayFromGap", () => {
  const CARD_SIZE_PIXELS = 260;
  const GAP_PIXELS = 12;
  const PART_PIXELS = (CARD_SIZE_PIXELS + GAP_PIXELS) / 2;

  it("parts neighbors by half a card and gap on each side of the landing gap", () => {
    const leftNeighbor = cardTiltAwayFromGap(1, 2, CARD_SIZE_PIXELS, GAP_PIXELS);
    const rightNeighbor = cardTiltAwayFromGap(2, 2, CARD_SIZE_PIXELS, GAP_PIXELS);

    expect(leftNeighbor.shiftPixels).toBe(-PART_PIXELS);
    expect(rightNeighbor.shiftPixels).toBe(PART_PIXELS);
  });

  it("leans cards away more the further they sit from the gap", () => {
    const adjacentLeft = cardTiltAwayFromGap(1, 2, CARD_SIZE_PIXELS, GAP_PIXELS);
    const farLeft = cardTiltAwayFromGap(0, 3, CARD_SIZE_PIXELS, GAP_PIXELS);
    const adjacentRight = cardTiltAwayFromGap(2, 2, CARD_SIZE_PIXELS, GAP_PIXELS);

    expect(adjacentLeft.rotateDegrees).toBe(-2);
    expect(farLeft.rotateDegrees).toBe(-0.5);
    expect(adjacentRight.rotateDegrees).toBe(2);
  });
});

describe("isGapCorrectForYear", () => {
  it("accepts a year between its neighbors and counts ties either way", () => {
    expect(isGapCorrectForYear(CARDS, 2, 2005)).toBe(true);
    expect(isGapCorrectForYear(CARDS, 1, 2003)).toBe(true);
    expect(isGapCorrectForYear(CARDS, 2, 2003)).toBe(true);
    expect(isGapCorrectForYear(CARDS, 0, 2005)).toBe(false);
    expect(isGapCorrectForYear(CARDS, 3, 2020)).toBe(true);
  });
});

describe("isGapOpenForBet", () => {
  it("rejects the active player's gap and gaps another bettor already took", () => {
    expect(isGapOpenForBet(1, 1, [])).toBe(false);
    expect(isGapOpenForBet(2, 1, [2])).toBe(false);
    expect(isGapOpenForBet(0, 1, [2])).toBe(true);
  });
});

describe("predictNextTurn", () => {
  it("rotates the turn and the DJ past players who left", () => {
    const { nextActive, nextDj } = predictNextTurn([...PLAYERS], 2, 1, "ROTATING");

    expect(nextActive?.displayName).toBe("Di");
    expect(nextDj?.displayName).toBe("Ana");
  });

  it("keeps a fixed DJ and skips them for the turn", () => {
    const { nextActive, nextDj } = predictNextTurn([...PLAYERS], 4, 2, "FIXED");

    expect(nextActive?.displayName).toBe("Ana");
    expect(nextDj?.displayName).toBe("Ben");
  });
});

describe("secondsUntil", () => {
  const CLIENT_NOW = Date.parse("2026-10-09T12:00:00Z");
  const SERVER_AHEAD_MILLISECONDS = 30_000;
  const PHASE_LENGTH_MILLISECONDS = 10_000;
  const MILLISECONDS_PER_SECOND = 1_000;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(CLIENT_NOW);
    resetServerClock();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetServerClock();
  });

  it("returns the server-relative value when the browser clock is behind", () => {
    recordServerTime(new Date(CLIENT_NOW + SERVER_AHEAD_MILLISECONDS).toISOString());
    const deadline = new Date(CLIENT_NOW + SERVER_AHEAD_MILLISECONDS + PHASE_LENGTH_MILLISECONDS).toISOString();

    expect(secondsUntil(deadline, Date.now())).toBe((SERVER_AHEAD_MILLISECONDS + PHASE_LENGTH_MILLISECONDS) / MILLISECONDS_PER_SECOND);
    expect(secondsUntil(deadline, serverNow())).toBe(PHASE_LENGTH_MILLISECONDS / MILLISECONDS_PER_SECOND);
  });
});

describe("timelineBeforeScoredCard", () => {
  const TIMELINE = [
    { songId: 1, artist: "Natalie Imbruglia", title: "Torn", releaseYear: 1998 },
    { songId: 2, artist: "OutKast", title: "Hey Ya!", releaseYear: 2003 },
  ];
  const SCORED_CARD = { songId: 3, artist: "Adele", title: "Rolling in the Deep", releaseYear: 2011 };
  const SCORED_ROUND = {
    status: "SCORED" as const,
    placementCorrect: true,
    placedPosition: 1,
    revealedArtist: "Adele",
    revealedTitle: "Rolling in the Deep",
    revealedYear: 2011,
  };

  it("keeps every card while the timeline does not hold the scored card yet", () => {
    expect(timelineBeforeScoredCard(TIMELINE, SCORED_ROUND)).toEqual(TIMELINE);
  });

  it("drops the scored card once the timeline holds it at the placed position", () => {
    const [firstCard, secondCard] = TIMELINE;
    expect(timelineBeforeScoredCard([firstCard, SCORED_CARD, secondCard], SCORED_ROUND)).toEqual(TIMELINE);
  });

  it("keeps every card for a wrong placement or an unscored round", () => {
    const [firstCard, secondCard] = TIMELINE;
    const holdingTimeline = [firstCard, SCORED_CARD, secondCard];
    expect(timelineBeforeScoredCard(holdingTimeline, { ...SCORED_ROUND, placementCorrect: false })).toEqual(holdingTimeline);
    expect(timelineBeforeScoredCard(holdingTimeline, { ...SCORED_ROUND, status: "REVEALED" })).toEqual(holdingTimeline);
    expect(timelineBeforeScoredCard(holdingTimeline, undefined)).toEqual(holdingTimeline);
  });
});
