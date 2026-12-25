import { describe, expect, it } from "vitest";

import { BETTING_WINDOW_MILLISECONDS } from "./gameplay-round";

describe("the betting window", () => {
  it("lasts 30 seconds, the same as on the server", () => {
    expect(BETTING_WINDOW_MILLISECONDS).toBe(30_000);
  });
});
