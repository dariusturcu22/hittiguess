import { act, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SessionTvPage from "./page";
import type { GameSessionDTO } from "@/hooks/models/gameSessionDTO";

let mockSessionData: GameSessionDTO | undefined;
let hasSessionFailed = false;

vi.mock("@/hooks/generated/game-session/game-session", () => ({
  useGetSession: () => ({ data: mockSessionData, isLoading: false, isError: hasSessionFailed, refetch: vi.fn() }),
}));

let roundEventHandler: ((event: { type: string }) => void) | undefined;

vi.mock("@/hooks/use-game-session-realtime", () => ({
  SONG_SKIPPED_EVENT: "SONG_SKIPPED",
  useGameSessionRealtime: (_sessionId: number, handler: (event: { type: string }) => void) => {
    roundEventHandler = handler;
    return {};
  },
}));

vi.mock("@/lib/server-clock", () => ({
  useServerNow: () => Date.parse("2026-10-30T12:00:00Z"),
}));

const SESSION_PARAMS = Promise.resolve({ sessionId: "1" });

async function renderTv() {
  let result: ReturnType<typeof render> | undefined;
  await act(async () => {
    result = render(
      <Suspense fallback={null}>
        <SessionTvPage params={SESSION_PARAMS} />
      </Suspense>,
    );
  });
  return result!;
}

function turnSession(): GameSessionDTO {
  return {
    id: 1,
    groupId: 2,
    playMode: "ROOM",
    currentRoundNumber: 4,
    players: [
      { id: 10, userId: 101, displayName: "Darius", turnOrder: 0, timeline: [{ songId: 1, artist: "Adele", title: "Rolling in the Deep", releaseYear: 2011, color: "f9e2af", position: 0 }] },
      { id: 20, userId: 102, displayName: "Lena", turnOrder: 1, timeline: [] },
    ],
    currentRound: {
      roundNumber: 4,
      turnNumber: 4,
      activePlayerId: 10,
      djPlayerId: 20,
      status: "AWAITING_PLACEMENT",
      placementEndsAt: "2026-10-30T12:02:28Z",
    },
  } as GameSessionDTO;
}

describe("SessionTvPage", () => {
  beforeEach(() => {
    mockSessionData = turnSession();
    hasSessionFailed = false;
  });

  it("shows a loading state before the game arrives", async () => {
    mockSessionData = undefined;
    await renderTv();

    expect(await screen.findByText("Loading game...")).toBeVisible();
  });

  it("shows an error with a retry when the game cannot be loaded", async () => {
    mockSessionData = undefined;
    hasSessionFailed = true;
    await renderTv();

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load this game.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  it("shows the round, the active player's turn, the timer and the DJ name", async () => {
    const { container } = await renderTv();

    await screen.findByText("Darius's turn");
    expect(container.querySelector("h1")?.textContent).toBe("Round 4");
    expect(screen.getByText("2:28")).toBeVisible();
    expect(screen.getByText("Lena")).toBeVisible();
  });

  it("shows the active player's placed timeline card", async () => {
    await renderTv();

    expect(await screen.findByText("Adele")).toBeVisible();
    expect(screen.getByText("2011")).toBeVisible();
  });

  it("shows no controls, no guess fields and no link-out", async () => {
    await renderTv();

    await screen.findByText("Darius's turn");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /lock in/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /open on youtube/i })).toBeNull();
  });

  it("shows the hidden mystery card during an unrevealed turn and hides it after reveal", async () => {
    const { container, rerender } = await renderTv();

    await screen.findByText("Darius's turn");
    expect(container.querySelector("[data-waveform]")).not.toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();

    mockSessionData = {
      ...turnSession(),
      currentRound: {
        ...turnSession().currentRound,
        status: "REVEALED",
        placementCorrect: true,
      },
    } as GameSessionDTO;
    await act(async () => {
      rerender(
        <Suspense fallback={null}>
          <SessionTvPage params={SESSION_PARAMS} />
        </Suspense>,
      );
    });

    expect(container.querySelector("[data-waveform]")).toBeNull();
    expect(screen.getByText("Correct")).toBeVisible();
  });

  it("announces a skipped song without naming it", async () => {
    const { container } = await renderTv();
    await screen.findByText("Darius's turn");

    act(() => roundEventHandler?.({ type: "SONG_SKIPPED" }));

    expect(screen.getByRole("status")).toHaveTextContent("Song skipped. New song coming up.");
    expect(container.querySelector("[data-song-skipped-notice]")).toHaveTextContent("Song skipped. New song coming up.");
  });
});
