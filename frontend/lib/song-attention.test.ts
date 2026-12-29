import { describe, expect, it } from "vitest";

import { songYearMark } from "./song-attention";

describe("songYearMark", () => {
  it("asks for a review when the song needs one", () => {
    expect(songYearMark({ needsUserAttention: true, yearUnconfirmed: true })).toBe("needs-review");
  });

  it("marks every other song whose year is not confirmed", () => {
    expect(songYearMark({ needsUserAttention: false, yearUnconfirmed: true })).toBe("unconfirmed");
  });

  it("leaves a confirmed year without a mark", () => {
    expect(songYearMark({ needsUserAttention: false, yearUnconfirmed: false })).toBeNull();
  });
});
