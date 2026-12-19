import { Client, ReconnectionTimeMode, type StompSubscription } from "@stomp/stompjs";
import { isAxiosError } from "axios";

import { refreshLoginOnce } from "@/lib/axios-instance";
import { clearGuestRestoreToken, readGuestRestoreToken, restoreGuestSessionOnce } from "@/lib/guest-restore";

const WEBSOCKET_PATH = "/ws";
const DEFAULT_API_URL = "http://localhost:8080";
const UNAUTHORIZED_STATUS = 401;
const FORBIDDEN_STATUS = 403;
export const RECONNECT_DELAY_MILLISECONDS = 3_000;
export const MAXIMUM_RECONNECT_DELAY_MILLISECONDS = 30_000;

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

function callAll(listeners: Set<() => void>) {
  [...listeners].forEach((listener) => listener());
}

// The access token cookie lasts 15 minutes and the handshake reads it, so every reconnect refreshes
// the login first. Parallel transports share one refresh request.
export function createRealtimeTransport(): RealtimeTransport {
  let connectionState: ConnectionState = "connecting";
  let isStompConnected = false;
  let hasAttemptedConnection = false;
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

  function markDisconnected(nextState: ConnectionState) {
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
        } catch {
          clearGuestRestoreToken();
        }
      }
      if (!isClosed) callAll(resyncListeners);
    }
  }

  const client = new Client({
    brokerURL: websocketUrl(),
    reconnectDelay: RECONNECT_DELAY_MILLISECONDS,
    maxReconnectDelay: MAXIMUM_RECONNECT_DELAY_MILLISECONDS,
    reconnectTimeMode: ReconnectionTimeMode.EXPONENTIAL,
    beforeConnect: async () => {
      changeState("connecting");
      if (hasAttemptedConnection) await refreshLoginBeforeReconnect();
      hasAttemptedConnection = true;
    },
    onConnect: () => {
      isStompConnected = true;
      registrations.forEach(attach);
      changeState("connected");
      callAll(connectListeners);
      callAll(resyncListeners);
    },
    onWebSocketClose: () => markDisconnected("disconnected"),
    onWebSocketError: () => markDisconnected("error"),
    onStompError: () => markDisconnected("error"),
  });

  function handleVisibilityChange() {
    if (document.visibilityState === "visible") callAll(resyncListeners);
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
      document.addEventListener("visibilitychange", handleVisibilityChange);
      notifyStatusListeners();
      client.activate();
    },
    close: () => {
      isClosed = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      openTransports.delete(transport);
      notifyStatusListeners();
      return client.deactivate();
    },
  };
  return transport;
}
