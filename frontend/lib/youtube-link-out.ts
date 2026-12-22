const YOUTUBE_ANDROID_PACKAGE = "com.google.android.youtube";
const ANDROID_USER_AGENT_PATTERN = /Android/i;
const MOBILE_USER_AGENT_PATTERN = /Android|iPhone|iPad|iPod/i;
const FIREFOX_USER_AGENT_PATTERN = /Firefox|FxiOS/i;
const URL_SCHEME_PATTERN = /^https?:\/\//;

export const YOUTUBE_LINK_OUT_TARGET = "_blank";
export const YOUTUBE_LINK_OUT_REL = "noopener noreferrer";

// Uses an anchor instead of window.open to avoid popup blockers and keep the game tab open.
export function youtubeLinkOutHref(watchUrl: string, userAgent: string): string {
  if (!ANDROID_USER_AGENT_PATTERN.test(userAgent)) {
    return watchUrl;
  }
  const fallbackUrl = encodeURIComponent(watchUrl);
  const intentPath = watchUrl.replace(URL_SCHEME_PATTERN, "");
  return `intent://${intentPath}#Intent;package=${YOUTUBE_ANDROID_PACKAGE};scheme=https;S.browser_fallback_url=${fallbackUrl};end`;
}

const YOUTUBE_MUSIC_WATCH_BASE = "https://music.youtube.com/watch?v=";
const YOUTUBE_VIDEO_ID_PARAMETER = "v";

// Builds a YouTube Music watch link from a standard watch URL, so the OS can open the
// YouTube Music app or site. Plain https only, no app scheme, so the OS decides.
export function youtubeMusicHref(watchUrl: string): string | null {
  try {
    const videoId = new URL(watchUrl).searchParams.get(YOUTUBE_VIDEO_ID_PARAMETER);
    return videoId ? `${YOUTUBE_MUSIC_WATCH_BASE}${videoId}` : null;
  } catch {
    return null;
  }
}

// Chromium reports its major version in the Chrome/ token, including Edge, Opera, and Brave.
const CHROMIUM_VERSION_PATTERN = /Chrome\/(\d+)/;
const CHROME_OS_USER_AGENT_PATTERN = /CrOS/;
const WINDOWS_USER_AGENT_PATTERN = /Windows/i;
const MAC_USER_AGENT_PATTERN = /Macintosh|Mac OS X/i;
const FIRST_CHROMIUM_WITH_MAC_SYSTEM_AUDIO = 141;
const DESKTOP_MODE_TABLET_MIN_TOUCH_POINTS = 2;

// Phones and tablets: an iPad in desktop mode reports a Mac user agent, and only its touch
// points give it away.
export function isMobileDevice(userAgent: string, maxTouchPoints: number): boolean {
  if (MOBILE_USER_AGENT_PATTERN.test(userAgent)) return true;
  return MAC_USER_AGENT_PATTERN.test(userAgent) && maxTouchPoints >= DESKTOP_MODE_TABLET_MIN_TOUCH_POINTS;
}

function chromiumMajorVersion(userAgent: string): number | null {
  const match = CHROMIUM_VERSION_PATTERN.exec(userAgent);
  if (!match) return null;
  const [, major] = match;
  return Number(major);
}

// Requires screen-wide system audio: supported on Windows, ChromeOS, and macOS Chrome 141+.
// Linux Chromium, Firefox, Safari, and mobile browsers do not expose system audio here.
export function canShareSongAudio(userAgent: string, maxTouchPoints = 0): boolean {
  if (isMobileDevice(userAgent, maxTouchPoints)) return false;
  if (FIREFOX_USER_AGENT_PATTERN.test(userAgent)) return false;
  const majorVersion = chromiumMajorVersion(userAgent);
  if (majorVersion === null) return false;
  if (CHROME_OS_USER_AGENT_PATTERN.test(userAgent) || WINDOWS_USER_AGENT_PATTERN.test(userAgent)) return true;
  if (MAC_USER_AGENT_PATTERN.test(userAgent)) return majorVersion >= FIRST_CHROMIUM_WITH_MAC_SYSTEM_AUDIO;
  return false;
}
