import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BetTarget, BetToken, PhaseTimer } from "./betting";

const NOW = Date.parse("2026-12-17T12:00:00Z");
const WINDOW_MILLISECONDS = 15_000;

describe("PhaseTimer", () => {
  it("shows the clock and starts the bar at the elapsed time", () => {
    const deadline = new Date(NOW + 8_000).toISOString();
    const view = render(<PhaseTimer deadline={deadline} totalMilliseconds={WINDOW_MILLISECONDS} now={NOW} tone="betting" label="Betting closes in" />);

    expect(screen.getByRole("timer", { name: "Betting closes in 8" })).toHaveTextContent("0:08");
    expect(view.container.querySelector("[data-phase-bar]")?.getAttribute("style")).toContain("animation-delay: -7000ms");

    view.rerender(<PhaseTimer deadline={deadline} totalMilliseconds={WINDOW_MILLISECONDS} now={NOW + 2_000} tone="betting" label="Betting closes in" />);
    expect(view.container.querySelector("[data-phase-bar]")?.getAttribute("style")).toContain("animation-delay: -7000ms");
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
    expect(target.className).toContain("w-11");
  });
});

describe("BetToken", () => {
  it("names the bettor and wobbles only while staged", () => {
    const view = render(<BetToken bettorName="Jo" colorIndex={2} isStaged />);
    expect(screen.getByRole("img", { name: "Jo's bet" })).toHaveTextContent("J");
    expect(view.container.querySelector(".gameplay-wobble")).not.toBeNull();

    view.rerender(<BetToken bettorName="Jo" colorIndex={2} />);
    expect(view.container.querySelector(".gameplay-wobble")).toBeNull();
  });
});
