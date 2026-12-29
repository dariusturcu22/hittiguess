import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LOGIN_FRESH_MILLISECONDS, markLoginRenewed } from "./login-freshness";
import {
  CONNECTION_CHECK_TIMEOUT_MILLISECONDS,
  CONNECTION_TIMEOUT_MILLISECONDS,
  LOGIN_REFRESH_WAIT_MILLISECONDS,
  MAXIMUM_FIRST_RETRY_MILLISECONDS,
  MAXIMUM_RECONNECT_DELAY_MILLISECONDS,
  MINIMUM_FIRST_RETRY_MILLISECONDS,
  createRealtimeTransport,
  type RealtimeTransport,
} from "./realtime-transport";

const CONNECTION_CHECK_DESTINATION = "/app/connection-check";
const ID_HEADER = "id:";
const ABNORMAL_CLOSE_CODE = 1006;
const FAILED_ATTEMPTS_BEFORE_RETURN = 6;
const MANY_FAILED_ATTEMPTS = 12;

const mocks = vi.hoisted(() => ({ refreshLoginOnce: vi.fn<() => Promise<void>>() }));
vi.mock("@/lib/axios-instance", () => ({ refreshLoginOnce: mocks.refreshLoginOnce }));

type ServerBehaviour = "answers" | "refuses" | "silent";

// Drives the real STOMP client over a scripted socket.
class ScriptedSocket {
  static behaviour: ServerBehaviour = "answers";
  static sockets: ScriptedSocket[] = [];
  readyState: number = WebSocket.CONNECTING;
  binaryType = "blob";
  isFrozen = false;
  sentFrames: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;

  constructor(readonly url: string) {
    ScriptedSocket.sockets.push(this);
    if (ScriptedSocket.behaviour === "silent") return;
    queueMicrotask(() => {
      if (ScriptedSocket.behaviour === "refuses") {
        this.drop();
        return;
      }
      this.readyState = WebSocket.OPEN;
      this.onopen?.();
    });
  }

  send(frame: string) {
    this.sentFrames.push(frame);
    if (this.isFrozen) return;
    if (frame.startsWith("CONNECT")) this.receive("CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0");
    if (frame.startsWith("SUBSCRIBE") && frame.includes(CONNECTION_CHECK_DESTINATION)) {
      const subscriptionId = frame.split("\n").find((line) => line.startsWith(ID_HEADER))?.slice(ID_HEADER.length);
      this.receive(`MESSAGE\nsubscription:${subscriptionId}\nmessage-id:1\ndestination:${CONNECTION_CHECK_DESTINATION}\n\nalive\0`);
    }
  }

  receive(frame: string) {
    queueMicrotask(() => this.onmessage?.({ data: frame }));
  }

  // The browser never reports a close for a socket whose network is gone.
  close() {
    this.readyState = WebSocket.CLOSING;
  }

  drop() {
    this.readyState = WebSocket.CLOSED;
    this.onclose?.({ code: ABNORMAL_CLOSE_CODE });
  }

  checkCount(): number {
    return this.sentFrames.filter((frame) => frame.startsWith("SUBSCRIBE") && frame.includes(CONNECTION_CHECK_DESTINATION)).length;
  }
}

function latestSocket(): ScriptedSocket {
  const socket = ScriptedSocket.sockets.at(-1);
  if (!socket) throw new Error("No socket was opened");
  return socket;
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}

function returnToPage() {
  setVisibility("visible");
  const pageShow = new Event("pageshow");
  Object.defineProperty(pageShow, "persisted", { value: true });
  window.dispatchEvent(pageShow);
  window.dispatchEvent(new Event("online"));
}

const settle = () => vi.advanceTimersByTimeAsync(0);
const openTransports: RealtimeTransport[] = [];

async function openTransport(): Promise<RealtimeTransport> {
  const transport = createRealtimeTransport();
  openTransports.push(transport);
  transport.activate();
  await settle();
  return transport;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", Object.assign(ScriptedSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 }));
  ScriptedSocket.behaviour = "answers";
  ScriptedSocket.sockets = [];
  mocks.refreshLoginOnce.mockReset();
  mocks.refreshLoginOnce.mockImplementation(async () => markLoginRenewed());
  markLoginRenewed();
});

