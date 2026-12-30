import { NextRequest, NextResponse } from "next/server";

import { PLAY_ROUTE } from "./lib/app-routes";
import {
  buildContentSecurityPolicy,
  DEFAULT_API_URL,
  createScriptNonce,
} from "./lib/security-headers";
import { SESSION_HINT_COOKIE } from "./lib/session-hint";

const PUBLIC_ROUTES = [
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
];

// Invite links carry their own context and render a logged-out state with a
// login prompt, so they stay reachable without a session.
const PUBLIC_JOIN_PREFIXES = ["/playlists/join/", "/groups/join/"];

// A phone can lose its cookies when it closes the browser. A guest still holds the seat in browser storage, which only
// the page can read. The page restores the guest, or sends a visitor without a seat to /login.
const GUEST_SEAT_PATH = /^\/(groups|sessions)\/\d+(\/|$)/;

// Crawlers and browsers fetch these without a session.
const PUBLIC_METADATA_FILES = ["/robots.txt", "/sitemap.xml", "/manifest.webmanifest", "/icon.svg"];
const SHARE_IMAGE_PATH = /^\/(opengraph|twitter)-image(-\w+)?$/;

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const nonce = createScriptNonce();
  const contentSecurityPolicy = buildContentSecurityPolicy({
    nonce,
    isDevelopment: process.env.NODE_ENV === "development",
    apiUrl: process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_API_URL,
    sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", contentSecurityPolicy);

  const continueWithNonce = () => {
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    response.headers.set("Content-Security-Policy", contentSecurityPolicy);
    return response;
  };
  const redirect = (url: URL) => {
    const response = NextResponse.redirect(url);
    response.headers.set("Content-Security-Policy", contentSecurityPolicy);
    return response;
  };

  // The hint cookie can outlive the session; the Play page then sends the
  // visitor to /login, so routing here only saves the landing render.
  if (pathname === "/" && request.cookies.has(SESSION_HINT_COOKIE)) {
    return redirect(new URL(PLAY_ROUTE, request.url));
  }

  const isPublic =
    pathname === "/" ||
    PUBLIC_METADATA_FILES.includes(pathname) ||
    SHARE_IMAGE_PATH.test(pathname) ||
    PUBLIC_ROUTES.some((route) => pathname.startsWith(route)) ||
    GUEST_SEAT_PATH.test(pathname) ||
    PUBLIC_JOIN_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  if (isPublic) {
    return continueWithNonce();
  }

  // refresh_token itself is scoped to /auth on the backend, so this
  // route-matching middleware never sees it directly; session_hint mirrors
  // its lifetime at Path=/ purely as a signal the middleware can read. The
  // actual API calls still authenticate off access_token/refresh_token.
  const hasActiveSession = request.cookies.has(SESSION_HINT_COOKIE);
  if (!hasActiveSession) {
    return redirect(new URL("/login", request.url));
  }

  return continueWithNonce();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|pictures/|tutorial/|.*\\.png$).*)"],
};
