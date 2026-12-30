import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SongSearchStep } from "./SongSearchStep";
import type { SongDTO } from "@/hooks/models";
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

describe("SongSearchStep queue", () => {
  const queuedSongs = [31, 32, 33].map((id) => ({ id, title: `Queued ${id}`, artists: [{ name: "Artist" }], releaseYear: 1999 })) as unknown as SongDTO[];

  function QueueHost() {
    const [queue, setQueue] = useState(queuedSongs);
    const toggle = (song: SongDTO) => setQueue((current) =>
      current.some((queued) => queued.id === song.id) ? current.filter((queued) => queued.id !== song.id) : [...current, song]);
    return <SongSearchStep backPath="/playlists/7" queue={queue} onToggleQueued={toggle} onSubmitQueue={vi.fn()} isSubmitting={false} onStartNewSong={vi.fn()} />;
  }

  const queueTitles = () => within(screen.getByRole("complementary", { name: "Songs to add", hidden: true })).getAllByText(/^Queued/).map((title) => title.textContent);

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps a removed row in its place until it has faded, and counts it out at once", () => {
    vi.useFakeTimers();
    render(<QueueHost />);

    fireEvent.click(screen.getByRole("button", { name: "Remove Queued 32 from queue" }));

    expect(screen.getByRole("heading", { name: "To add (2)" })).toBeVisible();
    expect(queueTitles()).toEqual(["Queued 31", "Queued 32", "Queued 33"]);
    expect(screen.getByText("Queued 32").closest(".add-queue-row")).toHaveAttribute("inert");
    act(() => vi.runAllTimers());
    expect(queueTitles()).toEqual(["Queued 31", "Queued 33"]);
  });

  it("keeps the order when two rows leave together", () => {
    vi.useFakeTimers();
    render(<QueueHost />);

    fireEvent.click(screen.getByRole("button", { name: "Remove Queued 31 from queue" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Queued 33 from queue" }));

    expect(queueTitles()).toEqual(["Queued 31", "Queued 32", "Queued 33"]);
    act(() => vi.runAllTimers());
    expect(queueTitles()).toEqual(["Queued 32"]);
  });
});
