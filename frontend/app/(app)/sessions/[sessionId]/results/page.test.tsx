import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildBoards, resultsHeadline } from "@/components/results/results-model";
import { saveGuestSessionResults } from "@/lib/guest-results";
import SessionResultsPage from "./page";
import { csvCell, escapeHtml } from "./results-export";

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

const WIDE_VIEWPORT = "(min-width: 1024px) and (min-height: 480px)";
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function matchMedia(...matchingQueries: string[]) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: matchingQueries.includes(query),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

const PLAYER_NAMES = ["Ada", "Ben", "Cleo", "Dan", "Eli", "Fay", "Gus", "Hana", "Ivo", "Jin", "Kai", "Lea", "Max", "Nia", "Oto", "Pia"];
const FULL_GROUP_SIZE = PLAYER_NAMES.length;

const rankOf = (value: number, values: number[]) => 1 + values.filter((other) => other > value).length;

function guessBoard(values: number[]) {
  return values.map((value, index) => ({ playerId: index + 1, displayName: PLAYER_NAMES[index], value, rank: rankOf(value, values), turnOrder: index }));
}

function resultsFor(cardCounts: number[], artistCounts = cardCounts.map(() => 1), songCounts = artistCounts) {
  const cardCountRanking = cardCounts
    .map((cardCount, index) => ({ playerId: index + 1, displayName: PLAYER_NAMES[index], cardCount, rank: rankOf(cardCount, cardCounts), turnOrder: index }))
    .sort((first, second) => first.rank - second.rank);
  return { groupId: 4, cardCountRanking, mostArtistsGuessed: guessBoard(artistCounts), mostTitlesGuessed: guessBoard(songCounts) };
}

async function renderResults(results: Record<string, unknown>) {
  resultsData.current = results;
  await act(async () => {
    renderPage();
  });
}

const podiumSteps = () => [...screen.getByRole("list", { name: "Podium by cards" }).querySelectorAll<HTMLElement>("[data-place]")];
const playersOnStep = (place: number) => podiumSteps()
  .filter((step) => step.dataset.place === String(place))
  .flatMap((step) => [...step.querySelectorAll("[data-podium-player]")].map((player) => player.querySelector("strong")?.textContent));