afterEach(() => {
  openTransports.splice(0).forEach((transport) => void transport.close());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("return to the page", () => {
  it("connects at once and only once when the socket is down and several events arrive", async () => {
    const transport = await openTransport();
    setVisibility("hidden");
    ScriptedSocket.behaviour = "refuses";
    latestSocket().drop();
    await vi.advanceTimersByTimeAsync(MAXIMUM_FIRST_RETRY_MILLISECONDS * 2 ** FAILED_ATTEMPTS_BEFORE_RETURN);
    ScriptedSocket.behaviour = "answers";
    const socketCount = ScriptedSocket.sockets.length;

    returnToPage();
    await settle();

    expect(transport.getConnectionState()).toBe("connected");
    expect(ScriptedSocket.sockets).toHaveLength(socketCount + 1);
    await vi.advanceTimersByTimeAsync(MAXIMUM_RECONNECT_DELAY_MILLISECONDS);
    expect(ScriptedSocket.sockets).toHaveLength(socketCount + 1);
  });

  it("keeps a healthy socket and sends one check for several events", async () => {
    const transport = await openTransport();
    setVisibility("hidden");

    returnToPage();
    await vi.advanceTimersByTimeAsync(CONNECTION_CHECK_TIMEOUT_MILLISECONDS * 2);

    expect(transport.getConnectionState()).toBe("connected");
    expect(ScriptedSocket.sockets).toHaveLength(1);
    expect(latestSocket().checkCount()).toBe(1);
  });

  it("replaces a socket that looks open but does not answer", async () => {
    const transport = await openTransport();
    const handler = vi.fn();
    transport.subscribe("/topic/sessions/4/round", handler);
    latestSocket().isFrozen = true;

    returnToPage();
    await vi.advanceTimersByTimeAsync(CONNECTION_CHECK_TIMEOUT_MILLISECONDS - 1);
    expect(ScriptedSocket.sockets).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);

    expect(ScriptedSocket.sockets).toHaveLength(2);
    expect(transport.getConnectionState()).toBe("connected");
    expect(latestSocket().sentFrames.some((frame) => frame.includes("/topic/sessions/4/round"))).toBe(true);
  });

  it("opens one new socket for each transport", async () => {
    const transports = [await openTransport(), await openTransport()];
    ScriptedSocket.sockets.forEach((socket) => socket.drop());

    returnToPage();
    await settle();

    expect(transports.map((transport) => transport.getConnectionState())).toEqual(["connected", "connected"]);
    expect(ScriptedSocket.sockets).toHaveLength(transports.length * 2);
  });

  it("does nothing after the transport is closed", async () => {
    const transport = await openTransport();
    void transport.close();
    returnToPage();
    await vi.advanceTimersByTimeAsync(MAXIMUM_RECONNECT_DELAY_MILLISECONDS);
    expect(ScriptedSocket.sockets).toHaveLength(1);
  });
});

describe("retries", () => {
  it("retries a drop within half a second", async () => {
    const transport = await openTransport();
    latestSocket().drop();
    await vi.advanceTimersByTimeAsync(MINIMUM_FIRST_RETRY_MILLISECONDS - 1);
    expect(ScriptedSocket.sockets).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(MAXIMUM_FIRST_RETRY_MILLISECONDS - MINIMUM_FIRST_RETRY_MILLISECONDS + 1);
    expect(transport.getConnectionState()).toBe("connected");
  });

  it("slows down but never waits longer than the longest delay", async () => {
    await openTransport();
    ScriptedSocket.behaviour = "refuses";
    latestSocket().drop();
    await vi.advanceTimersByTimeAsync(MAXIMUM_FIRST_RETRY_MILLISECONDS * 2 ** FAILED_ATTEMPTS_BEFORE_RETURN);
    expect(ScriptedSocket.sockets.length).toBeLessThan(MANY_FAILED_ATTEMPTS);
    await vi.advanceTimersByTimeAsync(MAXIMUM_RECONNECT_DELAY_MILLISECONDS);
    const socketCount = ScriptedSocket.sockets.length;
    await vi.advanceTimersByTimeAsync(MAXIMUM_RECONNECT_DELAY_MILLISECONDS);
    expect(ScriptedSocket.sockets.length).toBeGreaterThan(socketCount);
  });

  it("gives up on a connect that hangs and tries again", async () => {
    const transport = await openTransport();
    ScriptedSocket.behaviour = "silent";
    latestSocket().drop();
    await vi.advanceTimersByTimeAsync(MAXIMUM_FIRST_RETRY_MILLISECONDS);
    expect(transport.getConnectionState()).toBe("connecting");
    ScriptedSocket.behaviour = "answers";

    await vi.advanceTimersByTimeAsync(CONNECTION_TIMEOUT_MILLISECONDS + MAXIMUM_FIRST_RETRY_MILLISECONDS * 2);

    expect(transport.getConnectionState()).toBe("connected");
  });
});

describe("login refresh", () => {
  it("skips the refresh while the login is fresh", async () => {
    const transport = await openTransport();
    latestSocket().drop();
    returnToPage();
    await settle();
    expect(transport.getConnectionState()).toBe("connected");
    expect(mocks.refreshLoginOnce).not.toHaveBeenCalled();
  });

  it("refreshes an old login", async () => {
    await openTransport();
    vi.setSystemTime(Date.now() + LOGIN_FRESH_MILLISECONDS);
    latestSocket().drop();
    returnToPage();
    await settle();
    expect(mocks.refreshLoginOnce).toHaveBeenCalledOnce();
  });

  it("refreshes after a failed attempt, even when the login looked fresh", async () => {
    await openTransport();
    ScriptedSocket.behaviour = "refuses";
    latestSocket().drop();
    await vi.advanceTimersByTimeAsync(MAXIMUM_FIRST_RETRY_MILLISECONDS * 3);
    expect(mocks.refreshLoginOnce).toHaveBeenCalled();
  });

  it("connects without waiting longer for a refresh that hangs", async () => {
    const transport = await openTransport();
    vi.setSystemTime(Date.now() + LOGIN_FRESH_MILLISECONDS);
    mocks.refreshLoginOnce.mockReturnValue(new Promise(() => {}));
    latestSocket().drop();
    returnToPage();
    await vi.advanceTimersByTimeAsync(LOGIN_REFRESH_WAIT_MILLISECONDS);
    expect(transport.getConnectionState()).toBe("connected");
  });
});
