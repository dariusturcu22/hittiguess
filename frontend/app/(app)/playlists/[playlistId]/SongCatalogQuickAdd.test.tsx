import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SongDTO } from "@/hooks/models";
import { SongCatalogQuickAdd } from "./SongCatalogQuickAdd";
import { SEARCH_DEBOUNCE_MILLISECONDS } from "@/hooks/use-debounced-value";

const mockCreateSong = vi.fn();
const mocks = vi.hoisted(() => ({ useSearchSongs: vi.fn() }));

const searchResult: SongDTO = {
  id: 7,
  artists: [{ name: "Catalog Artist" }],
  title: "Catalog Song",
  releaseYear: 2001,
  youtubeId: "xyz789",
  verificationStatus: "VERIFIED",
  needsUserAttention: false,
};

vi.mock("@/hooks/generated/song-search/song-search", () => ({
  useSearchSongs: (
    params: { query: string },
    options: { query: { enabled: boolean } },
  ) =>
    mocks.useSearchSongs(params, options) ??
    ({ data: [searchResult], isLoading: false }),
}));

vi.mock("@/hooks/generated/playlist-management/playlist-management", () => ({
  getGetPlaylistQueryKey: (playlistId: number) => ["playlist", playlistId],
  useCreateSong: () => ({ mutate: mockCreateSong, isPending: false }),
}));

function renderWithProviders() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <SongCatalogQuickAdd playlistId={1} />
    </QueryClientProvider>,
  );
}

describe("SongCatalogQuickAdd", () => {
  beforeEach(() => {
    mockCreateSong.mockReset();
    mocks.useSearchSongs.mockReset();
  });

  it("searches the catalog and adds a matching song", async () => {
    renderWithProviders();

    fireEvent.change(screen.getByPlaceholderText("Search songs..."), {
      target: { value: "catalog" },
    });

    await waitFor(() => {
      expect(screen.getByText("Catalog Song")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /add/i }));

    expect(mockCreateSong).toHaveBeenCalledWith(
      expect.objectContaining({
        playlistId: 1,
        data: expect.objectContaining({
          youtubeId: "xyz789",
          title: "Catalog Song",
          artist: "Catalog Artist",
          releaseYear: 2001,
        }),
      }),
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    );
  });

  it("sends one catalog search request while the user types quickly", () => {
    vi.useFakeTimers();
    try {
      renderWithProviders();
      mocks.useSearchSongs.mockClear();
      const input = screen.getByPlaceholderText("Search songs...");

      fireEvent.change(input, { target: { value: "c" } });
      fireEvent.change(input, { target: { value: "ca" } });
      fireEvent.change(input, { target: { value: "cat" } });
      expect(
        mocks.useSearchSongs.mock.calls.filter(
          ([, options]) => options?.query?.enabled === true,
        ),
      ).toHaveLength(0);

      act(() => {
        vi.advanceTimersByTime(SEARCH_DEBOUNCE_MILLISECONDS);
      });

      const enabledCalls = mocks.useSearchSongs.mock.calls.filter(
        ([, options]) => options?.query?.enabled === true,
      );
      const [firstEnabledCall] = enabledCalls;
      const [firstParams] = firstEnabledCall;
      expect(enabledCalls).toHaveLength(1);
      expect(firstParams).toEqual({ query: "cat" });
      expect(screen.getByText("Catalog Song")).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });
});
