"use client";

import { Pause } from "lucide-react";

import { OwnShareCard } from "@/components/audio-check/audio-check-parts";
import type { AudioShareTest } from "@/hooks/use-audio-share-test";

export interface AudioPauseOverlayProps {
  // Display names of the players the game is waiting for, in turn order.
  waitingForNames: string[];
  isWaitingForCurrentPlayer: boolean;
  shareTest: AudioShareTest;
}

export function stoppedSharingMessage(waitingForNames: string[]): string {
  const names = waitingForNames.length > 0 ? waitingForNames.join(" and ") : "A DJ";
  return `${names} stopped sharing, waiting for them to share again`;
}

// The board behind the overlay is inert, so keyboard focus moves to the overlay.
function focusOnMount(heading: HTMLHeadingElement | null) {
  heading?.focus();
}

export function AudioPauseOverlay({ waitingForNames, isWaitingForCurrentPlayer, shareTest }: AudioPauseOverlayProps) {
  return <div className="absolute inset-0 z-40 overflow-y-auto bg-background bg-dotted px-4 py-10 sm:px-6" role="dialog" aria-modal="true" aria-labelledby="audio-pause-title">
    <div className="mx-auto flex max-w-[640px] flex-col items-center gap-4 text-center">
      <span className="flex size-[72px] items-center justify-center rounded-full border-[5px] border-warning bg-card shadow-[6px_6px_0_var(--shadow-color)]"><Pause className="size-8 fill-warning text-warning-ink" aria-hidden="true" /></span>
      <h2 id="audio-pause-title" ref={focusOnMount} tabIndex={-1} className="outline-none font-display text-2xl leading-tight text-foreground [text-shadow:3px_3px_0_var(--text-shadow-on-page)] sm:text-[40px]">{isWaitingForCurrentPlayer ? "Share your audio again" : "Game paused"}</h2>
      <p role="status" className="max-w-[640px] text-base leading-normal text-muted-foreground">{isWaitingForCurrentPlayer
        ? "Your audio share stopped, so the game is paused for everyone. Share your screen with system audio again and play a sound to test it. The game goes on once the test passes."
        : stoppedSharingMessage(waitingForNames)}</p>
    </div>
    {isWaitingForCurrentPlayer ? <OwnShareCard shareTest={shareTest} /> : null}
  </div>;
}
