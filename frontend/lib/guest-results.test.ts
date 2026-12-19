import { afterEach, describe, expect, it } from "vitest";

import { hasGuestSessionResultsForPath, readGuestSessionResults, saveGuestSessionResults } from "./guest-results";

const SAMPLE_RESULTS = {
  groupId: 7,
  cardCountRanking: [{ playerId: 1, displayName: "Guesty", cardCount: 5, rank: 1 }],
  mostArtistsGuessed: [],
  mostTitlesGuessed: [],
};

describe("guest-results", () => {
  afterEach(() => {
    window.sessionStorage.clear();
  });

  it("saves and reads results for a valid session id", () => {
    saveGuestSessionResults(42, SAMPLE_RESULTS);

    expect(readGuestSessionResults(42)).toEqual(SAMPLE_RESULTS);
    expect(readGuestSessionResults(99)).toBeNull();
  });

  it("ignores malformed stored data", () => {
    window.sessionStorage.setItem("hittiguess-guest-results-42", "not-json");
    expect(readGuestSessionResults(42)).toBeNull();

    window.sessionStorage.setItem("hittiguess-guest-results-42", JSON.stringify({ groupId: 7 }));
    expect(readGuestSessionResults(42)).toBeNull();
  });

  it("matches session and results routes that have saved guest results", () => {
    saveGuestSessionResults(42, SAMPLE_RESULTS);

    expect(hasGuestSessionResultsForPath("/sessions/42/results")).toBe(true);
    expect(hasGuestSessionResultsForPath("/sessions/42")).toBe(true);
    expect(hasGuestSessionResultsForPath("/sessions/99/results")).toBe(false);
    expect(hasGuestSessionResultsForPath("/sessions/99")).toBe(false);
    expect(hasGuestSessionResultsForPath("/playlists")).toBe(false);
  });
});
