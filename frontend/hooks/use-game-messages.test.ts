import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GAME_MESSAGE_DURATION_MILLISECONDS, MAXIMUM_VISIBLE_GAME_MESSAGES, useGameMessages } from "./use-game-messages";
import { LEAVE_DURATION_MILLISECONDS } from "./use-leaving-value";

const MESSAGE_GAP_MILLISECONDS = 1_000;

describe("useGameMessages", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("keeps every message for its own time, so a new one does not replace another", () => {
    const { result } = renderHook(() => useGameMessages());
    act(() => result.current.addMessage({ text: "Ana guessed the artist" }));
    act(() => vi.advanceTimersByTime(MESSAGE_GAP_MILLISECONDS));
    act(() => result.current.addMessage({ text: "Ben guessed the title" }));
    expect(result.current.messages.map((message) => message.text)).toEqual(["Ana guessed the artist", "Ben guessed the title"]);

    act(() => vi.advanceTimersByTime(GAME_MESSAGE_DURATION_MILLISECONDS - MESSAGE_GAP_MILLISECONDS));
    expect(result.current.messages.map((message) => message.isLeaving)).toEqual([true, false]);

    act(() => vi.advanceTimersByTime(LEAVE_DURATION_MILLISECONDS));
    expect(result.current.messages.map((message) => message.text)).toEqual(["Ben guessed the title"]);
  });

  it("lets the oldest message leave when there are too many", () => {
    const { result } = renderHook(() => useGameMessages());
    act(() => {
      Array.from({ length: MAXIMUM_VISIBLE_GAME_MESSAGES + 1 }, (_, messageIndex) => result.current.addMessage({ text: `Message ${messageIndex}` }));
    });
    act(() => vi.advanceTimersByTime(LEAVE_DURATION_MILLISECONDS));

    expect(result.current.messages).toHaveLength(MAXIMUM_VISIBLE_GAME_MESSAGES);
    expect(result.current.messages.map((message) => message.text)).not.toContain("Message 0");
  });

  it("clears the shown messages with their leave motion", () => {
    const { result } = renderHook(() => useGameMessages());
    act(() => result.current.addMessage({ text: "Ana guessed the artist" }));
    act(() => result.current.clearMessages());
    expect(result.current.messages.every((message) => message.isLeaving)).toBe(true);

    act(() => vi.advanceTimersByTime(LEAVE_DURATION_MILLISECONDS));
    expect(result.current.messages).toEqual([]);
  });
});
