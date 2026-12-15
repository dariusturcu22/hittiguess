import { describe, expect, it } from "vitest";

import { linkOutForRound } from "./round-link-out";

const CURRENT_ROUND_ID = 12;
const EARLIER_ROUND_ID = 11;
const LINK_OUT = { roundId: CURRENT_ROUND_ID, title: "Levitating" };

describe("linkOutForRound", () => {
  it("returns the link-out of the current round", () => {
    expect(linkOutForRound(LINK_OUT, CURRENT_ROUND_ID)).toBe(LINK_OUT);
  });

  it("ignores the link-out of another round", () => {
    expect(linkOutForRound({ ...LINK_OUT, roundId: EARLIER_ROUND_ID }, CURRENT_ROUND_ID)).toBeUndefined();
  });

  it("returns nothing without a link-out or a current round", () => {
    expect(linkOutForRound(undefined, CURRENT_ROUND_ID)).toBeUndefined();
    expect(linkOutForRound(LINK_OUT, undefined)).toBeUndefined();
  });
});
