import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GroupDetailDTO } from "@/hooks/models/groupDetailDTO";
import type { SongChoice } from "@/lib/song-choice";

import { useGroupSongCheck, useSongChoiceCheck } from "./use-group-song-check";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/axios-instance", () => ({ customInstance: request }));

const GROUP = { id: 1, winConditionCardCount: 5, members: [{ isConnected: true }], playlists: [] } as unknown as GroupDetailDTO;
const choose = (...playlistIds: number[]): SongChoice => ({ difficultyTier: null, playlistIds, confirmedYearsOnly: false });
const answer = (availableSongCount: number) => ({ availableSongCount, requiredSongCount: 10, playerCount: 2, enoughSongs: true });

function renderCheck(initialChoice: SongChoice) {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  return renderHook(({ choice }) => useSongChoiceCheck(1, GROUP, choice), { wrapper, initialProps: { choice: initialChoice } });
}

describe("useSongChoiceCheck", () => {
  beforeEach(() => { request.mockReset(); });

  it("asks nothing while nothing is chosen", async () => {
    const { result } = renderCheck(choose());
    await act(async () => {});
    expect(request).not.toHaveBeenCalled();
    expect(result.current.songCheck).toBeUndefined();
  });

  it("sends one request for quick taps and keeps the last answer until then", async () => {
    request.mockResolvedValueOnce(answer(48)).mockResolvedValueOnce(answer(120));
    const { result, rerender } = renderCheck(choose(3));
    await waitFor(() => expect(result.current.songCheck?.availableSongCount).toBe(48));

    rerender({ choice: choose(3, 1) });
    rerender({ choice: choose(3, 1, 2) });
    expect(result.current.songCheck?.availableSongCount).toBe(48);
    await waitFor(() => expect(result.current.songCheck?.availableSongCount).toBe(120));

    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ params: { playlistIds: "1,2,3", confirmedYearsOnly: false } }));
  });

  it("never shows a playlist count for a difficulty", async () => {
    request.mockResolvedValue(answer(48));
    const { result, rerender } = renderCheck(choose(3));
    await waitFor(() => expect(result.current.songCheck).toBeDefined());
    rerender({ choice: { difficultyTier: "EASY", playlistIds: [], confirmedYearsOnly: false } });
    expect(result.current.songCheck).toBeUndefined();
    await waitFor(() => expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ params: { difficultyTier: "EASY" } })));
  });

  it("reports a refused choice", async () => {
    request.mockRejectedValue(new Error("gone"));
    const { result } = renderCheck(choose(3));
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    expect(result.current.songCheck).toBeUndefined();
  });
});

describe("useGroupSongCheck", () => {
  beforeEach(() => { request.mockReset(); });

  it("asks again when a member becomes the TV, because the TV does not play", async () => {
    request.mockResolvedValue(answer(48));
    const members = [{ id: 1, isConnected: true }, { id: 2, isConnected: true }, { id: 3, isConnected: true }];
    const groupWithTv = (tvMemberId?: number) => ({ ...GROUP, members, tvMemberId }) as unknown as GroupDetailDTO;
    const queryClient = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    const { rerender } = renderHook(({ group }) => useGroupSongCheck(1, group, true), { wrapper, initialProps: { group: groupWithTv() } });
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));

    rerender({ group: groupWithTv(3) });
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  });
});
