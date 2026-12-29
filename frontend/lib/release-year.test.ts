import { describe, expect, it } from "vitest";

import { formatReleaseYear } from "./release-year";

describe("formatReleaseYear", () => {
  it("shows a known year", () => {
    expect(formatReleaseYear(1975)).toBe("1975");
  });

  it.each([0, null, undefined])("says No year for %s", (releaseYear) => {
    expect(formatReleaseYear(releaseYear)).toBe("No year");
  });
});
