import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import proxy, { config } from "./proxy";

const PUBLIC_ROUTES_WITHOUT_A_SESSION = [
  "/",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/oauth2/redirect",
  "/privacy",
  "/terms",
  "/copyright",
  "/credits",
  "/about",
  "/contact",
  "/legal",
  "/join",
  "/playlists/join/abc123",
  "/groups/join/abc123",
  "/groups/12",
  "/sessions/34",
  "/sessions/34/results",
  "/sessions/34/tv",
  "/robots.txt",
  "/sitemap.xml",
  "/manifest.webmanifest",
  "/icon.svg",
  "/opengraph-image",
  "/twitter-image",
];

const PROTECTED_ROUTES = ["/play", "/playlists", "/sessions/abc", "/settings"];

function requestFor(pathname: string, cookieHeader?: string): NextRequest {
  return new NextRequest(new Request(`http://localhost:3000${pathname}`, {
    headers: cookieHeader ? { cookie: cookieHeader } : undefined,
  }));
}

describe("proxy middleware", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(PUBLIC_ROUTES_WITHOUT_A_SESSION)(
    "lets a logged-out request through to %s",
    (pathname) => {
      const response = proxy(requestFor(pathname));
      expect(response.status).not.toBe(307);
      expect(response.headers.get("location")).toBeNull();
    },
  );

  it.each(PROTECTED_ROUTES)("redirects a logged-out request to %s to /login", (pathname) => {
    const response = proxy(requestFor(pathname));

    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
  });

  it.each(PROTECTED_ROUTES)("lets a request with a session through to %s", (pathname) => {
    const response = proxy(requestFor(pathname, "session_hint=1"));

    expect(response.headers.get("location")).toBeNull();
  });

  it("sends a visitor with a session from the landing page to the Play page", () => {
    const response = proxy(requestFor("/", "session_hint=1"));

    expect(response.headers.get("location")).toBe("http://localhost:3000/play");
  });

  it.each(["/login", "/register", ...PROTECTED_ROUTES])(
    "never redirects %s to a closed-beta screen, even with the retired gate variables set",
    (pathname) => {
      vi.stubEnv("NEXT_PUBLIC_CLOSED_BETA", "true");
      vi.stubEnv("BETA_ACCESS_PASSWORD", "retired-tester-code");

      const location = proxy(requestFor(pathname)).headers.get("location");

      expect(location ?? "").not.toContain("closed-beta");
    },
  );

  it("leaves the tutorial open to visitors without a session", () => {
    const [matcher] = config.matcher;
    const isHandled = (pathname: string) => new RegExp(`^${matcher}$`).test(pathname);

    expect(isHandled("/tutorial/how-to-play.mp4")).toBe(false);
    expect(isHandled("/tutorial/how-to-play.vtt")).toBe(false);
  });

  it("leaves the ready-made pictures open to guests without a session", () => {
    const [matcher] = config.matcher;
    const isHandled = (pathname: string) => new RegExp(`^${matcher}$`).test(pathname);

    expect(isHandled("/pictures/fox.svg")).toBe(false);
    expect(isHandled("/playlists")).toBe(true);
  });
});
