import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BrowserSupportNotice } from "./browser-support-notice";
import { BROWSER_SUPPORT_MESSAGES } from "@/lib/browser-support";

const WINDOWS_CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36";
const MAC_SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const WINDOWS_FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0";
const IPHONE_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari/604.1";

function useBrowser(userAgent: string, { hasVoice = true } = {}) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
  vi.stubGlobal("RTCPeerConnection", hasVoice ? function RTCPeerConnection() {} : undefined);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: hasVoice ? { getUserMedia: () => {} } : undefined });
}

describe("BrowserSupportNotice", () => {
  beforeEach(() => window.sessionStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, "mediaDevices");
  });

  it.each([MAC_SAFARI, WINDOWS_FIREFOX])("says that a desktop browser without song sharing cannot DJ online", (userAgent) => {
    useBrowser(userAgent);
    render(<BrowserSupportNotice checksSongShare />);
    expect(screen.getByRole("status")).toHaveTextContent(BROWSER_SUPPORT_MESSAGES["song-share"]);
  });

  it.each([WINDOWS_CHROME, IPHONE_SAFARI])("stays silent in a supported browser and on a phone", (userAgent) => {
    useBrowser(userAgent);
    render(<BrowserSupportNotice checksSongShare />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("leaves song sharing to the lobby's own warning", () => {
    useBrowser(MAC_SAFARI);
    render(<BrowserSupportNotice />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("says when voice chat cannot work", () => {
    useBrowser(IPHONE_SAFARI, { hasVoice: false });
    render(<BrowserSupportNotice />);
    expect(screen.getByRole("status")).toHaveTextContent(BROWSER_SUPPORT_MESSAGES.voice);
  });

  it("stays dismissed for the browser session", () => {
    useBrowser(MAC_SAFARI);
    const { unmount } = render(<BrowserSupportNotice checksSongShare />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss browser notice" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    unmount();
    render(<BrowserSupportNotice checksSongShare />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
