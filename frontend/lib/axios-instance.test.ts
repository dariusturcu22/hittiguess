import { afterEach, describe, expect, it, vi } from "vitest";
import axios, { type AxiosAdapter, type InternalAxiosRequestConfig } from "axios";
import { AXIOS_INSTANCE, refreshLoginOnce } from "./axios-instance";
import { readGuestRestoreToken, saveGuestRestoreToken } from "./guest-restore";
import { saveGuestSessionResults } from "./guest-results";

const FORBIDDEN_STATUS = 403;
const UNAUTHORIZED_STATUS = 401;
const BUSY_STATUS = 429;
const NOT_FOUND_STATUS = 404;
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
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/");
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

describe("guest restore on unauthorized", () => {
  const originalAdapter = AXIOS_INSTANCE.defaults.adapter;

  afterEach(() => {
    AXIOS_INSTANCE.defaults.adapter = originalAdapter;
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/");
    vi.restoreAllMocks();
  });

  it("does not restore a guest when a real user's session can be refreshed", async () => {
    saveGuestRestoreToken("guest-token");
    const post = vi.spyOn(axios, "post").mockResolvedValue({ status: OK_STATUS });
    let attempts = 0;
    AXIOS_INSTANCE.defaults.adapter = (config) => {
      attempts += 1;
      if (attempts === 1) return respond(config, UNAUTHORIZED_STATUS, { message: "Expired" });
      return respond(config, OK_STATUS, { ok: true });
    };

    const response = await AXIOS_INSTANCE.get("/api/sessions/9");

    expect(post).toHaveBeenCalledWith(
      expect.stringContaining("/auth/refresh"),
      {},
      { withCredentials: true },
    );
    expect(post).not.toHaveBeenCalledWith(
      expect.stringContaining("/api/guest/restore"),
      expect.anything(),
      expect.anything(),
    );
    expect(response.data).toEqual({ ok: true });
    expect(readGuestRestoreToken()).toBe("guest-token");
  });

  it("restores the guest session and retries the request when no real user is signed in", async () => {
    saveGuestRestoreToken("guest-token");
    const post = vi.spyOn(axios, "post").mockImplementation((url) => {
      if (String(url).includes("/auth/refresh")) {
        return Promise.reject(Object.assign(new Error("No refresh token"), { isAxiosError: true, response: { status: UNAUTHORIZED_STATUS } }));
      }
      return Promise.resolve({ data: { restoreToken: "new-token", groupId: 7 } });
    });
    let attempts = 0;
    AXIOS_INSTANCE.defaults.adapter = (config) => {
      attempts += 1;
      if (attempts === 1) return respond(config, UNAUTHORIZED_STATUS, { message: "Expired" });
      return respond(config, OK_STATUS, { restored: true });
    };

    const response = await AXIOS_INSTANCE.get("/api/sessions/9");

    expect(post).toHaveBeenCalledWith(
      expect.stringContaining("/api/guest/restore"),
      { restoreToken: "guest-token" },
      { withCredentials: true },
    );
    expect(response.data).toEqual({ restored: true });
    expect(readGuestRestoreToken()).toBe("new-token");
  });

  it("does not restore a guest when the refresh fails for a non-auth reason", async () => {
    saveGuestRestoreToken("guest-token");
    const post = vi.spyOn(axios, "post").mockRejectedValue(
      Object.assign(new Error("Server error"), { isAxiosError: true, response: { status: 500 } }),
    );
    AXIOS_INSTANCE.defaults.adapter = (config) =>
      respond(config, UNAUTHORIZED_STATUS, { message: "Expired" });

    await expect(AXIOS_INSTANCE.get("/api/sessions/9")).rejects.toThrow("Server error");
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).not.toHaveBeenCalledWith(
      expect.stringContaining("/api/guest/restore"),
      expect.anything(),
      expect.anything(),
    );
    expect(readGuestRestoreToken()).toBe("guest-token");
  });

  it("clears a gone guest token and rejects when neither session can be restored", async () => {
    saveGuestRestoreToken("gone-token");
    const post = vi.spyOn(axios, "post").mockImplementation((url) => Promise.reject(Object.assign(new Error("Rejected"), {
      isAxiosError: true,
      response: { status: String(url).includes("/guest/restore") ? NOT_FOUND_STATUS : UNAUTHORIZED_STATUS },
    })));
    AXIOS_INSTANCE.defaults.adapter = (config) =>
      respond(config, UNAUTHORIZED_STATUS, { message: "Expired" });

    await expect(AXIOS_INSTANCE.get("/api/groups/active")).rejects.toThrow();
    expect(readGuestRestoreToken()).toBeNull();
    expect(post).toHaveBeenCalledWith(
      expect.stringContaining("/auth/refresh"),
      {},
      { withCredentials: true },
    );
    expect(post).toHaveBeenCalledWith(
      expect.stringContaining("/api/guest/restore"),
      { restoreToken: "gone-token" },
      { withCredentials: true },
    );
  });

  it("does not redirect to login on 401 when viewing saved guest results", async () => {
    saveGuestSessionResults(42, { groupId: 7, cardCountRanking: [], mostArtistsGuessed: [], mostTitlesGuessed: [] });
    window.history.replaceState({}, "", "/sessions/42/results");
    vi.spyOn(axios, "post").mockRejectedValue(
      Object.assign(new Error("No session"), { isAxiosError: true, response: { status: UNAUTHORIZED_STATUS } }),
    );
    AXIOS_INSTANCE.defaults.adapter = (config) =>
      respond(config, UNAUTHORIZED_STATUS, { message: "Expired" });

    await expect(AXIOS_INSTANCE.get("/api/users/me")).rejects.toThrow();
    expect(window.location.pathname).toBe("/sessions/42/results");
  });

  it("does not redirect to login on 401 while transitioning from session page with saved guest results", async () => {
    saveGuestSessionResults(42, { groupId: 7, cardCountRanking: [], mostArtistsGuessed: [], mostTitlesGuessed: [] });
    window.history.replaceState({}, "", "/sessions/42");
    vi.spyOn(axios, "post").mockRejectedValue(
      Object.assign(new Error("No session"), { isAxiosError: true, response: { status: UNAUTHORIZED_STATUS } }),
    );
    AXIOS_INSTANCE.defaults.adapter = (config) =>
      respond(config, UNAUTHORIZED_STATUS, { message: "Expired" });

    await expect(AXIOS_INSTANCE.get("/api/sessions/42")).rejects.toThrow();
    expect(window.location.pathname).toBe("/sessions/42");
  });
});

