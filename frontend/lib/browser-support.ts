import { canShareSongAudio, isMobileDevice } from "@/lib/youtube-link-out";

export type BrowserSupportIssue = "voice" | "song-share";

export const BROWSER_SUPPORT_MESSAGES: Record<BrowserSupportIssue, string> = {
  voice: "This browser can't use voice chat. Use a current version of Chrome, Edge, Firefox or Safari.",
  "song-share": "This browser can't share a song's audio, so it can't DJ an online game. Use Chrome or Edge on a Windows computer or a Mac. Games in one room work here.",
};

export const BROWSER_SUPPORT_DISMISSED_KEY = "hittiguess.browserSupportNoticeDismissed";

export function canUseVoiceChat(): boolean {
  return typeof window.RTCPeerConnection === "function" && typeof navigator.mediaDevices?.getUserMedia === "function";
}

export function canDeviceShareSongAudio(): boolean {
  return canShareSongAudio(navigator.userAgent, navigator.maxTouchPoints);
}

// Phones and tablets play in one room, so they are not told about song sharing.
export function canDeviceExpectSongShare(): boolean {
  return !isMobileDevice(navigator.userAgent, navigator.maxTouchPoints);
}

export function isBrowserSupportNoticeDismissed(issue: BrowserSupportIssue): boolean {
  try {
    return window.sessionStorage.getItem(`${BROWSER_SUPPORT_DISMISSED_KEY}.${issue}`) !== null;
  } catch {
    return false;
  }
}

export function dismissBrowserSupportNotice(issue: BrowserSupportIssue): void {
  try {
    window.sessionStorage.setItem(`${BROWSER_SUPPORT_DISMISSED_KEY}.${issue}`, "1");
  } catch {
    // Storage can be blocked; the notice then just comes back on the next page.
  }
}
