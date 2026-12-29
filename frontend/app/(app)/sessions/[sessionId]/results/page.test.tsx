import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { saveGuestSessionResults } from "@/lib/guest-results";
import SessionResultsPage from "./page";
import { csvCell, escapeHtml } from "./results-export";
import { buildBoards, winnerTagText } from "./results-model";

const RESULTS_PARAMS = Promise.resolve({ sessionId: "9" });
const RESULTS_SEARCH_PARAMS = Promise.resolve({ group: "4" });
const { useGetSessionMock, useGetResultsMock, resultsData } = vi.hoisted(() => ({
  useGetSessionMock: vi.fn(),
  useGetResultsMock: vi.fn(),
  resultsData: {
    current: {
      groupId: 4,
      cardCountRanking: [
        { playerId: 1, displayName: "Alex", cardCount: 5, rank: 1 },
        { playerId: 2, displayName: "Sam", cardCount: 3, rank: 2 },
      ],
      mostArtistsGuessed: [{ playerId: 1, displayName: "Alex", value: 7, rank: 1 }],
      mostTitlesGuessed: [{ playerId: 2, displayName: "Sam", value: 4, rank: 1 }],
    } as Record<string, unknown>,
  },
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...linkProps }: { children: ReactNode; href: string }) => (
    <a {...linkProps} href={typeof href === "string" ? href : "#"}>{children}</a>
  ),
}));

vi.mock("@/hooks/generated/game-session/game-session", () => ({
  useGetSession: (...args: unknown[]) => {
    useGetSessionMock(...args);
    return { data: undefined, isLoading: false, isError: true };
  },
  useGetResults: (...args: unknown[]) => {
    useGetResultsMock(...args);
    return { data: resultsData.current, isLoading: false, isError: false };
  },
}));

vi.mock("@/hooks/generated/group-management/group-management", () => ({
  useGetActiveMembership: () => ({ data: { id: 4 } }),
}));

const WIDE_VIEWPORT = "(min-width: 1024px)";
const PHONE_VIEWPORT = "(max-width: 767px)";
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function matchMedia(...matchingQueries: string[]) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: matchingQueries.includes(query),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

const PLAYER_NAMES = ["Ada", "Ben", "Cleo", "Dan", "Eli", "Fay", "Gus", "Hana"];

function resultsFor(cardCounts: number[], guessCount = 1) {
  const rows = cardCounts.map((cardCount, index) => ({
    playerId: index + 1,
    displayName: PLAYER_NAMES[index],
    cardCount,
    rank: 1 + cardCounts.filter((other) => other > cardCount).length,
    turnOrder: index,
  }));
  const guesses = rows.map((row) => ({ playerId: row.playerId, displayName: row.displayName, value: guessCount, rank: 1, turnOrder: row.turnOrder }));
  return { groupId: 4, cardCountRanking: rows, mostArtistsGuessed: guesses, mostTitlesGuessed: guesses };
}

async function renderResults(results: Record<string, unknown>) {
  resultsData.current = results;
  await act(async () => {
    renderPage();
  });
}

const podiumItems = () => within(screen.getByRole("list", { name: "Podium by cards" })).getAllByRole("listitem");

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <SessionResultsPage params={RESULTS_PARAMS} searchParams={RESULTS_SEARCH_PARAMS} />
    </QueryClientProvider>,
  );
}

const DEFAULT_RESULTS = resultsData.current;

beforeEach(() => {
  resultsData.current = DEFAULT_RESULTS;
  matchMedia(WIDE_VIEWPORT);
});