describe("a session that cannot be renewed", () => {
  const originalAdapter = AXIOS_INSTANCE.defaults.adapter;

  afterEach(() => {
    AXIOS_INSTANCE.defaults.adapter = originalAdapter;
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function loseSession() {
    const replace = vi.fn();
    vi.stubGlobal("location", { pathname: "/playlists", replace });
    const requestedPaths: string[] = [];
    vi.spyOn(axios, "post").mockImplementation((url) => Promise.reject(Object.assign(new Error("Rejected"), {
      isAxiosError: true,
      response: { status: String(url).includes("/guest/restore") ? NOT_FOUND_STATUS : UNAUTHORIZED_STATUS },
    })));
    AXIOS_INSTANCE.defaults.adapter = (config) => {
      requestedPaths.push(config.url ?? "");
      return respond(config, config.url === "/auth/logout" ? OK_STATUS : UNAUTHORIZED_STATUS, {});
    };
    await expect(AXIOS_INSTANCE.get("/api/users/me")).rejects.toThrow();
    return { replace, requestedPaths };
  }

  it("clears the session cookies before showing the sign-in page", async () => {
    const { replace, requestedPaths } = await loseSession();

    expect(requestedPaths).toContain("/auth/logout");
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("returns a guest to the landing page", async () => {
    saveGuestRestoreToken("expired-guest");

    const { replace } = await loseSession();

    expect(replace).toHaveBeenCalledWith("/");
    expect(readGuestRestoreToken()).toBeNull();
  });

  it("still returns a guest to the landing page after the restore token is gone", async () => {
    saveGuestRestoreToken("expired-guest");
    window.localStorage.clear();

    const { replace } = await loseSession();

    expect(replace).toHaveBeenCalledWith("/");
  });

  it("keeps the guest seat when the restore fails for another reason than a gone seat", async () => {
    saveGuestRestoreToken("guest-token");
    vi.spyOn(axios, "post").mockImplementation((url) => {
      const status = String(url).includes("/auth/refresh") ? UNAUTHORIZED_STATUS : BUSY_STATUS;
      return Promise.reject(Object.assign(new Error("Refused"), { isAxiosError: true, response: { status } }));
    });
    AXIOS_INSTANCE.defaults.adapter = (config) => respond(config, UNAUTHORIZED_STATUS, { message: "Expired" });

    await expect(AXIOS_INSTANCE.get("/api/users/me")).rejects.toThrow();

    expect(readGuestRestoreToken()).toBe("guest-token");
  });
});
