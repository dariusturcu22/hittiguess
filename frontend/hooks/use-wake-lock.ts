"use client";

import { useEffect } from "react";

const SCREEN_WAKE_LOCK = "screen";

// Keeps the screen on while the page is visible. The browser drops the lock when the page is hidden, so
// it is requested again on return. A browser without the feature, or one that refuses, changes nothing.
export function useWakeLock(): void {
  useEffect(() => {
    if (!("wakeLock" in navigator) || !navigator.wakeLock) return;
    let isActive = true;
    let isRequesting = false;
    let sentinel: WakeLockSentinel | null = null;

    async function acquire() {
      if (isRequesting || document.visibilityState !== "visible" || (sentinel && !sentinel.released)) return;
      isRequesting = true;
      try {
        const nextSentinel = await navigator.wakeLock.request(SCREEN_WAKE_LOCK);
        if (isActive) sentinel = nextSentinel;
        else await nextSentinel.release();
      } catch {
        sentinel = null;
      } finally {
        isRequesting = false;
      }
    }

    const reacquire = () => void acquire();
    reacquire();
    document.addEventListener("visibilitychange", reacquire);
    // Some browsers grant the lock only after the first touch or key.
    document.addEventListener("pointerdown", reacquire);
    document.addEventListener("keydown", reacquire);
    return () => {
      isActive = false;
      document.removeEventListener("visibilitychange", reacquire);
      document.removeEventListener("pointerdown", reacquire);
      document.removeEventListener("keydown", reacquire);
      void sentinel?.release().catch(() => undefined);
    };
  }, []);
}
