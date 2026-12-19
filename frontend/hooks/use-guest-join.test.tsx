import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearGuestRestoreToken, readGuestRestoreToken, saveGuestRestoreToken, useGuestSessionRestore } from "./use-guest-join";

const axiosPost = vi.hoisted(() => vi.fn());

vi.mock("axios", () => ({
  default: {
    post: axiosPost,
    create: () => ({
      defaults: {},
      interceptors: { request: { use: () => {} }, response: { use: () => {} } },
    }),
  },
}));

const RESTORE_TOKEN_KEY = "hittiguess-guest-restore-token";

describe("useGuestSessionRestore", () => {
  beforeEach(() => {
    window.localStorage.clear();
    axiosPost.mockReset();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("does nothing without a stored restore token", () => {
    const { result } = renderHook(() => useGuestSessionRestore());

    expect(result.current.isRestoring).toBe(false);
    expect(axiosPost).not.toHaveBeenCalled();
  });

  it("swaps the stored restore token for a fresh guest session and keeps the rotated token", async () => {
    saveGuestRestoreToken("old-token");
    axiosPost.mockResolvedValue({ data: { restoreToken: "new-token", groupId: 7 } });

    const { result } = renderHook(() => useGuestSessionRestore());
    expect(result.current.isRestoring).toBe(true);

    await waitFor(() => expect(result.current.isRestoring).toBe(false));
    expect(axiosPost).toHaveBeenCalledWith(
      expect.stringContaining("/api/guest/restore"),
      { restoreToken: "old-token" },
      { withCredentials: true },
    );
    expect(readGuestRestoreToken()).toBe("new-token");
  });

  it("clears the restore token when the guest session is gone", async () => {
    saveGuestRestoreToken("stale-token");
    axiosPost.mockRejectedValue({ response: { status: 404 } });

    const { result } = renderHook(() => useGuestSessionRestore());

    await waitFor(() => expect(result.current.isRestoring).toBe(false));
    expect(readGuestRestoreToken()).toBeNull();
  });

  it("clears a saved token through the helper", () => {
    saveGuestRestoreToken("token");
    clearGuestRestoreToken();
    expect(window.localStorage.getItem(RESTORE_TOKEN_KEY)).toBeNull();
  });
});
