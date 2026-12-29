import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createRealtimeTransport, hasDroppedTransport, subscribeToRealtimeStatus } from "./realtime-transport";

const SESSION_DESTINATION = "/topic/sessions/4/round";
const OTHER_DESTINATION = "/topic/groups/4/chat";
const UNAUTHORIZED_STATUS = 401;
const SERVER_ERROR_STATUS = 500;

interface FakeClientOptions {
  beforeConnect?: (client: unknown) => void | Promise<void>;
  onConnect?: () => void;
  onWebSocketClose?: () => void;
  onWebSocketError?: () => void;
  onStompError?: () => void;
}

const mocks = vi.hoisted(() => ({
  refreshLoginOnce: vi.fn<() => Promise<void>>(),
  readGuestRestoreToken: vi.fn<() => string | null>(() => null),
  restoreGuestSessionOnce: vi.fn(),
  clearGuestRestoreToken: vi.fn(),
  clients: [] as unknown[],
}));

vi.mock("@/lib/axios-instance", () => ({ refreshLoginOnce: mocks.refreshLoginOnce }));

vi.mock("@/lib/guest-restore", async (importOriginal) => ({
  isGuestSeatGone: (await importOriginal<typeof import("@/lib/guest-restore")>()).isGuestSeatGone,
  clearGuestRestoreToken: mocks.clearGuestRestoreToken,
  readGuestRestoreToken: mocks.readGuestRestoreToken,
  restoreGuestSessionOnce: mocks.restoreGuestSessionOnce,
}));

vi.mock("@stomp/stompjs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@stomp/stompjs")>()),
  Client: class {
    connected = false;
    subscriptions = new Map<string, (message: { body: string }) => void>();
    unsubscribed: string[] = [];
    published: { destination: string; body?: string }[] = [];
    activateCount = 0;
    deactivateCount = 0;
    constructor(readonly options: FakeClientOptions) { mocks.clients.push(this); }
    activate() { this.activateCount += 1; }
    deactivate() { this.deactivateCount += 1; return Promise.resolve(); }
    forceDisconnect() {}
    subscribe(destination: string, handler: (message: { body: string }) => void) {
      this.subscriptions.set(destination, handler);
      return { unsubscribe: () => { this.unsubscribed.push(destination); this.subscriptions.delete(destination); } };
    }
    publish(message: { destination: string; body?: string }) { this.published.push(message); }
    async connect() {
      await this.options.beforeConnect?.(this);
      this.connected = true;
      this.options.onConnect?.();
    }
    drop() {
      this.connected = false;
      this.subscriptions.clear();
      this.options.onWebSocketClose?.();
    }
  },
}));

interface FakeClient {
  connected: boolean;
  subscriptions: Map<string, (message: { body: string }) => void>;
  unsubscribed: string[];
  published: { destination: string; body?: string }[];
  activateCount: number;
  deactivateCount: number;
  options: FakeClientOptions;
  connect: () => Promise<void>;
  drop: () => void;
}

function latestClient(): FakeClient {
  const client = mocks.clients.at(-1);
  if (!client) throw new Error("No client was created");
  return client as FakeClient;
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  mocks.clients.length = 0;
  mocks.refreshLoginOnce.mockReset();
  mocks.refreshLoginOnce.mockResolvedValue(undefined);
  mocks.readGuestRestoreToken.mockReset();
  mocks.readGuestRestoreToken.mockReturnValue(null);
  mocks.restoreGuestSessionOnce.mockReset();
  mocks.restoreGuestSessionOnce.mockResolvedValue({});
  mocks.clearGuestRestoreToken.mockReset();
});

afterEach(() => {
  setVisibility("visible");
});

