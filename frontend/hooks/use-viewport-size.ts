"use client";

import { useSyncExternalStore } from "react";

const SERVER_VIEWPORT_WIDTH_PIXELS = 1280;
const SERVER_VIEWPORT_HEIGHT_PIXELS = 900;

function subscribeToResize(listener: () => void) {
  window.addEventListener("resize", listener);
  return () => window.removeEventListener("resize", listener);
}

// Screen classes follow the window, not a panel whose width also depends on the rails.
export function useViewportSize(): { width: number; height: number } {
  const width = useSyncExternalStore(subscribeToResize, () => window.innerWidth, () => SERVER_VIEWPORT_WIDTH_PIXELS);
  const height = useSyncExternalStore(subscribeToResize, () => window.innerHeight, () => SERVER_VIEWPORT_HEIGHT_PIXELS);
  return { width, height };
}
