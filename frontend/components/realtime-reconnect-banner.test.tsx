import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createRealtimeTransport } from "@/lib/realtime-transport";
import { DROP_NOTICE_DELAY_MILLISECONDS } from "@/hooks/use-lasting-drop";
import { RECONNECT_BANNER_TEXT, RealtimeReconnectBanner } from "./realtime-reconnect-banner";

const mocks = vi.hoisted(() => ({ clients: [] as unknown[] }));

vi.mock("@/lib/axios-instance", () => ({ refreshLoginOnce: vi.fn(async () => {}) }));

vi.mock("@stomp/stompjs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@stomp/stompjs")>()),
  Client: class {
    constructor(readonly options: { onConnect?: () => void; onWebSocketClose?: () => void }) { mocks.clients.push(this); }
    activate() {}
    deactivate() { return Promise.resolve(); }
    forceDisconnect() {}
    connect() { this.options.onConnect?.(); }
    drop() { this.options.onWebSocketClose?.(); }
  },
}));

interface FakeClient {
  connect: () => void;
  drop: () => void;
}

const CONNECTED_OBSERVATION_MILLISECONDS = DROP_NOTICE_DELAY_MILLISECONDS * 2;
const SHORT_DROP_MILLISECONDS = DROP_NOTICE_DELAY_MILLISECONDS / 2;

function latestClient() {
  return mocks.clients.at(-1) as FakeClient;
}

beforeEach(() => {
  vi.useFakeTimers();
  mocks.clients.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("RealtimeReconnectBanner", () => {
  it("stays hidden while every socket is connected", () => {
    render(<RealtimeReconnectBanner />);
    const transport = createRealtimeTransport();
    act(() => transport.activate());
    act(() => latestClient().connect());

    act(() => {
      vi.advanceTimersByTime(CONNECTED_OBSERVATION_MILLISECONDS);
    });

    expect(screen.queryByRole("status")).toBeNull();
    void transport.close();
  });

  it("shows after a socket stays dropped past the delay and hides again once it reconnects", () => {
    render(<RealtimeReconnectBanner />);
    const transport = createRealtimeTransport();
    act(() => transport.activate());
    act(() => latestClient().connect());

    act(() => latestClient().drop());
    act(() => {
      vi.advanceTimersByTime(DROP_NOTICE_DELAY_MILLISECONDS - 1);
    });
    expect(screen.queryByRole("status")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByRole("status")).toHaveTextContent(RECONNECT_BANNER_TEXT);

    act(() => latestClient().connect());
    expect(screen.queryByRole("status")).toBeNull();
    void transport.close();
  });

  it("does not show for a drop that reconnects within the delay", () => {
    render(<RealtimeReconnectBanner />);
    const transport = createRealtimeTransport();
    act(() => transport.activate());
    act(() => latestClient().connect());

    act(() => latestClient().drop());
    act(() => {
      vi.advanceTimersByTime(SHORT_DROP_MILLISECONDS);
    });
    act(() => latestClient().connect());
    act(() => {
      vi.advanceTimersByTime(DROP_NOTICE_DELAY_MILLISECONDS);
    });

    expect(screen.queryByRole("status")).toBeNull();
    void transport.close();
  });
});
