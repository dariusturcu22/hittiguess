import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { REDUCED_MOTION_MEDIA_QUERY, usePrefersReducedMotion } from "./use-prefers-reduced-motion";

describe("usePrefersReducedMotion", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("tracks changes to the reduced motion media query and removes its listener", () => {
    let matches = true;
    let changeListener: (() => void) | undefined;
    const mediaQueryList = {
      matches,
      media: REDUCED_MOTION_MEDIA_QUERY,
      onchange: null,
      addEventListener: vi.fn((_event: string, listener: () => void) => { changeListener = listener; }),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    };
    const matchMedia = vi.fn((query: string) => {
      expect(query).toBe(REDUCED_MOTION_MEDIA_QUERY);
      return mediaQueryList as unknown as MediaQueryList;
    });
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: matchMedia });
    try {
      const { result, unmount } = renderHook(() => usePrefersReducedMotion());
      expect(result.current).toBe(true);

      matches = false;
      mediaQueryList.matches = matches;
      act(() => changeListener?.());
      expect(result.current).toBe(false);

      unmount();
      expect(mediaQueryList.removeEventListener).toHaveBeenCalledWith("change", changeListener);
    } finally {
      Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: originalMatchMedia });
    }
  });

  it("defaults to no reduced motion when the browser has no matchMedia", () => {
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: undefined });
    try {
      const { result } = renderHook(() => usePrefersReducedMotion());
      expect(result.current).toBe(false);
    } finally {
      Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: originalMatchMedia });
    }
  });
});
