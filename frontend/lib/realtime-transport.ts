import { Client, ReconnectionTimeMode, type StompSubscription } from "@stomp/stompjs";
import { isAxiosError } from "axios";

import { refreshLoginOnce } from "@/lib/axios-instance";
import { isLoginFresh } from "@/lib/login-freshness";
import { clearGuestRestoreToken, isGuestSeatGone, readGuestRestoreToken, restoreGuestSessionOnce } from "@/lib/guest-restore";

const WEBSOCKET_PATH = "/ws";
const DEFAULT_API_URL = "http://localhost:8080";
const UNAUTHORIZED_STATUS = 401;
const FORBIDDEN_STATUS = 403;
export const MINIMUM_FIRST_RETRY_MILLISECONDS = 300;
export const MAXIMUM_FIRST_RETRY_MILLISECONDS = 500;
export const MAXIMUM_RECONNECT_DELAY_MILLISECONDS = 30_000;
const MINIMUM_LONGEST_RETRY_MILLISECONDS = 25_000;
export const CONNECTION_TIMEOUT_MILLISECONDS = 5_000;
export const LOGIN_REFRESH_WAIT_MILLISECONDS = 4_000;
const CONNECTION_CHECK_DESTINATION = "/app/connection-check";
export const CONNECTION_CHECK_TIMEOUT_MILLISECONDS = 2_000;

export type ConnectionState = "connecting" | "connected" | "disconnected" | "error";

export interface RealtimeMessage {
  body: string;
}

export interface RealtimeTransport {
  getConnectionState: () => ConnectionState;
  onStateChange: (listener: () => void) => () => void;
  // Registered subscriptions are restored on every reconnect.
  subscribe: (destination: string, handler: (message: RealtimeMessage) => void) => () => void;
  // Runs on every connect, after the subscriptions are restored.
  onConnect: (listener: () => void) => () => void;
  // Runs on every connect and whenever the page becomes visible again. Refetch server state here.
  onResync: (listener: () => void) => () => void;
  publish: (destination: string, body?: string) => boolean;
  activate: () => void;
  close: () => Promise<void>;
}

interface SubscriptionRegistration {
  destination: string;
  handler: (message: RealtimeMessage) => void;
  stompSubscription: StompSubscription | undefined;
}

const openTransports = new Set<RealtimeTransport>();
const statusListeners = new Set<() => void>();

function notifyStatusListeners() {
  statusListeners.forEach((listener) => listener());
}

export function subscribeToRealtimeStatus(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => { statusListeners.delete(listener); };
}

// True while any open socket is not connected, including a first connect that has not finished.
export function hasDroppedTransport(): boolean {
  return [...openTransports].some((transport) => transport.getConnectionState() !== "connected");
}

export function websocketUrl(): string {
  const apiUrl = new URL(process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_API_URL);
  apiUrl.protocol = apiUrl.protocol === "https:" ? "wss:" : "ws:";
  apiUrl.pathname = WEBSOCKET_PATH;
  apiUrl.search = "";
  return apiUrl.toString();
}

function isLoginRejection(error: unknown): boolean {
  const status = isAxiosError(error) ? error.response?.status : undefined;
  return status === UNAUTHORIZED_STATUS || status === FORBIDDEN_STATUS;
}

function randomBetween(minimum: number, maximum: number): number {
  return minimum + Math.random() * (maximum - minimum);
}

function settlesWithin(task: Promise<void>, limitMilliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    const limitTimer = setTimeout(resolve, limitMilliseconds);
    void task.finally(() => {
      clearTimeout(limitTimer);
      resolve();
    });
  });
}

function callAll(listeners: Set<() => void>) {
  [...listeners].forEach((listener) => listener());
}

