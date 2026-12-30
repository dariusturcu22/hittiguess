import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BetTarget, BetToken, PhaseTimer } from "./betting";

const NOW = Date.parse("2026-12-17T12:00:00Z");
const WINDOW_MILLISECONDS = 15_000;

describe("PhaseTimer", () => {
  afterEach(() => vi.useRealTimers());

  it("counts down on its own and starts the bar at the elapsed time", () => {
    vi.useFakeTimers({ now: NOW });
    const view = render(<PhaseTimer deadline={new Date(NOW + 8_000).toISOString()} totalMilliseconds={WINDOW_MILLISECONDS} tone="betting" label="Betting closes in" />);
    const barStyle = () => view.container.querySelector("[data-phase-bar]")?.getAttribute("style");

    expect(screen.getByRole("timer", { name: "Betting closes in 8" })).toHaveTextContent("0:08");
    expect(barStyle()).toContain("animation-delay: -7000ms");

    act(() => vi.advanceTimersByTime(2_000));
    expect(screen.getByRole("timer")).toHaveTextContent("0:06");
    expect(barStyle()).toContain("animation-delay: -7000ms");
  });
});

describe("BetTarget", () => {
  it("is a named button with a line and a drop spot", () => {
    const onSelect = vi.fn();
    render(<BetTarget label="Bet before 1998" onSelect={onSelect} />);

    const target = screen.getByRole("button", { name: "Bet before 1998" });
    fireEvent.click(target);

    expect(onSelect).toHaveBeenCalledOnce();
    expect(target.querySelector("[data-drop-spot]")).not.toBeNull();
    expect(target.className).toContain("w-[max(44px,");
  });
});

describe("BetToken", () => {
  it("names the bettor and marks a staged token", () => {
    const view = render(<BetToken bettorName="Jo" colorIndex={2} isStaged />);
    const token = screen.getByRole("img", { name: "Jo's bet" });
    const picture = within(token).getByText("J");
    const coin = within(token).getByText("$");
    expect(picture.closest(".rounded-full.border-4")).toHaveClass("size-[max(42px,calc(var(--card-size,168px)*0.34))]");
    expect(coin.style.width).toContain("--card-size");
    expect(token).toHaveAttribute("data-staged");

    view.rerender(<BetToken bettorName="Jo" colorIndex={2} />);
    expect(token).not.toHaveAttribute("data-staged");
  });
});
