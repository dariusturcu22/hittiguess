import { fireEvent, render as renderComponent, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import RecheckSongsPage from "./page";

const QUEUED_SONG_COUNT = 3;
const SERVER_PAGE_SIZE = 3;
const OCTOBER = "2026-10";
const SEPTEMBER = "2026-09";

const hooks = vi.hoisted(() => ({
  months: { data: [] as unknown[], isLoading: false, isError: false, refetch: vi.fn() },
  songsByMonth: {} as Record<string, unknown[]>,
  serverPageSize: 0,
  fetchCandidates: vi.fn(),
  mutateAsync: vi.fn(),
  isPending: false,
}));
const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock("sonner", () => ({ toast: toastMock }));
vi.mock("@/hooks/generated/admin-song-catalog/admin-song-catalog", () => ({
  useRecheckCandidateMonths: () => hooks.months,
  getRecheckCandidatesQueryKey: (params: unknown) => ["/api/admin/songs/recheck-candidates", params],
  recheckCandidates: hooks.fetchCandidates,
}));
vi.mock("@/hooks/generated/admin-song-pipeline/admin-song-pipeline", () => ({
  useRecheckSongs: () => ({ mutateAsync: hooks.mutateAsync, isPending: hooks.isPending }),
}));

function song(songId: number, title: string, lastCheckedAt: string, overrides: Record<string, unknown> = {}) {
  return {
    songId,
    title,
    artists: ["Artist"],
    releaseYear: 2000,
    verificationStatus: "VERIFIED",
    inActiveGame: false,
    lastCheckedAt,
    ...overrides,
  };
}

const OCTOBER_SONGS = [
  song(1, "Dragostea Din Tei", "2026-10-28T10:00:00Z"),
  song(2, "What Is Love", "2026-10-27T10:00:00Z"),
  song(3, "Zi-mi", "2026-10-26T10:00:00Z", { verificationStatus: "NEEDS_REVIEW" }),
  song(4, "Barbie Girl", "2026-10-25T10:00:00Z", { inActiveGame: true }),
];
const SEPTEMBER_SONGS = [
  song(5, "Take Five", "2026-09-12T10:00:00Z"),
  song(6, "Motorul", "2026-09-02T10:00:00Z"),
];
const MONTHS = [
  { month: OCTOBER, songCount: OCTOBER_SONGS.length, lockedCount: 1 },
  { month: SEPTEMBER, songCount: SEPTEMBER_SONGS.length, lockedCount: 0 },
];

function render() {
  return renderComponent(
    <QueryClientProvider client={new QueryClient()}>
      <RecheckSongsPage />
    </QueryClientProvider>,
  );
}

function checkbox(name: string | RegExp) {
  return screen.getByRole("checkbox", { name });
}

async function renderLoaded() {
  render();
  await screen.findByText("Dragostea Din Tei");
}

function request(months: string[], songIds: number[] = [], excludedSongIds: number[] = []) {
  return { data: { all: false, months, songIds, excludedSongIds } };
}

describe("RecheckSongsPage", () => {
  beforeEach(() => {
    hooks.months = { data: MONTHS, isLoading: false, isError: false, refetch: vi.fn() };
    hooks.songsByMonth = { [OCTOBER]: OCTOBER_SONGS, [SEPTEMBER]: SEPTEMBER_SONGS };
    hooks.serverPageSize = OCTOBER_SONGS.length;
    hooks.fetchCandidates.mockReset();
    hooks.fetchCandidates.mockImplementation(async ({ month, page }: { month: string; page: number }) => {
      const songs = hooks.songsByMonth[month] ?? [];
      const first = page * hooks.serverPageSize;
      return {
        items: songs.slice(first, first + hooks.serverPageSize),
        page,
        size: hooks.serverPageSize,
        totalElements: songs.length,
        hasMore: first + hooks.serverPageSize < songs.length,
      };
    });
    hooks.mutateAsync.mockReset();
    hooks.isPending = false;
    toastMock.success.mockReset();
    toastMock.error.mockReset();
  });

  it("lists months in server order and loads songs only for the newest expanded month", async () => {
    await renderLoaded();

    const months = screen.getAllByTestId("recheck-month");
    expect(months).toHaveLength(2);
    expect(within(months[0]).getByText("October 2026")).toBeInTheDocument();
    expect(within(months[1]).getByText("September 2026")).toBeInTheDocument();
    expect(within(months[0]).getAllByTestId("recheck-song-row")).toHaveLength(4);
    expect(within(months[1]).queryAllByTestId("recheck-song-row")).toHaveLength(0);
    expect(within(months[0]).getByText(/0 of 3 selected/)).toBeInTheDocument();
    expect(screen.getByText(/Grouped by month last checked/)).toBeInTheDocument();
    expect(hooks.fetchCandidates).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Expand September 2026" }));
    expect(await screen.findByText("Take Five")).toBeInTheDocument();
    expect(within(screen.getAllByTestId("recheck-month")[1]).getAllByTestId("recheck-song-row")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Collapse October 2026" }));
    expect(within(screen.getAllByTestId("recheck-month")[0]).queryAllByTestId("recheck-song-row")).toHaveLength(0);
  });

  it("appends the next page of a month in server order", async () => {
    hooks.serverPageSize = SERVER_PAGE_SIZE;
    await renderLoaded();

    expect(screen.queryByText("Barbie Girl")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Load more songs" }));

    expect(await screen.findByText("Barbie Girl")).toBeInTheDocument();
    expect(
      screen.getAllByTestId("recheck-song-row").map((row) => within(row).getByRole("checkbox").getAttribute("aria-label")),
    ).toEqual(["Select Dragostea Din Tei", "Select What Is Love", "Select Zi-mi", "Select Barbie Girl"]);
    expect(screen.queryByRole("button", { name: "Load more songs" })).not.toBeInTheDocument();
  });

  it("disables a song in an active game and marks it", async () => {
    await renderLoaded();

    expect(checkbox("Select Barbie Girl")).toBeDisabled();
    expect(screen.getByText("IN AN ACTIVE GAME")).toBeInTheDocument();
    expect(checkbox("Select Zi-mi")).toBeEnabled();
  });

  it("selects and clears a whole month, leaving the locked song out", async () => {
    await renderLoaded();

    fireEvent.click(checkbox("Select October 2026"));
    expect(checkbox("Select October 2026")).toBeChecked();
    expect(checkbox("Select Dragostea Din Tei")).toBeChecked();
    expect(checkbox("Select Barbie Girl")).not.toBeChecked();
    expect(screen.getByText(/3 of 3 selected/)).toBeInTheDocument();
    expect(screen.getByText("Recheck 3 songs")).toBeInTheDocument();

    fireEvent.click(checkbox("Select October 2026"));
    expect(checkbox("Select October 2026")).not.toBeChecked();
    expect(checkbox("Select Dragostea Din Tei")).not.toBeChecked();
    expect(screen.queryByTestId("recheck-action-bar")).not.toBeInTheDocument();
  });

  it("shows the month and select all boxes as indeterminate while partly selected", async () => {
    await renderLoaded();

    fireEvent.click(checkbox("Select Dragostea Din Tei"));

    expect(checkbox("Select October 2026")).toHaveAttribute("aria-checked", "mixed");
    expect(checkbox("Select September 2026")).toHaveAttribute("aria-checked", "false");
    expect(checkbox("Select all")).toHaveAttribute("aria-checked", "mixed");
    expect(screen.getByText(/1 of 3 selected/)).toBeInTheDocument();
    expect(screen.getByText("Recheck 1 song")).toBeInTheDocument();
  });

  it("select all covers songs on pages and months that are not loaded", async () => {
    hooks.serverPageSize = SERVER_PAGE_SIZE;
    hooks.mutateAsync.mockResolvedValue({ affected: 5 });
    await renderLoaded();

    fireEvent.click(checkbox("Select all"));

    expect(checkbox("Select all")).toBeChecked();
    expect(checkbox("Select October 2026")).toBeChecked();
    expect(checkbox("Select September 2026")).toBeChecked();
    expect(hooks.fetchCandidates).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Recheck 5 songs" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => expect(hooks.mutateAsync).toHaveBeenCalled());
    expect(hooks.mutateAsync).toHaveBeenCalledWith(request([OCTOBER, SEPTEMBER]));
  });

  it("clears every selection when select all is unchecked", async () => {
    await renderLoaded();

    fireEvent.click(checkbox("Select all"));
    fireEvent.click(checkbox("Select all"));

    expect(screen.queryByTestId("recheck-action-bar")).not.toBeInTheDocument();
  });

  it("excludes a song unchecked inside a fully selected month", async () => {
    hooks.mutateAsync.mockResolvedValue({ affected: 4 });
    await renderLoaded();

    fireEvent.click(checkbox("Select all"));
    fireEvent.click(checkbox("Select Zi-mi"));
    fireEvent.click(screen.getByRole("button", { name: "Recheck 4 songs" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => expect(hooks.mutateAsync).toHaveBeenCalled());
    expect(hooks.mutateAsync).toHaveBeenCalledWith(request([OCTOBER, SEPTEMBER], [], [3]));
  });

  it("opens a confirmation first and sends nothing until it is confirmed", async () => {
    await renderLoaded();
    fireEvent.click(checkbox("Select October 2026"));

    fireEvent.click(screen.getByRole("button", { name: "Recheck 3 songs" }));

    expect(screen.getByText("Recheck 3 songs?")).toBeInTheDocument();
    expect(screen.getByText(/low priority/)).toBeInTheDocument();
    expect(screen.getByText(/active game are skipped/)).toBeInTheDocument();
    expect(hooks.mutateAsync).not.toHaveBeenCalled();
  });

  it("sends single songs as ids, toasts the result, and clears the selection", async () => {
    hooks.mutateAsync.mockResolvedValue({ affected: QUEUED_SONG_COUNT });
    await renderLoaded();
    fireEvent.click(checkbox("Select Zi-mi"));
    fireEvent.click(checkbox("Select Dragostea Din Tei"));

    fireEvent.click(screen.getByRole("button", { name: "Recheck 2 songs" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() =>
      expect(toastMock.success).toHaveBeenCalledWith("Queued 3 songs for a recheck.", expect.anything()),
    );
    expect(hooks.mutateAsync).toHaveBeenCalledWith(request([], [1, 3]));
    expect(screen.queryByTestId("recheck-action-bar")).not.toBeInTheDocument();
  });

  it("keeps the selection when the request fails", async () => {
    hooks.mutateAsync.mockRejectedValue(new Error("boom"));
    await renderLoaded();
    fireEvent.click(checkbox("Select October 2026"));

    fireEvent.click(screen.getByRole("button", { name: "Recheck 3 songs" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("The change failed. Try again.");
    expect(screen.getByRole("alertdialog")).toContainElement(screen.getByRole("alert"));
    expect(toastMock.success).not.toHaveBeenCalled();
    expect(toastMock.error).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByTestId("recheck-action-bar")).toBeInTheDocument();
  });

  it("disables the bar buttons while the request is pending", async () => {
    hooks.isPending = true;
    await renderLoaded();
    fireEvent.click(checkbox("Select October 2026"));

    expect(screen.getByRole("button", { name: "Recheck 3 songs" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Clear selection" })).toBeDisabled();
  });
});