// The handshake reads the access token cookie, so a reconnect refreshes the login first unless it was
// renewed a short time ago. Parallel transports share one refresh request.
export function createRealtimeTransport(): RealtimeTransport {
  let connectionState: ConnectionState = "connecting";
  let isStompConnected = false;
  let hasAttemptedConnection = false;
  let hasLastAttemptFailed = false;
  let attemptStartedAt: number | null = null;
  let connectionCheck: { timer: ReturnType<typeof setTimeout>; subscription: StompSubscription } | null = null;
  let isClosed = false;
  const stateListeners = new Set<() => void>();
  const connectListeners = new Set<() => void>();
  const resyncListeners = new Set<() => void>();
  const registrations = new Set<SubscriptionRegistration>();

  function changeState(nextState: ConnectionState) {
    if (connectionState === nextState) return;
    connectionState = nextState;
    callAll(stateListeners);
    notifyStatusListeners();
  }

  function attach(registration: SubscriptionRegistration) {
    registration.stompSubscription = client.subscribe(registration.destination, registration.handler);
  }

  function endConnectionCheck() {
    if (!connectionCheck) return;
    clearTimeout(connectionCheck.timer);
    if (client.connected) connectionCheck.subscription.unsubscribe();
    connectionCheck = null;
  }

  function markDisconnected(nextState: ConnectionState) {
    endConnectionCheck();
    isStompConnected = false;
    registrations.forEach((registration) => { registration.stompSubscription = undefined; });
    changeState(nextState);
  }

  // The client skips the reconnect when this callback throws, so a failed refresh must never escape.
  async function refreshLoginBeforeReconnect() {
    try {
      await refreshLoginOnce();
      return;
    } catch (refreshError) {
      // A real user's refresh failed. A guest has no refresh token, so try restoring
      // the guest session before giving up on the connection.
      if (!isLoginRejection(refreshError)) return;
      const guestRestoreToken = readGuestRestoreToken();
      if (guestRestoreToken) {
        try {
          await restoreGuestSessionOnce(guestRestoreToken);
          return;
        } catch (restoreError) {
          if (!isGuestSeatGone(restoreError)) return;
          clearGuestRestoreToken();
        }
      }
      if (!isClosed) callAll(resyncListeners);
    }
  }

  const client = new Client({
    brokerURL: websocketUrl(),
    // Each transport doubles its own random first delay, so clients do not return in step after a server restart.
    reconnectDelay: randomBetween(MINIMUM_FIRST_RETRY_MILLISECONDS, MAXIMUM_FIRST_RETRY_MILLISECONDS),
    maxReconnectDelay: randomBetween(MINIMUM_LONGEST_RETRY_MILLISECONDS, MAXIMUM_RECONNECT_DELAY_MILLISECONDS),
    reconnectTimeMode: ReconnectionTimeMode.EXPONENTIAL,
    connectionTimeout: CONNECTION_TIMEOUT_MILLISECONDS,
    // A dead network never finishes the close handshake, so a failed socket is dropped without it.
    discardWebsocketOnCommFailure: true,
    beforeConnect: async () => {
      attemptStartedAt = Date.now();
      changeState("connecting");
      if (hasAttemptedConnection && (hasLastAttemptFailed || !isLoginFresh())) {
        await settlesWithin(refreshLoginBeforeReconnect(), LOGIN_REFRESH_WAIT_MILLISECONDS);
      }
      hasAttemptedConnection = true;
    },
    onConnect: () => {
      attemptStartedAt = null;
      hasLastAttemptFailed = false;
      isStompConnected = true;
      registrations.forEach(attach);
      changeState("connected");
      callAll(connectListeners);
      callAll(resyncListeners);
    },
    onWebSocketClose: () => {
      hasLastAttemptFailed = attemptStartedAt !== null;
      attemptStartedAt = null;
      markDisconnected("disconnected");
    },
    onWebSocketError: () => markDisconnected("error"),
    onStompError: () => markDisconnected("error"),
  });

  // Cancels the waiting retry timer and starts the attempt now, with the short delays again.
  function reconnectNow() {
    client.forceDisconnect();
    void client.deactivate();
    client.activate();
  }

  // A phone can kill a socket and leave it looking open. The server answers this subscription directly.
  function checkConnection() {
    if (connectionCheck) return;
    connectionCheck = {
      subscription: client.subscribe(CONNECTION_CHECK_DESTINATION, endConnectionCheck),
      timer: setTimeout(reconnectNow, CONNECTION_CHECK_TIMEOUT_MILLISECONDS),
    };
  }

  // Several of these events can arrive together. An attempt or a check that is already running covers them all.
  function recoverConnection() {
    if (isClosed) return;
    if (client.connected) {
      checkConnection();
      return;
    }
    const isAttemptRunning = attemptStartedAt !== null
      && Date.now() - attemptStartedAt < LOGIN_REFRESH_WAIT_MILLISECONDS + CONNECTION_TIMEOUT_MILLISECONDS;
    if (!isAttemptRunning) reconnectNow();
  }

  function handleVisibilityChange() {
    if (document.visibilityState !== "visible") return;
    recoverConnection();
    callAll(resyncListeners);
  }

  function handlePageShow(event: PageTransitionEvent) {
    if (event.persisted) recoverConnection();
  }

  function listenToPage() {
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("online", recoverConnection);
  }

  function stopListeningToPage() {
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    window.removeEventListener("pageshow", handlePageShow);
    window.removeEventListener("online", recoverConnection);
  }

  function addListener(listeners: Set<() => void>, listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }

  const transport: RealtimeTransport = {
    getConnectionState: () => connectionState,
    onStateChange: (listener) => addListener(stateListeners, listener),
    onConnect: (listener) => addListener(connectListeners, listener),
    onResync: (listener) => addListener(resyncListeners, listener),
    subscribe: (destination, handler) => {
      const registration: SubscriptionRegistration = { destination, handler, stompSubscription: undefined };
      registrations.add(registration);
      if (isStompConnected) attach(registration);
      return () => {
        registrations.delete(registration);
        if (isStompConnected) registration.stompSubscription?.unsubscribe();
        registration.stompSubscription = undefined;
      };
    },
    publish: (destination, body) => {
      if (!client.connected) return false;
      client.publish({ destination, body });
      return true;
    },
    activate: () => {
      if (isClosed) return;
      openTransports.add(transport);
      listenToPage();
      notifyStatusListeners();
      client.activate();
    },
    close: () => {
      isClosed = true;
      stopListeningToPage();
      endConnectionCheck();
      openTransports.delete(transport);
      notifyStatusListeners();
      return client.deactivate();
    },
  };
  return transport;
}
