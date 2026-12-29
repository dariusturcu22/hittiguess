import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RoundIntro } from "./round-intro";
import { recordServerTime, resetServerClock } from "@/lib/server-clock";

const CLIENT_NOW = Date.parse("2026-10-09T12:00:00Z");
const SERVER_AHEAD_MILLISECONDS = 30_000;
const INTRO_SECONDS = 3;
const MILLISECONDS_PER_SECOND = 1_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(CLIENT_NOW);
  resetServerClock();
});

afterEach(() => vi.useRealTimers());

describe("RoundIntro", () => {
  it("finishes once when the deadline passes and not before", () => {
    const endsAt = new Date(CLIENT_NOW + INTRO_SECONDS * MILLISECONDS_PER_SECOND).toISOString();
    const onFinished = vi.fn();

    render(<RoundIntro winConditionCardCount={8} roundNumber={1} countdownSeconds={INTRO_SECONDS} endsAt={endsAt} onFinished={onFinished} />);

    act(() => vi.advanceTimersByTime(INTRO_SECONDS * MILLISECONDS_PER_SECOND - 1));
    expect(onFinished).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1));
    expect(onFinished).toHaveBeenCalledOnce();

    act(() => vi.advanceTimersByTime(5_000));
    expect(onFinished).toHaveBeenCalledOnce();
  });

  it("finishes after its own countdown when the server sent no deadline", () => {
    const onFinished = vi.fn();
    render(<RoundIntro winConditionCardCount={8} roundNumber={1} countdownSeconds={INTRO_SECONDS} onFinished={onFinished} />);

    act(() => vi.advanceTimersByTime(INTRO_SECONDS * MILLISECONDS_PER_SECOND - 1));
    expect(onFinished).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onFinished).toHaveBeenCalledOnce();
  });

  it("finishes on the first render when the deadline has passed", () => {
    const onFinished = vi.fn();
    const endsAt = new Date(CLIENT_NOW - MILLISECONDS_PER_SECOND).toISOString();

    render(<RoundIntro winConditionCardCount={8} roundNumber={1} countdownSeconds={INTRO_SECONDS} endsAt={endsAt} onFinished={onFinished} />);

    expect(onFinished).toHaveBeenCalledOnce();
  });

  it("keeps the ring and the tick outside the status region", () => {
    recordServerTime(new Date(CLIENT_NOW + SERVER_AHEAD_MILLISECONDS).toISOString());
    const endsAt = new Date(CLIENT_NOW + SERVER_AHEAD_MILLISECONDS + INTRO_SECONDS * MILLISECONDS_PER_SECOND).toISOString();

    render(<RoundIntro winConditionCardCount={8} roundNumber={1} countdownSeconds={INTRO_SECONDS} endsAt={endsAt} onFinished={vi.fn()} />);

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Target: 8 cards");
    expect(status).toHaveTextContent("Round 1");
    const tick = screen.getByText(String(INTRO_SECONDS));
    expect(status).not.toContainElement(tick);
    expect(status.querySelector("svg")).toBeNull();
  });

  it("starts the ring from the elapsed time when the intro appears late, and never moves the start again", () => {
    const endsAt = new Date(CLIENT_NOW + (INTRO_SECONDS - 1) * MILLISECONDS_PER_SECOND).toISOString();

    render(<RoundIntro winConditionCardCount={8} roundNumber={1} countdownSeconds={INTRO_SECONDS} endsAt={endsAt} onFinished={vi.fn()} />);
    act(() => vi.advanceTimersByTime(MILLISECONDS_PER_SECOND));

    const ring = document.querySelector('circle[class*="stroke-primary"]');
    expect(ring?.getAttribute("style")).toContain("animation-delay: -1000ms");
  });

  it("counts the intro against the server clock when the browser clock is behind", () => {
    recordServerTime(new Date(CLIENT_NOW + SERVER_AHEAD_MILLISECONDS).toISOString());
    const endsAt = new Date(CLIENT_NOW + SERVER_AHEAD_MILLISECONDS + INTRO_SECONDS * MILLISECONDS_PER_SECOND).toISOString();
    const onFinished = vi.fn();

    render(<RoundIntro winConditionCardCount={8} roundNumber={1} countdownSeconds={INTRO_SECONDS} endsAt={endsAt} onFinished={onFinished} />);

    expect(screen.getByText(String(INTRO_SECONDS))).toBeVisible();
    act(() => vi.advanceTimersByTime(MILLISECONDS_PER_SECOND));
    expect(screen.getByText(String(INTRO_SECONDS - 1))).toBeVisible();
  });

  it("drains the ring in steps when reduced motion is on", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    const endsAt = new Date(CLIENT_NOW + INTRO_SECONDS * MILLISECONDS_PER_SECOND).toISOString();

    render(<RoundIntro winConditionCardCount={8} roundNumber={1} countdownSeconds={INTRO_SECONDS} endsAt={endsAt} onFinished={vi.fn()} />);
    const ringOffset = () => Number.parseFloat(document.querySelector<SVGCircleElement>('circle[class*="stroke-primary"]')?.style.strokeDashoffset ?? "");

    expect(ringOffset()).toBe(0);
    act(() => vi.advanceTimersByTime(MILLISECONDS_PER_SECOND));
    expect(ringOffset()).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  it("goes straight to the game when almost no time is left", () => {
    const onFinished = vi.fn();
    const endsAt = new Date(CLIENT_NOW + MILLISECONDS_PER_SECOND / 2).toISOString();

    render(<RoundIntro winConditionCardCount={8} roundNumber={1} countdownSeconds={INTRO_SECONDS} endsAt={endsAt} onFinished={onFinished} />);

    expect(onFinished).toHaveBeenCalledOnce();
    expect(screen.queryByText("Round 1")).not.toBeInTheDocument();
  });

  it("never shows more seconds than the countdown has when the server clock estimate is late", () => {
    const endsAt = new Date(CLIENT_NOW + INTRO_SECONDS * MILLISECONDS_PER_SECOND + 200).toISOString();

    render(<RoundIntro winConditionCardCount={8} roundNumber={1} countdownSeconds={INTRO_SECONDS} endsAt={endsAt} onFinished={vi.fn()} />);

    expect(screen.getByText(String(INTRO_SECONDS))).toBeVisible();
  });
});
