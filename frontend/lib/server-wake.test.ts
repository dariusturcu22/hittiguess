import axios, { AxiosError, type AxiosInstance } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SERVER_URL = "http://server.test";
const SERVER_CHECK_URL = `${SERVER_URL}/actuator/health/liveness`;
const OK_STATUS = 200;
const SERVER_ERROR_STATUS = 500;

type ServerWake = typeof import("./server-wake");
type CheckAnswer = () => Promise<Response>;

const silence: CheckAnswer = () => new Promise(() => {});
const refusal: CheckAnswer = () => Promise.reject(new TypeError("Failed to fetch"));
const answer: CheckAnswer = () => Promise.resolve(new Response("{}"));

let serverWake: ServerWake;
let client: AxiosInstance;
let checkServer: CheckAnswer;
let checkWebsite: CheckAnswer;
let unsubscribe: () => void;

function phase() {
  return serverWake.getServerWakeState().phase;
}

function neverAnswers() {
  client.defaults.adapter = () => new Promise(() => {});
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  serverWake = await import("./server-wake");
  client = axios.create({ baseURL: SERVER_URL });
  serverWake.watchServer(client);
  unsubscribe = serverWake.subscribeToServerWake(() => {});
  checkServer = silence;
  checkWebsite = answer;
  vi.stubGlobal("fetch", vi.fn((url: string) => url === SERVER_CHECK_URL ? checkServer() : checkWebsite()));
});

afterEach(() => {
  unsubscribe();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("server wake", () => {
  it("checks nothing when the server answers fast", async () => {
    client.defaults.adapter = async (config) => ({ data: {}, status: OK_STATUS, statusText: "", headers: {}, config });
    await client.get("/api/users/me");
    await vi.advanceTimersByTimeAsync(10_000);

    expect(phase()).toBe("awake");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("stays quiet for one slow request while the server is up", async () => {
    neverAnswers();
    checkServer = answer;
    void client.post("/api/songs/lookup");
    await vi.advanceTimersByTimeAsync(10_000);

    expect(phase()).toBe("awake");
  });

  it("reports a start after two silent seconds and the end as soon as the server answers", async () => {
    neverAnswers();
    let finishCheck: (response: Response) => void = () => {};
    checkServer = () => new Promise((resolve) => { finishCheck = resolve; });
    void client.get("/api/users/me");

    await vi.advanceTimersByTimeAsync(serverWake.SHOW_AFTER_MILLISECONDS - 1);
    expect(phase()).toBe("awake");
    await vi.advanceTimersByTimeAsync(1);
    expect(serverWake.getServerWakeState()).toMatchObject({ phase: "waking", hadAnswered: false });

    await vi.advanceTimersByTimeAsync(30_000);
    expect(phase()).toBe("waking");
    finishCheck(new Response("{}"));
    await vi.advanceTimersByTimeAsync(0);
    expect(phase()).toBe("ready");
    await vi.advanceTimersByTimeAsync(serverWake.READY_MESSAGE_MILLISECONDS);
    expect(phase()).toBe("awake");
  });

  describe("outage report", () => {
    const report = vi.fn();
    const AFTER_THE_LAST_CHECK_MILLISECONDS = 70_000;

    beforeEach(() => {
      report.mockReset();
      serverWake.onServerOutage(report);
      neverAnswers();
      checkServer = refusal;
    });

    it("reports a server that stays silent once", async () => {
      void client.get("/api/users/me");
      await vi.advanceTimersByTimeAsync(serverWake.OUTAGE_AFTER_MILLISECONDS - 1);
      expect(report).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(serverWake.OUTAGE_AFTER_MILLISECONDS + AFTER_THE_LAST_CHECK_MILLISECONDS);
      expect(report).toHaveBeenCalledOnce();
    });

    it("reports nothing when the server starts late or the visitor lost the connection", async () => {
      void client.get("/api/users/me");
      await vi.advanceTimersByTimeAsync(serverWake.OUTAGE_AFTER_MILLISECONDS / 2);
      checkServer = answer;
      await vi.advanceTimersByTimeAsync(serverWake.OUTAGE_AFTER_MILLISECONDS);
      expect(phase()).toBe("awake");

      checkServer = refusal;
      void client.get("/api/users/me");
      await vi.advanceTimersByTimeAsync(serverWake.SHOW_AFTER_MILLISECONDS);
      checkWebsite = refusal;
      await vi.advanceTimersByTimeAsync(serverWake.OUTAGE_AFTER_MILLISECONDS + AFTER_THE_LAST_CHECK_MILLISECONDS);
      expect(report).not.toHaveBeenCalled();
    });
  });

  it("keeps asking a server that refuses connections", async () => {
    client.defaults.adapter = (config) => Promise.reject(new AxiosError("Network Error", AxiosError.ERR_NETWORK, config));
    checkServer = refusal;
    await client.get("/api/users/me").catch(() => {});
    await vi.advanceTimersByTimeAsync(90_000);
    expect(phase()).toBe("waking");

    checkServer = answer;
    await vi.advanceTimersByTimeAsync(serverWake.RETRY_CHECK_MILLISECONDS);
    expect(phase()).toBe("ready");
  });

  it("counts an error from the server as an answer", async () => {
    client.defaults.adapter = (config) => Promise.reject(new AxiosError("Failed", AxiosError.ERR_BAD_RESPONSE, config, undefined, {
      data: {}, status: SERVER_ERROR_STATUS, statusText: "", headers: {}, config,
    }));
    await client.get("/api/users/me").catch(() => {});
    await vi.advanceTimersByTimeAsync(10_000);

    expect(phase()).toBe("awake");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not blame the server when the website is silent too", async () => {
    neverAnswers();
    checkServer = refusal;
    checkWebsite = refusal;
    void client.get("/api/users/me");
    await vi.advanceTimersByTimeAsync(10_000);

    expect(phase()).toBe("awake");
  });

  it("does nothing while the browser is offline", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    neverAnswers();
    void client.get("/api/users/me");
    await vi.advanceTimersByTimeAsync(10_000);

    expect(fetch).not.toHaveBeenCalled();
  });

  it("remembers that the server answered before", async () => {
    client.defaults.adapter = async (config) => ({ data: {}, status: OK_STATUS, statusText: "", headers: {}, config });
    await client.get("/api/users/me");
    neverAnswers();
    void client.get("/api/groups/1");
    await vi.advanceTimersByTimeAsync(serverWake.SHOW_AFTER_MILLISECONDS);

    expect(serverWake.getServerWakeState()).toMatchObject({ phase: "waking", hadAnswered: true });
  });
});