const title = () => screen.getByRole("heading", { level: 1 });
const board = (name: string) => screen.getByRole("region", { name });
const leaderText = (name: string) => board(name).querySelector("[data-award]")?.textContent;
const listedPlaces = (name: string) => [...board(name).querySelectorAll("ol:not([aria-label]) > li")].map((row) => row.textContent);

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
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy as text" })); });

    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining("Alex wins with 5 cards"),
    );
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("1. Alex: 5 cards"));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("1. Alex: 7"));
  });

  it.each([
    { isAllowed: true, label: "Copied" },
    { isAllowed: false, label: "Couldn't copy" },
  ])("shows $label after a copy", async ({ isAllowed, label }) => {
    const writeText = vi.fn(() => (isAllowed ? Promise.resolve() : Promise.reject(new Error("denied"))));
    Object.defineProperty(window.navigator, "clipboard", { value: { writeText }, configurable: true });
    document.execCommand = vi.fn(() => false);
    await act(async () => {
      renderPage();
    });

    fireEvent.click(screen.getByRole("button", { name: "Download results" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy as text" })); });

    expect(screen.getByRole("button", { name: label })).toBeVisible();
  });

  it("reads the group from the URL even though the ended session is gone", async () => {
    await act(async () => {
      renderPage();
    });

    expect(useGetResultsMock).toHaveBeenCalledWith(4, expect.anything());
    expect(useGetSessionMock).toHaveBeenCalledWith(9, { query: { enabled: false, retry: false } });
  });

  it("writes shared places and an empty guess board into the text", async () => {
    const writeText = vi.fn((text: string) => Promise.resolve(text));
    Object.defineProperty(window.navigator, "clipboard", { value: { writeText }, configurable: true });
    await renderResults(resultsFor([5, 5, 2], [0, 0, 0], [3, 1, 1]));

    fireEvent.click(screen.getByRole("button", { name: "Download results" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy as text" })); });

    const [copiedText] = writeText.mock.calls[0];
    expect(copiedText).toContain("Ada and Ben share first place with 5 cards each");
    expect(copiedText).toContain("1. Ada: 5 cards\n1. Ben: 5 cards\n3. Cleo: 2 cards");
    expect(copiedText).toContain("Most artists guessed\nNobody guessed");
    expect(copiedText).toContain("1. Ada: 3\n2. Ben: 1\n2. Cleo: 1");
  });

  it("prints the shared places without a second list number", async () => {
    const write = vi.fn((markup: string) => markup);
    vi.stubGlobal("open", () => ({ document: { write, close: () => {} }, focus: () => {}, print: () => {} }));
    await renderResults(resultsFor([5, 5, 2]));

    fireEvent.click(screen.getByRole("button", { name: "Download results" }));
    fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));

    const [markup] = write.mock.calls[0];
    expect(markup).not.toContain("<ol>");
    expect(markup).toContain("<li>1. Ada: 5 cards</li><li>1. Ben: 5 cards</li><li>3. Cleo: 2 cards</li>");
  });
});

describe("SessionResultsPage shared places", () => {
  it("shows one winner and everybody who shares second place", async () => {
    await renderResults(resultsFor([10, 8, 8, 6]));

    expect(title()).toHaveTextContent("Ada wins");
    expect(playersOnStep(1)).toEqual(["Ada"]);
    expect(playersOnStep(2)).toEqual(["Ben", "Cleo"]);
    expect(playersOnStep(3)).toEqual([]);
    expect(podiumSteps().at(1)).toHaveTextContent("8 cards each");
    expect(listedPlaces("Most cards")).toEqual(["4DDan6"]);
  });

  it("names two winners and skips second place", async () => {
    await renderResults(resultsFor([10, 10, 8, 7]));

    expect(title()).toHaveTextContent("Ada and Ben win");
    expect(podiumSteps().map((step) => step.dataset.place)).toEqual(["1", "3"]);
    expect(playersOnStep(1)).toEqual(["Ada", "Ben"]);
    expect(playersOnStep(3)).toEqual(["Cleo"]);
    expect(listedPlaces("Most cards")).toEqual(["4DDan7"]);
  });

  it("keeps every one of five winners on the podium and lists the others below", async () => {
    await renderResults(resultsFor([9, 9, 9, 9, 9, 7, 7, 4]));

    expect(title()).toHaveTextContent("5 winners");
    expect(playersOnStep(1)).toEqual(["Ada", "Ben", "Cleo", "Dan", "Eli"]);
    expect(listedPlaces("Most cards")).toEqual(["6FFay7", "6GGus7", "8HHana4"]);
  });

  it("says that everybody wins when all sixteen share first place", async () => {
    await renderResults(resultsFor(Array(FULL_GROUP_SIZE).fill(5)));

    expect(title()).toHaveTextContent("Everybody wins");
    expect(screen.getByRole("status")).toHaveTextContent("Everybody wins with 5 cards each");
    expect(playersOnStep(1)).toEqual(PLAYER_NAMES);
    expect(listedPlaces("Most cards")).toEqual([]);
  });

  it("keeps all fifteen players who share second place", async () => {
    await renderResults(resultsFor([9, ...Array(FULL_GROUP_SIZE - 1).fill(5)]));

    expect(playersOnStep(2)).toEqual(PLAYER_NAMES.slice(1));
  });

  it("counts two winners when their names do not fit the title", async () => {
    const scrollWidth = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(900);
    await renderResults(resultsFor([10, 10, 8]));

    expect(title()).toHaveTextContent("2 winners");
    scrollWidth.mockRestore();
  });

  it("shortens the name of a single winner when it does not fit", () => {
    const { cards } = buildBoards([{ playerId: 1, displayName: "Alexandra-Maria Constantinescu", cardCount: 5, rank: 1 }], [], []);

    expect(resultsHeadline(cards)).toEqual({ text: "Alexandra-Maria Constantinescu wins", shortText: "Alexandra-Mari… wins" });
  });

  it("shows all leaders of the artists and songs boards and the places after them", async () => {
    await renderResults(resultsFor([5, 4, 3, 2], [7, 7, 2, 0], [4, 4, 4, 1]));

    expect(leaderText("Most artists")).toBe("Most artistsABAda and Ben7");
    expect(listedPlaces("Most artists")).toEqual(["3CCleo2", "4DDan0"]);
    expect(leaderText("Most songs")).toBe("Most songsABC3 players4");
    expect(listedPlaces("Most songs")).toEqual(["4DDan1"]);
  });

  it("says that nobody guessed instead of ranking zeros", async () => {
    await renderResults(resultsFor([5, 3], [0, 0], [2, 0]));

    expect(leaderText("Most artists")).toBe("Most artistsNobody guessed");
    expect(listedPlaces("Most artists")).toEqual([]);
    expect(leaderText("Most songs")).toBe("Most songsAAda2");
  });

  it("reads the winners first and shows the second place on the left", async () => {
    await renderResults(resultsFor([5, 3, 2]));

    const [first, second, third] = podiumSteps();
    expect(first).toHaveClass("order-2");
    expect(second).toHaveClass("order-1");
    expect(third).toHaveClass("order-3");
    expect(screen.getAllByRole("region").map((region) => region.getAttribute("aria-label"))).toEqual(["Most cards", "Most artists", "Most songs"]);
  });
});

describe("SessionResultsPage on a phone", () => {
  beforeEach(() => matchMedia());

  it("shows the leaders on three buttons that select the list", async () => {
    await renderResults(resultsFor([5, 3], [0, 0], [2, 2]));

    expect(screen.getAllByRole("tab").map((tab) => tab.getAttribute("aria-label"))).toEqual(["Most cards: Ada", "Most artists: Nobody", "Most songs: Ada and Ben"]);
    expect(screen.getByRole("tab", { name: "Most cards: Ada" })).toHaveAttribute("aria-selected", "true");
    expect(within(screen.getByRole("tabpanel")).getAllByRole("listitem").map((row) => row.textContent)).toEqual(["1AAda5", "2BBen3"]);

    fireEvent.mouseDown(screen.getByRole("tab", { name: /Most songs/ }));
    expect(within(screen.getByRole("tabpanel")).getAllByRole("listitem").map((row) => row.textContent)).toEqual(["1AAda2", "1BBen2"]);

    fireEvent.mouseDown(screen.getByRole("tab", { name: /Most artists/ }));
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Nobody guessed");
    expect(screen.getByRole("link", { name: "Back to lobby" })).toHaveTextContent("Lobby");
  });

  it("shows three pictures and a count for a large second place", async () => {
    await renderResults(resultsFor([9, ...Array(FULL_GROUP_SIZE - 1).fill(5)]));

    const [, secondStep] = podiumSteps();
    expect(secondStep.querySelectorAll("[data-result-avatar]")).toHaveLength(3);
    expect(secondStep).toHaveTextContent("+12");
    expect(secondStep).toHaveTextContent("Pia");
  });

  it("keeps every winner on the podium", async () => {
    await renderResults(resultsFor(Array(FULL_GROUP_SIZE).fill(5)));

    expect(playersOnStep(1)).toEqual(PLAYER_NAMES);
  });
});

describe("SessionResultsPage podium and actions", () => {
  it("gives a player one color and avatar on the podium and the boards", async () => {
    const results = resultsFor([3, 5]);
    Object.assign(results.cardCountRanking[0], { avatarUrl: "https://example.com/ben.png" });
    await renderResults(results);

    const avatarsOfBen = [podiumSteps()[0], ...screen.getAllByRole("listitem").filter((row) => row.textContent?.includes("Ben"))]
      .map((row) => row.querySelector("[data-result-avatar]"));
    for (const avatar of avatarsOfBen) expect(avatar).toHaveClass("bg-blue");
    expect(avatarsOfBen[0]?.querySelector("img")).toHaveAttribute("src", "https://example.com/ben.png");

    fireEvent.error(avatarsOfBen[0]!.querySelector("img")!);
    expect(avatarsOfBen[0]?.querySelector("img")).toBeNull();
  });

  it("colors results stored without a turn order by their place", async () => {
    await renderResults(DEFAULT_RESULTS);

    const [winner, runnerUp] = podiumSteps();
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

    expect(screen.getByRole("heading", { name: "Ada wins" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Play again" })).toHaveAttribute("href", "/groups/4");
    expect(screen.queryByRole("link", { name: "Join another game" })).toBeNull();
    expect(useGetResultsMock).toHaveBeenCalledWith(4, expect.objectContaining({ query: expect.objectContaining({ enabled: false }) }));
    expect(useGetSessionMock).toHaveBeenCalledWith(9, expect.objectContaining({ query: expect.objectContaining({ enabled: false }) }));
  });
});
