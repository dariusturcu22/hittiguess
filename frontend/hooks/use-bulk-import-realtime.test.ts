import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useBulkImportRealtime } from "./use-bulk-import-realtime";

const websocketCallbacks = vi.hoisted(() => ({
  close: undefined as (() => void) | undefined,
  connect: undefined as (() => void) | undefined,
  progress: undefined as ((message: { body: string }) => void) | undefined,
}));

vi.mock("@stomp/stompjs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@stomp/stompjs")>()),
  Client: class {
    constructor(configuration: { onConnect?: () => void; onWebSocketClose?: () => void }) {
      websocketCallbacks.connect = configuration.onConnect;
      websocketCallbacks.close = configuration.onWebSocketClose;
    }
    activate() { websocketCallbacks.connect?.(); }
    deactivate() { return Promise.resolve(); }
    subscribe(_destination: string, handler: (message: { body: string }) => void) {
      websocketCallbacks.progress = handler;
    }
  },
}));

const STORAGE_KEY = "bulk-import-progress-events";

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("useBulkImportRealtime", () => {
  it("restores progress events saved before the import page remounts", () => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify([
      { youtubeId: "dQw4w9WgXcQ", outcome: "RESOLVED" },
    ]));

    const { result } = renderHook(() => useBulkImportRealtime());

    expect(result.current.events).toEqual([
      { youtubeId: "dQw4w9WgXcQ", outcome: "RESOLVED" },
    ]);
  });

  it("updates a page consumer from progress received by the global subscription", () => {
    const { result } = renderHook(() => useBulkImportRealtime({ subscribeToProgress: false }));

    act(() => {
      window.dispatchEvent(new CustomEvent("bulk-import-event", {
        detail: { youtubeId: "oHg5SJYRHA0", outcome: "ALREADY_KNOWN" },
      }));
    });

    expect(result.current.events).toEqual([
      { youtubeId: "oHg5SJYRHA0", outcome: "ALREADY_KNOWN" },
    ]);
  });

  it.each([
    "not json",
    JSON.stringify({ outcome: "RESOLVED" }),
    JSON.stringify({ youtubeId: "dQw4w9WgXcQ", outcome: "EXPLODED" }),
  ])("warns and ignores a malformed progress payload %s", (body) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { result } = renderHook(() => useBulkImportRealtime());

    act(() => websocketCallbacks.progress?.({ body }));

    expect(warn).toHaveBeenCalledOnce();
    expect(result.current.events).toEqual([]);
  });

  it("drops stored progress that does not have the expected shape", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify([{ youtubeId: 5 }]));

    const { result } = renderHook(() => useBulkImportRealtime());

    expect(result.current.events).toEqual([]);
  });

  it("marks progress as disconnected when the websocket closes", () => {
    sessionStorage.setItem("bulk-import-connection-state", "true");
    const { result } = renderHook(() => useBulkImportRealtime());

    act(() => websocketCallbacks.close?.());

    expect(result.current.isConnected).toBe(false);
  });
});
