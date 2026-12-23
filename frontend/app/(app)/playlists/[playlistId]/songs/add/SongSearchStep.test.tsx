import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SongSearchStep } from "./SongSearchStep";
import { SEARCH_DEBOUNCE_MILLISECONDS } from "@/hooks/use-debounced-value";

const mocks = vi.hoisted(() => ({ useSearchSongs: vi.fn() }));
const fetchNextPage = vi.fn();
let haveRecommendationsFailed = false;
const toggleQueued = vi.fn();

const recommendedSong = {
  id: 31,
  title: "Recommended One",
  artists: [{ name: "Artist One" }],
  releaseYear: 1999,
};

const searchHit = {
  id: 32,
  title: "Searched Hit",
  artists: [{ name: "Artist Two" }],
  releaseYear: 2001,
};

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={typeof href === "string" ? href : "#"}>{children}</a>
  ),
}));

vi.mock("@/hooks/generated/song-search/song-search", () => ({
  useSearchSongs: (
    params: { query: string },
    options: { query: { enabled: boolean } },
  ) =>
    mocks.useSearchSongs(params, options) ??
    (params.query.trim().length >= 2
      ? { data: [searchHit], isLoading: false }
      : { data: undefined, isLoading: false }),
}));

vi.mock("@/hooks/use-recommended-songs", () => ({
  useRecommendedSongs: () => ({
    data: haveRecommendationsFailed ? undefined : { pages: [{ songs: [recommendedSong], hasMore: true }], pageParams: [0] },
    isError: haveRecommendationsFailed,
    isLoading: false,
    fetchNextPage,
    hasNextPage: true,
    isFetchingNextPage: false,
  }),
}));

describe("SongSearchStep recommendations", () => {
  beforeEach(() => {
    mocks.useSearchSongs.mockReset();
    mocks.useSearchSongs.mockImplementation(({ query }: { query: string }) =>
      query.trim().length >= 2
        ? { data: [searchHit], isLoading: false }
        : { data: undefined, isLoading: false },
    );
    haveRecommendationsFailed = false;
    fetchNextPage.mockReset();
    toggleQueued.mockReset();
  });

  function renderStep() {
    return render(
      <SongSearchStep
        backPath="/playlists/7"
        queue={[]}
        onToggleQueued={toggleQueued}
        onSubmitQueue={vi.fn()}
        isSubmitting={false}
        onStartNewSong={vi.fn()}
      />,
    );
  }

  it("says when suggestions fail to load instead of claiming there are none", () => {
    haveRecommendationsFailed = true;
    renderStep();

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load suggestions.");
    expect(screen.queryByText(/No recommendations yet/)).not.toBeInTheDocument();
  });

  it("says when the search itself fails", async () => {
    vi.useFakeTimers();
    mocks.useSearchSongs.mockImplementation(({ query }: { query: string }) =>
      ({ data: undefined, isLoading: false, isError: query.trim().length >= 2 }),
    );
    renderStep();

    fireEvent.change(screen.getByLabelText("Search by title or artist"), { target: { value: "abba" } });
    await act(async () => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MILLISECONDS));

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't search right now.");
    expect(screen.queryByText("0 results")).not.toBeInTheDocument();
    vi.useRealTimers();
  });

  it("shows recommendations by default with a fetch-more action", () => {
    renderStep();

    expect(screen.getByText("Recommended One")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Fetch more recommendations" }));

    expect(fetchNextPage).toHaveBeenCalledOnce();
  });

  it("queues a recommended song and searches on input", async () => {
    renderStep();

    fireEvent.click(screen.getByTitle("Add to queue"));

    expect(toggleQueued).toHaveBeenCalledWith(recommendedSong);

    fireEvent.change(screen.getByPlaceholderText("Search by title or artist..."), {
      target: { value: "hit" },
    });

    expect(await screen.findByText("Searched Hit")).toBeVisible();
    expect(screen.queryByText("Recommended One")).toBeNull();
  });

  it("sends one search request while the user types quickly", () => {
    vi.useFakeTimers();
    try {
      renderStep();
      mocks.useSearchSongs.mockClear();
      const input = screen.getByPlaceholderText("Search by title or artist...");

      fireEvent.change(input, { target: { value: "h" } });
      fireEvent.change(input, { target: { value: "hi" } });
      fireEvent.change(input, { target: { value: "hit" } });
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
      expect(firstParams).toEqual({ query: "hit" });
      expect(screen.getByText("Searched Hit")).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });
});
