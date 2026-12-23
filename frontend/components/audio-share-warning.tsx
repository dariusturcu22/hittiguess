"use client";

import { useState } from "react";
import { DismissibleWarning } from "@/components/dismissible-warning";
import {
  AUDIO_SHARE_WARNING_MESSAGES,
  audioShareWarningKind,
  dismissAudioShareWarning,
  isAudioShareWarningDismissed,
  type AudioShareWarningInput,
} from "@/lib/audio-share-warning";
import { canShareSongAudio } from "@/lib/youtube-link-out";

export function useBrowserCanShareAudio(): boolean {
  return typeof navigator === "undefined" || canShareSongAudio(navigator.userAgent, navigator.maxTouchPoints);
}

// Compact and dismissible for the rest of the browser session, so it never nags during play.
export function AudioShareWarning(input: AudioShareWarningInput) {
  const kind = audioShareWarningKind(input);
  const [dismissedKinds, setDismissedKinds] = useState<ReadonlySet<string>>(() => new Set());
  if (kind === null || dismissedKinds.has(kind) || isAudioShareWarningDismissed(kind)) return null;
  return (
    <DismissibleWarning
      message={AUDIO_SHARE_WARNING_MESSAGES[kind]}
      dismissLabel="Dismiss audio warning"
      onDismiss={() => {
        dismissAudioShareWarning(kind);
        setDismissedKinds((previous) => new Set(previous).add(kind));
      }}
    />
  );
}