describe("createRealtimeTransport reconnect", () => {
  it("does not refresh the login on the first connection", async () => {
    const transport = createRealtimeTransport();
    transport.activate();

    await latestClient().connect();

    expect(mocks.refreshLoginOnce).not.toHaveBeenCalled();
    void transport.close();
  });

  it("refreshes the login before every reconnect and connects only after the refresh finishes", async () => {
    const transport = createRealtimeTransport();
    transport.activate();
    await latestClient().connect();
    latestClient().drop();
    let finishRefresh: () => void = () => {};
    mocks.refreshLoginOnce.mockReturnValue(new Promise<void>((resolve) => { finishRefresh = resolve; }));
    const connectAttempt = latestClient().connect();

    await Promise.resolve();
    expect(mocks.refreshLoginOnce).toHaveBeenCalledTimes(1);
    expect(latestClient().connected).toBe(false);

    finishRefresh();
    await connectAttempt;
    expect(latestClient().connected).toBe(true);
    expect(transport.getConnectionState()).toBe("connected");
    void transport.close();
  });

  it("keeps reconnecting when the refresh request fails", async () => {
    const transport = createRealtimeTransport();
    transport.activate();
    await latestClient().connect();
    latestClient().drop();
    mocks.refreshLoginOnce.mockRejectedValue(Object.assign(new Error("Network Error"), { isAxiosError: true }));

    await expect(latestClient().connect()).resolves.toBeUndefined();

    expect(latestClient().connected).toBe(true);
    void transport.close();
  });

  it("refetches through the resync listeners when the server rejects the refresh", async () => {
    const transport = createRealtimeTransport();
    const resync = vi.fn();
    transport.onResync(resync);
    transport.activate();
    await latestClient().connect();
    resync.mockClear();
    latestClient().drop();
    mocks.refreshLoginOnce.mockRejectedValue(Object.assign(new Error("Unauthorized"), { isAxiosError: true, response: { status: UNAUTHORIZED_STATUS } }));

    await latestClient().connect();

    expect(resync).toHaveBeenCalledTimes(2);
    void transport.close();
  });

  it("restores a guest session before reconnecting when the refresh fails and a guest token exists", async () => {
    const transport = createRealtimeTransport();
    const resync = vi.fn();
    transport.onResync(resync);
    transport.activate();
    await latestClient().connect();
    resync.mockClear();
    latestClient().drop();
    mocks.refreshLoginOnce.mockRejectedValue(Object.assign(new Error("Unauthorized"), { isAxiosError: true, response: { status: UNAUTHORIZED_STATUS } }));
    mocks.readGuestRestoreToken.mockReturnValue("guest-restore-token");

    await latestClient().connect();

    expect(mocks.restoreGuestSessionOnce).toHaveBeenCalledWith("guest-restore-token");
    // onConnect resyncs once after a successful reconnect.
    expect(resync).toHaveBeenCalledTimes(1);
    expect(latestClient().connected).toBe(true);
    expect(transport.getConnectionState()).toBe("connected");
    void transport.close();
  });

  it.each([
    ["keeps the guest seat when the connection fails", undefined, 0],
    ["keeps the guest seat when the server is busy", { status: SERVER_ERROR_STATUS }, 0],
    ["forgets the guest seat when the server says it is gone", { status: 404 }, 1],
  ])("%s", async (_description, response, clearCount) => {
    const transport = createRealtimeTransport();
    transport.activate();
    await latestClient().connect();
    latestClient().drop();
    mocks.clearGuestRestoreToken.mockClear();
    mocks.refreshLoginOnce.mockRejectedValue(Object.assign(new Error("Unauthorized"), { isAxiosError: true, response: { status: UNAUTHORIZED_STATUS } }));
    mocks.readGuestRestoreToken.mockReturnValue("guest-restore-token");
    mocks.restoreGuestSessionOnce.mockRejectedValue(Object.assign(new Error("Restore failed"), { response }));

    await latestClient().connect();

    expect(mocks.clearGuestRestoreToken).toHaveBeenCalledTimes(clearCount);
    void transport.close();
  });

  it("does not refetch when the refresh fails for a reason other than the login", async () => {
    const transport = createRealtimeTransport();
    const resync = vi.fn();
    transport.onResync(resync);
    transport.activate();
    await latestClient().connect();
    resync.mockClear();
    latestClient().drop();
    mocks.refreshLoginOnce.mockRejectedValue(Object.assign(new Error("Server error"), { isAxiosError: true, response: { status: SERVER_ERROR_STATUS } }));

    await latestClient().connect();

    expect(resync).toHaveBeenCalledTimes(1);
    void transport.close();
  });
});

