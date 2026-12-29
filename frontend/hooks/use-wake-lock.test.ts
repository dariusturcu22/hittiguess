import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useWakeLock } from "./use-wake-lock";

function installWakeLock(request: () => Promise<unknown>) {
  Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request } });
}

afterEach(() => {
  Reflect.deleteProperty(navigator, "wakeLock");
});

describe("useWakeLock", () => {
  it("does nothing in a browser without the feature", () => {
    expect(() => renderHook(() => useWakeLock()).unmount()).not.toThrow();
  });

  it("keeps the screen on, asks again after the page was hidden and lets go at the end", async () => {
    const sentinel = { released: false, release: vi.fn(async () => undefined) };
    const request = vi.fn(async () => sentinel);
    installWakeLock(request);
    const { unmount } = renderHook(() => useWakeLock());
    await act(async () => undefined);
    expect(request).toHaveBeenCalledExactlyOnceWith("screen");

    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(request).toHaveBeenCalledTimes(1);

    sentinel.released = true;
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(request).toHaveBeenCalledTimes(2);

    unmount();
    expect(sentinel.release).toHaveBeenCalled();
  });

  it("stays quiet when the browser refuses", async () => {
    const request = vi.fn(async () => { throw new Error("refused"); });
    installWakeLock(request);
    renderHook(() => useWakeLock());
    await act(async () => undefined);

    await act(async () => { document.dispatchEvent(new Event("pointerdown")); });
    expect(request).toHaveBeenCalledTimes(2);
  });
});