afterEach(() => {
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("SessionResultsPage download options", () => {
  it("neutralizes spreadsheet formula prefixes in CSV cells", () => {
    expect(csvCell("=SUM(A1:A2)")).toBe("\"'=SUM(A1:A2)\"");
    expect(csvCell("+1")).toBe("\"'+1\"");
    expect(csvCell("-1")).toBe("\"'-1\"");
    expect(csvCell("@value")).toBe("\"'@value\"");
    expect(csvCell("Alex")).toBe("\"Alex\"");
  });

  it("escapes markup and attribute quotes for the print view", () => {
    expect(escapeHtml(`<img src=x onerror="alert('x')">&`)).toBe(
      "&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;&amp;",
    );
  });

  it("offers PDF, text, and CSV actions", async () => {
    await act(async () => {
      renderPage();
    });

    fireEvent.click(screen.getByRole("button", { name: "Download results" }));

    expect(screen.getByRole("button", { name: "Download PDF" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Copy as text" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Download CSV" })).toBeVisible();
  });

  it("copies the results summary as text", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    await act(async () => {
      renderPage();
    });

    fireEvent.click(screen.getByRole("button", { name: "Download results" }));
    fireEvent.click(screen.getByRole("button", { name: "Copy as text" }));

    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining("Alex wins with 5 cards"),
    );
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("1. Alex: 5 cards"));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("1. Alex: 7"));
  });

  it("reads the group from the URL even though the ended session is gone", async () => {
    await act(async () => {
      renderPage();
    });

    expect(useGetResultsMock).toHaveBeenCalledWith(4, expect.anything());
    expect(useGetSessionMock).toHaveBeenCalledWith(9, { query: { enabled: false, retry: false } });
  });

  it("shares first place between tied players", async () => {
    resultsData.current = {
      groupId: 4,
      cardCountRanking: [
        { playerId: 1, displayName: "Alex", cardCount: 5, rank: 1 },
        { playerId: 2, displayName: "Sam", cardCount: 5, rank: 1 },
        { playerId: 3, displayName: "Kim", cardCount: 2, rank: 3 },
      ],
      mostArtistsGuessed: [],
      mostTitlesGuessed: [],
    };
    await act(async () => {
      renderPage();
    });

    expect(screen.getByText("Alex and Sam tie for first with 5 cards")).toBeInTheDocument();
    expect(screen.getByText("Alex and Sam tie")).toBeVisible();
    expect(podiumItems().map((item) => item.dataset.place)).toEqual(["1", "1", "3"]);
  });
});

