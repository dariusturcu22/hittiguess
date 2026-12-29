import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { REDUCED_MOTION_MEDIA_QUERY } from "@/hooks/use-prefers-reduced-motion";
import { LOGO_LINK_LABEL } from "@/components/logo";
import { PHASE_MILLISECONDS } from "./before-after-game";
import { PRACTICE_SONGS } from "./before-after-songs";
import { WaitingScreen } from "./waiting-screen";

const SLOW_START_MILLISECONDS = 46_000;
const VERY_SLOW_START_MILLISECONDS = 121_000;
const WATCHED_MILLISECONDS = 5_000;

function preferReducedMotion(isReduced: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: isReduced && query === REDUCED_MOTION_MEDIA_QUERY, addEventListener: () => {}, removeEventListener: () => {},
  }));
}

function renderScreen(waitedMilliseconds = 0, isReady = false) {
  const onLogoClick = vi.fn();
  const view = render(<WaitingScreen startedAt={Date.now() - waitedMilliseconds} isReady={isReady} onLogoClick={onLogoClick} />);
  return { ...view, onLogoClick };
}

function pass(milliseconds: number) {
  act(() => { vi.advanceTimersByTime(milliseconds); });
}

function yearOf(title: string): number {
  return PRACTICE_SONGS.find((song) => song.title === title)?.year ?? 0;
}

function titleAt(container: HTMLElement, place: string): string {
  return container.querySelector(`[data-place="${place}"] article`)?.lastElementChild?.textContent ?? "";
}

function rightButton(container: HTMLElement) {
  const isAfter = yearOf(titleAt(container, "asked")) > yearOf(titleAt(container, "known"));
  return screen.getByRole("button", { name: isAfter ? "After" : "Before" });
}

beforeEach(() => {
  vi.useFakeTimers();
  preferReducedMotion(false);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("WaitingScreen", () => {
  it("says what happens and how long it takes", () => {
    renderScreen();

    expect(screen.getByRole("dialog", { name: "Starting the server" })).toBeInTheDocument();
    expect(screen.getByText("Hang tight. Play this while you wait.")).toBeInTheDocument();
    expect(screen.getByText("About 35 s left")).toBeInTheDocument();
    pass(20_000);
    expect(screen.getByText("Loading the game")).toBeInTheDocument();
    expect(Number(screen.getByRole("progressbar").getAttribute("aria-valuenow"))).toBeGreaterThan(50);
  });

  it.each([[SLOW_START_MILLISECONDS, "This takes longer than usual."], [VERY_SLOW_START_MILLISECONDS, "No answer yet. Still trying."]])("is honest after %d milliseconds", (waited, message) => {
    renderScreen(waited);
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it("shows that the server is ready", () => {
    renderScreen(SLOW_START_MILLISECONDS, true);

    expect(screen.getByRole("heading", { name: "Ready!" })).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
  });

  it("has the logo that leads home", () => {
    const { onLogoClick } = renderScreen();
    const logo = screen.getByRole("link", { name: LOGO_LINK_LABEL });
    logo.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(logo);

    expect(logo).toHaveAttribute("href", "/");
    expect(onLogoClick).toHaveBeenCalledOnce();
  });

  it("stays open after Escape, also when the browser closes it", () => {
    renderScreen();
    const dialog = screen.getByRole<HTMLDialogElement>("dialog");
    expect(fireEvent(dialog, new Event("cancel", { cancelable: true }))).toBe(false);
    dialog.close();
    fireEvent(dialog, new Event("close"));
    expect(dialog.open).toBe(true);
  });

  it("moves single tiles on their own", () => {
    const { container } = renderScreen();
    const readTiles = () => Array.from(container.querySelectorAll<HTMLElement>("[data-mover]"), (tile) => tile.style.cssText);
    const before = readTiles();
    pass(WATCHED_MILLISECONDS);
    const movedCount = readTiles().filter((style, tileIndex) => style !== before[tileIndex]).length;

    expect(movedCount).toBeGreaterThan(0);
    expect(movedCount).toBeLessThan(before.length);
  });

  it("keeps every tile still with reduced motion", () => {
    preferReducedMotion(true);
    const { container } = renderScreen();
    const readTiles = () => Array.from(container.querySelectorAll<HTMLElement>("[data-mover]"), (tile) => tile.style.cssText);
    const before = readTiles();
    fireEvent.click(rightButton(container));
    pass(WATCHED_MILLISECONDS);

    expect(readTiles()).toEqual(before);
  });
});

describe("Before or after game", () => {
  const roundMilliseconds = [PHASE_MILLISECONDS.answered, PHASE_MILLISECONDS.leaving];

  it("hides the year until the answer and counts right answers in a row", () => {
    const { container } = renderScreen();
    const askedYear = yearOf(titleAt(container, "asked"));
    expect(screen.queryByText(String(askedYear))).not.toBeInTheDocument();

    fireEvent.click(rightButton(container));
    pass(PHASE_MILLISECONDS.turning);
    expect(screen.getByText("Correct!")).toBeInTheDocument();
    expect(screen.getByText(String(askedYear))).toBeInTheDocument();

    roundMilliseconds.forEach(pass);
    expect(screen.getByText(`Before or after ${askedYear}?`)).toBeInTheDocument();
    fireEvent.click(rightButton(container));
    pass(PHASE_MILLISECONDS.turning);
    expect(screen.getByText("2 in a row!")).toBeInTheDocument();
  });

  it("tells the year after a wrong answer and takes one answer per song", () => {
    const { container } = renderScreen();
    const askedYear = yearOf(titleAt(container, "asked"));
    const right = rightButton(container);
    const wrong = screen.getAllByRole("button").find((button) => button !== right);
    if (!wrong) throw new Error("The game needs two buttons");
    fireEvent.click(wrong);
    fireEvent.click(right);
    pass(PHASE_MILLISECONDS.turning);

    expect(screen.getByText(`No, ${askedYear}`)).toBeInTheDocument();
  });

  it("goes on after the last song", () => {
    const { container } = renderScreen();
    for (let answered = 0; answered <= PRACTICE_SONGS.length; answered += 1) {
      fireEvent.click(rightButton(container));
      pass(PHASE_MILLISECONDS.turning);
      roundMilliseconds.forEach(pass);
    }
    expect(screen.getByText(/^Before or after \d{4}\?$/)).toBeInTheDocument();
  });

  it("uses every year once", () => {
    expect(new Set(PRACTICE_SONGS.map((song) => song.year)).size).toBe(PRACTICE_SONGS.length);
  });
});
