"use client";

import { useEffect } from "react";

const ESCAPE_KEY = "Escape";

// TypeScript has no types for this browser feature yet.
interface CloseWatcher {
  onclose: (() => void) | null;
  destroy: () => void;
}
type CloseWatcherConstructor = new () => CloseWatcher;

/**
 * Makes the Back button of Android act like Escape while a pop-up is open, so it closes the pop-up and not the page.
 * Place it inside the content of a pop-up. A browser without a close request, such as Safari, ignores it.
 */
export function BackClosesPopUp() {
  useEffect(() => {
    const { CloseWatcher } = window as { CloseWatcher?: CloseWatcherConstructor };
    if (!CloseWatcher) return;
    let watcher: CloseWatcher | null = null;
    let restart: number | undefined;

    const listen = () => {
      watcher = new CloseWatcher();
      watcher.onclose = () => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: ESCAPE_KEY, bubbles: true, cancelable: true }));
        // A watcher works once. A pop-up that stays open, for example after a step back inside it, needs a new one.
        restart = window.setTimeout(listen);
      };
    };
    listen();
    return () => {
      window.clearTimeout(restart);
      watcher?.destroy();
    };
  }, []);

  return null;
}