describe("SessionResultsPage podium and leaderboards", () => {
  it.each([
    [[5, 3], 2],
    [[5, 3, 2], 3],
    [[8, 6, 5, 4, 3, 3, 2, 1], 3],
  ])("puts the first three of %j on the podium and every player on the card board", async (cardCounts, podiumCount) => {
    await renderResults(resultsFor(cardCounts));

    expect(podiumItems()).toHaveLength(podiumCount);
    expect(within(screen.getByRole("region", { name: "Most cards" })).getAllByRole("listitem")).toHaveLength(cardCounts.length);
    expect(screen.getByText("Ada wins")).toBeVisible();
  });

  it("reads the winner first and shows the second place on the left", async () => {
    await renderResults(resultsFor([5, 3, 2]));

    const [first, second, third] = podiumItems();
    expect(first).toHaveTextContent("Ada");
    expect(first).toHaveClass("order-2");
    expect(second).toHaveClass("order-1");
    expect(third).toHaveClass("order-3");
  });

  it("keeps the card ranking first in the document and second on screen", async () => {
    await renderResults(resultsFor([5, 3]));

    const boards = screen.getAllByRole("region");
    expect(boards.map((board) => board.getAttribute("aria-label"))).toEqual(["Most cards", "Most artists guessed", "Most songs guessed"]);
    expect(boards[0]).toHaveClass("order-2");
  });

  it("names a tie of three or more players by its size", () => {
    const tied = buildBoards(resultsFor([4, 4, 4]).cardCountRanking, [], []);

    expect(winnerTagText(tied.cards)).toBe("3-way tie");
  });

  it("keeps podium bars tall enough for card labels on a phone three-way tie", async () => {
    matchMedia(PHONE_VIEWPORT);
    await renderResults(resultsFor([2, 2, 2]));

    const bars = podiumItems().map((item) => item.querySelector("div.rounded-t-\\[22px\\]"));
    for (const bar of bars) {
      expect(bar).toHaveStyle({ height: "max(58px, calc(var(--podium-unit) * 118))" });
      expect(bar).toHaveTextContent("2 cards");
    }
  });

  it("says that nobody guessed instead of ranking zeros", async () => {
    await renderResults(resultsFor([5, 3], 0));

    expect(screen.getAllByText("Nobody guessed")).toHaveLength(2);
    expect(within(screen.getByRole("region", { name: "Most artists guessed" })).queryByRole("list")).toBeNull();
    expect(within(screen.getByRole("region", { name: "Most cards" })).getAllByRole("listitem")).toHaveLength(2);
  });

  it("shows one leaderboard with songs, artists and cards tabs on a phone", async () => {
    matchMedia(PHONE_VIEWPORT);
    await renderResults(resultsFor([5, 3]));

    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Songs", "Artists", "Cards"]);
    expect(screen.getByRole("tab", { name: "Songs" })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByText("Ada wins")).toBeNull();
    expect(screen.getByRole("link", { name: "Back to lobby" })).toHaveTextContent("Lobby");

    fireEvent.mouseDown(screen.getByRole("tab", { name: "Cards" }));

    expect(within(screen.getByRole("tabpanel")).getAllByRole("listitem").map((row) => row.textContent)).toEqual(["1AAda5", "2BBen3"]);
  });

  it("gives a player one color and avatar on the podium and the boards", async () => {
    const results = resultsFor([3, 5]);
    results.cardCountRanking.reverse();
    Object.assign(results.cardCountRanking[0], { avatarUrl: "https://example.com/ben.png" });
    await renderResults(results);

    const avatarsOfBen = [podiumItems()[0], ...screen.getAllByRole("listitem").filter((row) => row.textContent?.includes("Ben"))]
      .map((row) => row.querySelector("[data-result-avatar]"));
    for (const avatar of avatarsOfBen) expect(avatar).toHaveClass("bg-blue");
    expect(avatarsOfBen[0]?.querySelector("img")).toHaveAttribute("src", "https://example.com/ben.png");

    fireEvent.error(avatarsOfBen[0]!.querySelector("img")!);
    expect(avatarsOfBen[0]?.querySelector("img")).toBeNull();
  });

  it("colors results stored without a turn order by their place", async () => {
    await renderResults(DEFAULT_RESULTS);

    const [winner, runnerUp] = podiumItems();
    expect(winner.querySelector("[data-result-avatar]")).toHaveClass("bg-green");
    expect(runnerUp.querySelector("[data-result-avatar]")).toHaveClass("bg-blue");
  });

  it("stops the confetti and the podium motion when reduced motion is set", async () => {
    matchMedia(WIDE_VIEWPORT, REDUCED_MOTION);
    await renderResults(resultsFor([5, 3]));

    expect(document.querySelector("[data-confetti]")).toBeNull();
    expect(document.querySelector(".results-rise, .results-crown-bob, .results-winner-glow")).toBeNull();
  });

  it("animates the podium and confetti otherwise", async () => {
    await renderResults(resultsFor([5, 3]));

    expect(document.querySelector("[data-confetti]")).not.toBeNull();
    expect(document.querySelector(".results-rise")).not.toBeNull();
  });

  it("sends Play again and Back to lobby to the group lobby", async () => {
    await renderResults(resultsFor([5, 3]));

    expect(screen.getByRole("link", { name: "Play again" })).toHaveAttribute("href", "/groups/4");
    expect(screen.getByRole("link", { name: "Back to lobby" })).toHaveAttribute("href", "/groups/4");
  });

  it("shows Play again to a guest on saved results without calling session or results queries", async () => {
    useGetResultsMock.mockClear();
    useGetSessionMock.mockClear();
    saveGuestSessionResults(9, resultsFor([5, 3]));
    await act(async () => {
      renderPage();
    });

    expect(screen.getByRole("heading", { name: "Game over" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Play again" })).toHaveAttribute("href", "/groups/4");
    expect(screen.queryByRole("link", { name: "Join another game" })).toBeNull();
    expect(useGetResultsMock).toHaveBeenCalledWith(4, expect.objectContaining({ query: expect.objectContaining({ enabled: false }) }));
    expect(useGetSessionMock).toHaveBeenCalledWith(9, expect.objectContaining({ query: expect.objectContaining({ enabled: false }) }));
  });
});