describe("createRealtimeTransport subscriptions and listeners", () => {
  it("restores registered subscriptions on every connect and skips removed ones", async () => {
    const transport = createRealtimeTransport();
    const handler = vi.fn();
    transport.subscribe(SESSION_DESTINATION, handler);
    const removeOther = transport.subscribe(OTHER_DESTINATION, vi.fn());
    transport.activate();
    await latestClient().connect();
    expect([...latestClient().subscriptions.keys()]).toEqual([SESSION_DESTINATION, OTHER_DESTINATION]);

    removeOther();
    expect(latestClient().unsubscribed).toEqual([OTHER_DESTINATION]);
    latestClient().drop();
    await latestClient().connect();

    expect([...latestClient().subscriptions.keys()]).toEqual([SESSION_DESTINATION]);
    latestClient().subscriptions.get(SESSION_DESTINATION)?.({ body: "event" });
    expect(handler).toHaveBeenCalledWith({ body: "event" });
    void transport.close();
  });

  it("subscribes at once when the socket is already connected", async () => {
    const transport = createRealtimeTransport();
    transport.activate();
    await latestClient().connect();

    transport.subscribe(SESSION_DESTINATION, vi.fn());

    expect(latestClient().subscriptions.has(SESSION_DESTINATION)).toBe(true);
    void transport.close();
  });

  it("runs connect listeners after the subscriptions are restored, then resync listeners", async () => {
    const transport = createRealtimeTransport();
    const order: string[] = [];
    transport.subscribe(SESSION_DESTINATION, vi.fn());
    transport.onConnect(() => order.push(`connect:${latestClient().subscriptions.size}`));
    transport.onResync(() => order.push("resync"));
    transport.activate();

    await latestClient().connect();

    expect(order).toEqual(["connect:1", "resync"]);
    void transport.close();
  });

  it("runs the resync listeners when the page becomes visible and not when it hides", async () => {
    const transport = createRealtimeTransport();
    const resync = vi.fn();
    transport.onResync(resync);
    transport.activate();
    await latestClient().connect();
    resync.mockClear();

    setVisibility("hidden");
    expect(resync).not.toHaveBeenCalled();
    setVisibility("visible");

    expect(resync).toHaveBeenCalledTimes(1);
    void transport.close();
  });

  it("publishes only while connected", async () => {
    const transport = createRealtimeTransport();
    transport.activate();
    expect(transport.publish("/app/sessions/4/preview", "body")).toBe(false);

    await latestClient().connect();
    expect(transport.publish("/app/sessions/4/preview", "body")).toBe(true);

    expect(latestClient().published).toEqual([{ destination: "/app/sessions/4/preview", body: "body" }]);
    void transport.close();
  });
});

describe("createRealtimeTransport cleanup and status", () => {
  it("deactivates the client and stops listening to the page on close", async () => {
    const transport = createRealtimeTransport();
    const resync = vi.fn();
    transport.onResync(resync);
    transport.activate();
    await latestClient().connect();
    resync.mockClear();

    await transport.close();
    setVisibility("hidden");
    setVisibility("visible");

    expect(latestClient().deactivateCount).toBe(1);
    expect(resync).not.toHaveBeenCalled();
  });

  it("reports a dropped socket while any open transport is not connected", async () => {
    const statusListener = vi.fn();
    const stopListening = subscribeToRealtimeStatus(statusListener);
    const transport = createRealtimeTransport();
    transport.activate();
    expect(hasDroppedTransport()).toBe(true);

    await latestClient().connect();
    expect(hasDroppedTransport()).toBe(false);

    latestClient().drop();
    expect(hasDroppedTransport()).toBe(true);
    expect(transport.getConnectionState()).toBe("disconnected");

    await transport.close();
    expect(hasDroppedTransport()).toBe(false);
    expect(statusListener).toHaveBeenCalled();
    stopListening();
  });

  it("marks the state as error on a STOMP error frame", async () => {
    const transport = createRealtimeTransport();
    transport.activate();
    await latestClient().connect();

    latestClient().options.onStompError?.();

    expect(transport.getConnectionState()).toBe("error");
    void transport.close();
  });
});
