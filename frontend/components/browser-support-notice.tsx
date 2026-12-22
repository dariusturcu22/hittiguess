"use client";

import { useState, useSyncExternalStore } from "react";

import { DismissibleWarning } from "@/components/dismissible-warning";
import {
  BROWSER_SUPPORT_MESSAGES,
  canDeviceExpectSongShare,
  canDeviceShareSongAudio,
  canUseVoiceChat,
  dismissBrowserSupportNotice,
  isBrowserSupportNoticeDismissed,
  type BrowserSupportIssue,
} from "@/lib/browser-support";

const subscribeToNothing = () => () => {};
const SERVER_ISSUE = null;

function readIssue(checksSongShare: boolean): BrowserSupportIssue | null {
  if (!canUseVoiceChat()) return "voice";
  if (checksSongShare && canDeviceExpectSongShare() && !canDeviceShareSongAudio()) return "song-share";
  return null;
}

// The lobby already has its own song share warning, so it asks for the voice check only.
export function BrowserSupportNotice({ checksSongShare = false }: { checksSongShare?: boolean }) {
  const issue = useSyncExternalStore(subscribeToNothing, () => readIssue(checksSongShare), () => SERVER_ISSUE);
  const [dismissedIssue, setDismissedIssue] = useState<BrowserSupportIssue | null>(null);
  if (issue === null || issue === dismissedIssue || isBrowserSupportNoticeDismissed(issue)) return null;
  return (
    <DismissibleWarning
      message={BROWSER_SUPPORT_MESSAGES[issue]}
      dismissLabel="Dismiss browser notice"
      onDismiss={() => {
        dismissBrowserSupportNotice(issue);
        setDismissedIssue(issue);
      }}
    />
  );
}
