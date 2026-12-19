import { describe, expect, it } from "vitest";
import { formatPlaylistCreation, formatSongDuration } from "./playlist-metadata";

describe("playlist metadata display", () => {
  it("formats duration with padded seconds and supports long videos", () => {
    const shortDurationSeconds = 185;
    const longDurationSeconds = 3601;
    expect(formatSongDuration(shortDurationSeconds)).toBe("3:05");
    expect(formatSongDuration(longDurationSeconds)).toBe("60:01");
  });

  it("shows an empty cell for missing or invalid duration", () => {
    expect(formatSongDuration(null)).toBe("");
    expect(formatSongDuration(undefined)).toBe("");
    expect(formatSongDuration(Number.NaN)).toBe("");
    const invalidDurationSeconds = -1;
    expect(formatSongDuration(invalidDurationSeconds)).toBe("");
  });

  it("formats creation dates in UTC without the old prefix or legacy placeholders", () => {
    expect(formatPlaylistCreation("2026-10-09T23:30:00Z")).toBe("9 Oct 2026");
    expect(formatPlaylistCreation(null)).toBe("");
    expect(formatPlaylistCreation("invalid")).toBe("");
  });
});
