import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readPlayerId } from "./player-id";

const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

describe("readPlayerId", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("makes one random ID and keeps it", () => {
    const playerId = readPlayerId();
    expect(playerId).toMatch(UUID_PATTERN);
    expect(readPlayerId()).toBe(playerId);
  });

  it("gives no ID when the browser blocks storage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    expect(readPlayerId()).toBeNull();
  });
});
