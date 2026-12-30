import type { AxiosInstance } from "axios";

export const SHOW_AFTER_MILLISECONDS = 2_000;
export const FIRST_CHECK_AFTER_MILLISECONDS = 1_000;
export const RETRY_CHECK_MILLISECONDS = 2_000;
export const READY_MESSAGE_MILLISECONDS = 1_100;
// Longer than the usual start, because the host holds a request until the server is up.
const CHECK_TIMEOUT_MILLISECONDS = 60_000;
// Far longer than a start, so the server is down and not asleep.
export const OUTAGE_AFTER_MILLISECONDS = 180_000;
const SERVER_CHECK_PATH = "/actuator/health/liveness";
const WEBSITE_CHECK_PATH = "/icon.svg";
const CANCELED_ERROR_CODE = "ERR_CANCELED";

export type ServerWakeState =
  | { phase: "awake" }
  | { phase: "waking" | "ready"; startedAt: number; hadAnswered: boolean };

const AWAKE: ServerWakeState = { phase: "awake" };

let state: ServerWakeState = AWAKE;
let hasAnswered = false;
let answerCount = 0;
let isChecking = false;
let serverUrl = "";
const listeners = new Set<() => void>();
let reportOutage: (() => void) | undefined;

function setState(nextState: ServerWakeState) {
  state = nextState;
  for (const listener of Array.from(listeners)) listener();
}

export function getServerWakeState(): ServerWakeState {
  return state;
}

export function getAwakeState(): ServerWakeState {
  return AWAKE;
}

export function subscribeToServerWake(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

// Any answer counts, also an error answer. Only silence means that the server is not up.
async function isAnswering(url: string): Promise<boolean> {
  try {
    await fetch(url, { cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(CHECK_TIMEOUT_MILLISECONDS) });
    return true;
  } catch {
    return false;
  }
}

/** Sets what happens when the server stays silent. The Sentry SDK stays out of this module. */
export function onServerOutage(report: (() => void) | undefined) {
  reportOutage = report;
}

// A phone that slept wakes this timer late, so both hosts are asked again before the report.
async function confirmOutage(answersBefore: number) {
  if (!navigator.onLine || document.visibilityState !== "visible") return;
  const [isServerUp, isWebsiteUp] = await Promise.all([askServer(), isAnswering(WEBSITE_CHECK_PATH)]);
  if (!isServerUp && isWebsiteUp && answerCount === answersBefore) reportOutage?.();
}

function noteAnswer() {
  hasAnswered = true;
  answerCount += 1;
}

async function askServer(): Promise<boolean> {
  const isUp = await isAnswering(`${serverUrl}${SERVER_CHECK_PATH}`);
  if (isUp) noteAnswer();
  return isUp;
}

async function waitForServer(answersBefore: number, firstCheck: Promise<boolean>) {
  let check = firstCheck;
  while (!(await check) && answerCount === answersBefore) {
    await wait(RETRY_CHECK_MILLISECONDS);
    if (answerCount !== answersBefore) return;
    check = askServer();
  }
}

// The website answers from another host. When it is silent too, the connection of the visitor is the cause.
async function checkServer(startedAt: number) {
  if (isChecking || listeners.size === 0 || !navigator.onLine) return;
  isChecking = true;
  const hadAnswered = hasAnswered;
  const answersBefore = answerCount;
  try {
    const serverCheck = askServer();
    const websiteCheck = isAnswering(WEBSITE_CHECK_PATH);
    await wait(Math.max(FIRST_CHECK_AFTER_MILLISECONDS, startedAt + SHOW_AFTER_MILLISECONDS - Date.now()));
    if (answerCount !== answersBefore) return;
    if (!(await websiteCheck) || answerCount !== answersBefore) return;
    setState({ phase: "waking", startedAt, hadAnswered });
    const outageTimer = setTimeout(() => void confirmOutage(answersBefore), startedAt + OUTAGE_AFTER_MILLISECONDS - Date.now());
    await waitForServer(answersBefore, serverCheck);
    clearTimeout(outageTimer);
    setState({ phase: "ready", startedAt, hadAnswered });
    await wait(READY_MESSAGE_MILLISECONDS);
    setState(AWAKE);
  } finally {
    isChecking = false;
  }
}

const cancelSilenceTimers = new WeakMap<object, () => void>();

function finishRequest(config: object | undefined) {
  if (!config) return;
  cancelSilenceTimers.get(config)?.();
  cancelSilenceTimers.delete(config);
}

/** Watches every API request of the client. A request that gets no answer starts the check. */
export function watchServer(client: AxiosInstance) {
  serverUrl = client.defaults.baseURL ?? "";
  client.interceptors.request.use((config) => {
    const startedAt = Date.now();
    const timer = setTimeout(() => void checkServer(startedAt), FIRST_CHECK_AFTER_MILLISECONDS);
    cancelSilenceTimers.set(config, () => clearTimeout(timer));
    return config;
  });
  client.interceptors.response.use(
    (response) => {
      finishRequest(response.config);
      noteAnswer();
      return response;
    },
    (error) => {
      finishRequest(error?.config);
      if (error?.response) noteAnswer();
      else if (error?.config && error.code !== CANCELED_ERROR_CODE) void checkServer(Date.now());
      return Promise.reject(error);
    },
  );
}
