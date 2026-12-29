import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearGuestRestoreToken, hasPlayedAsGuest, readGuestRestoreToken, saveGuestRestoreToken } from "./guest-restore";

function blockStorage() {
  const refuse = () => {
    throw new DOMException("Storage is blocked", "SecurityError");
  };
  vi.spyOn(window, "localStorage", "get").mockImplementation(refuse);
  vi.spyOn(window, "sessionStorage", "get").mockImplementation(refuse);
}

describe("guest restore token", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    clearGuestRestoreToken();
    vi.restoreAllMocks();
  });

  it("is saved, read and cleared", () => {
    saveGuestRestoreToken("seat-token");
    expect(readGuestRestoreToken()).toBe("seat-token");

    clearGuestRestoreToken();
    expect(readGuestRestoreToken()).toBeNull();
    expect(hasPlayedAsGuest()).toBe(true);
  });

  it("lasts until the page closes when the browser blocks storage", () => {
    blockStorage();
    expect(readGuestRestoreToken()).toBeNull();
    expect(hasPlayedAsGuest()).toBe(false);

    saveGuestRestoreToken("seat-token");
    expect(readGuestRestoreToken()).toBe("seat-token");
    expect(hasPlayedAsGuest()).toBe(true);

    clearGuestRestoreToken();
    expect(readGuestRestoreToken()).toBeNull();
  });
});
