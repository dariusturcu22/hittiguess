import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Waveform } from "./waveform";

const BAR_COUNT = 5;
const SILENT_LEVELS = [0, 0, 0, 0, 0];
const ACTIVE_LEVELS = [0.9, 0.7, 0.85, 0.6, 0.95];

function createLevelsSource(initialLevels: number[]) {
  let levels = initialLevels;
  const listeners = new Set<() => void>();
  return {
    listeners,
    getLevels: () => levels,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    play(nextLevels: number[]) {
      levels = nextLevels;
      listeners.forEach((listener) => listener());
    },
  };
}

function barTops(container: HTMLElement): (string | null)[] {
  return Array.from(container.querySelectorAll("line")).map((bar) => bar.getAttribute("y1"));
}

describe("Waveform", () => {
  let prefersReducedMotion = false;

  beforeEach(() => {
    prefersReducedMotion = false;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({ matches: prefersReducedMotion, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  });

  afterEach(() => vi.restoreAllMocks());

  it("draws five round bars that move gently while no level is known", () => {
    const { container } = render(<Waveform />);
    const bars = container.querySelectorAll("line.waveform-calm-bar");

    expect(bars).toHaveLength(BAR_COUNT);
    bars.forEach((bar) => expect(bar).toHaveAttribute("stroke-linecap", "round"));
  });

  it("follows a live level without a render and rests again in silence", () => {
    const levelsSource = createLevelsSource(SILENT_LEVELS);
    const { container, unmount } = render(<Waveform levelsSource={levelsSource} />);
    const restingTops = barTops(container);

    act(() => levelsSource.play(ACTIVE_LEVELS));
    expect(barTops(container)).not.toEqual(restingTops);
    expect(container.querySelector("[data-live]")).not.toBeNull();

    act(() => levelsSource.play(SILENT_LEVELS));
    expect(barTops(container)).toEqual(restingTops);
    expect(container.querySelector("[data-live]")).toBeNull();

    unmount();
    expect(levelsSource.listeners.size).toBe(0);
  });

  it("stays still with reduced motion", () => {
    prefersReducedMotion = true;
    const levelsSource = createLevelsSource(ACTIVE_LEVELS);
    const { container } = render(<Waveform levelsSource={levelsSource} />);

    expect(container.querySelector(".waveform-calm-bar")).toBeNull();
    expect(container.querySelector("[data-live]")).toBeNull();
  });

  it("can stay still in a logo", () => {
    const { container } = render(<Waveform isCalmMotionOn={false} />);

    expect(container.querySelector(".waveform-calm-bar")).toBeNull();
  });
});
