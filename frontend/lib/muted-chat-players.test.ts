import { afterEach, describe, expect, it } from "vitest";

import { loadMutedChatPlayerIds, MUTED_CHAT_PLAYERS_STORAGE_KEY, setChatPlayerMuted } from "./muted-chat-players";

describe("muted chat players", () => {
  afterEach(() => window.localStorage.clear());

  it("mutes a player once and unmutes them", () => {
    setChatPlayerMuted(12, true);
    setChatPlayerMuted(12, true);
    setChatPlayerMuted(13, true);
    expect(loadMutedChatPlayerIds()).toEqual([12, 13]);

    setChatPlayerMuted(12, false);
    expect(loadMutedChatPlayerIds()).toEqual([13]);
  });

  it("treats an unreadable stored value as nobody muted", () => {
    window.localStorage.setItem(MUTED_CHAT_PLAYERS_STORAGE_KEY, "{not json");

    expect(loadMutedChatPlayerIds()).toEqual([]);
  });
});
