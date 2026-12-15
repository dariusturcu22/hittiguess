import { afterEach, describe, expect, it, vi } from "vitest";
import axios, { type AxiosAdapter, type InternalAxiosRequestConfig } from "axios";
import { AXIOS_INSTANCE, refreshLoginOnce } from "./axios-instance";

const FORBIDDEN_STATUS = 403;
const UNAUTHORIZED_STATUS = 401;
const OK_STATUS = 200;
const STALE_TOKEN = "stale-token";
const CURRENT_TOKEN = "current-token";

function setCsrfCookie(token: string) {
  document.cookie = `XSRF-TOKEN=${token}; path=/`;
}

function respond(config: InternalAxiosRequestConfig, status: number, data: unknown) {
  const response = { data, status, statusText: "", headers: {}, config };
  if (status >= 400) {
    return Promise.reject(Object.assign(new Error("Request failed"), { config, response, isAxiosError: true }));
  }
  return Promise.resolve(response);
}

describe("AXIOS_INSTANCE CSRF handling", () => {
  const originalAdapter = AXIOS_INSTANCE.defaults.adapter;

  afterEach(() => {
    AXIOS_INSTANCE.defaults.adapter = originalAdapter;
  });

  it("retries a mutation once with the current token after a CSRF rejection", async () => {
    setCsrfCookie(STALE_TOKEN);
    const sentTokens: unknown[] = [];
    const adapter: AxiosAdapter = (config) => {
      sentTokens.push(config.headers["X-XSRF-TOKEN"]);
      if (sentTokens.length === 1) {
        setCsrfCookie(CURRENT_TOKEN);
        return respond(config, FORBIDDEN_STATUS, { message: "Invalid CSRF Token 'stale-token' was found on the request" });
      }
      return respond(config, OK_STATUS, { saved: true });
    };
    AXIOS_INSTANCE.defaults.adapter = adapter;

    const response = await AXIOS_INSTANCE.post("/api/groups/4/audio-capability", { canShareAudio: false });

    expect(response.data).toEqual({ saved: true });
    expect(sentTokens).toEqual([STALE_TOKEN, CURRENT_TOKEN]);
  });

  it("does not retry a forbidden response that is not a CSRF rejection", async () => {
    setCsrfCookie(CURRENT_TOKEN);
    let attempts = 0;
    AXIOS_INSTANCE.defaults.adapter = (config) => {
      attempts += 1;
      return respond(config, FORBIDDEN_STATUS, { message: "Only the group admin can do that" });
    };

    await expect(AXIOS_INSTANCE.post("/api/groups/4/settings", {})).rejects.toThrow();
    expect(attempts).toBe(1);
  });
});

describe("refreshLoginOnce", () => {
  const originalAdapter = AXIOS_INSTANCE.defaults.adapter;

  afterEach(() => {
    AXIOS_INSTANCE.defaults.adapter = originalAdapter;
    vi.restoreAllMocks();
  });

  it("sends one refresh request for callers that ask at the same time", async () => {
    let finishRefresh: () => void = () => {};
    const post = vi.spyOn(axios, "post").mockReturnValue(new Promise((resolve) => { finishRefresh = () => resolve({ status: OK_STATUS }); }));

    const callers = [refreshLoginOnce(), refreshLoginOnce(), refreshLoginOnce()];
    finishRefresh();
    await Promise.all(callers);

    expect(post).toHaveBeenCalledTimes(1);
  });

  it("sends a new refresh request after the previous one finished", async () => {
    const post = vi.spyOn(axios, "post").mockResolvedValue({ status: OK_STATUS });

    await refreshLoginOnce();
    await refreshLoginOnce();

    expect(post).toHaveBeenCalledTimes(2);
  });

  it("shares one refresh between parallel requests that were rejected as unauthorized", async () => {
    const post = vi.spyOn(axios, "post").mockResolvedValue({ status: OK_STATUS });
    const retriedUrls = new Set<string>();
    AXIOS_INSTANCE.defaults.adapter = (config) => {
      const url = String(config.url);
      if (!retriedUrls.has(url)) {
        retriedUrls.add(url);
        return respond(config, UNAUTHORIZED_STATUS, { message: "Expired" });
      }
      return respond(config, OK_STATUS, { url });
    };

    const responses = await Promise.all([AXIOS_INSTANCE.get("/api/groups/active"), AXIOS_INSTANCE.get("/api/users/me")]);

    expect(responses.map((response) => response.data)).toEqual([{ url: "/api/groups/active" }, { url: "/api/users/me" }]);
    expect(post).toHaveBeenCalledTimes(1);
  });
});
