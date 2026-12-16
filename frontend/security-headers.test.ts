import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import nextConfig from "./next.config";
import proxy from "./proxy";
import {
  buildContentSecurityPolicy,
  buildStaticSecurityHeaders,
  createScriptNonce,
} from "./lib/security-headers";

const API_URL = "https://api.hittiguess.com";
const SENTRY_DSN = "https://public-key@o1.ingest.sentry.io/1";

function requestFor(pathname: string): NextRequest {
  return new NextRequest(new Request(`https://www.hittiguess.com${pathname}`));
}

function scriptSourceDirective(contentSecurityPolicy: string): string {
  const directive = contentSecurityPolicy
    .split("; ")
    .find((candidate) => candidate.startsWith("script-src "));
  return directive ?? "";
}

describe("frontend security headers", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("builds the production script policy with a nonce and no unsafe-inline", () => {
    const contentSecurityPolicy = buildContentSecurityPolicy({
      nonce: "test-nonce",
      isDevelopment: false,
      apiUrl: API_URL,
      sentryDsn: SENTRY_DSN,
    });

    expect(contentSecurityPolicy).toBe([
      "default-src 'self'",
      "script-src 'self' 'nonce-test-nonce' 'strict-dynamic' 'wasm-unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      `img-src 'self' data: blob: ${API_URL} https://i.ytimg.com https://*.googleusercontent.com`,
      `connect-src 'self' ${API_URL} wss://api.hittiguess.com https://o1.ingest.sentry.io`,
      "font-src 'self'",
      "media-src 'self' blob:",
      "worker-src 'self' blob:",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "));
    expect(scriptSourceDirective(contentSecurityPolicy)).not.toContain("'unsafe-inline'");
    expect(scriptSourceDirective(contentSecurityPolicy)).not.toContain("'unsafe-eval'");
    expect(scriptSourceDirective(contentSecurityPolicy)).toContain("'wasm-unsafe-eval'");
  });

  it("allows eval only in development", () => {
    const contentSecurityPolicy = buildContentSecurityPolicy({
      nonce: "test-nonce",
      isDevelopment: true,
      apiUrl: "http://localhost:8080",
    });

    expect(scriptSourceDirective(contentSecurityPolicy)).toContain("'unsafe-eval'");
    expect(contentSecurityPolicy).toContain(
      "connect-src 'self' http://localhost:8080 ws://localhost:8080",
    );
  });

  it("ignores a malformed Sentry DSN in connect-src", () => {
    const contentSecurityPolicy = buildContentSecurityPolicy({
      nonce: "test-nonce",
      isDevelopment: false,
      apiUrl: API_URL,
      sentryDsn: "not a url",
    });

    expect(contentSecurityPolicy).toContain(
      `connect-src 'self' ${API_URL} wss://api.hittiguess.com;`,
    );
  });

  it("creates a unique base64 nonce for each request", () => {
    const firstNonce = createScriptNonce();
    const secondNonce = createScriptNonce();

    expect(firstNonce).not.toBe(secondNonce);
    expect(firstNonce).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
    expect(firstNonce.length).toBeGreaterThanOrEqual(20);
  });

  it("returns the exact static security header values without HSTS outside production", () => {
    expect(buildStaticSecurityHeaders(false)).toEqual([
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
    ]);
  });

  it("returns the exact static security header values with HSTS in production", () => {
    expect(buildStaticSecurityHeaders(true)).toEqual([
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
      { key: "Strict-Transport-Security", value: "max-age=63072000" },
    ]);
  });

  it("configures the Next.js response headers for development", async () => {
    const configuredHeaders = await nextConfig.headers?.();

    expect(configuredHeaders).toEqual([{
      source: "/(.*)",
      headers: buildStaticSecurityHeaders(false),
    }]);
  });

  it("configures the Next.js response headers with HSTS for production builds", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.resetModules();
    const productionConfig = (await import("./next.config")).default;

    const configuredHeaders = await productionConfig.headers?.();

    expect(configuredHeaders).toEqual([{
      source: "/(.*)",
      headers: buildStaticSecurityHeaders(true),
    }]);
  });

  it("sets a fresh Content-Security-Policy response header through the proxy", () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", API_URL);
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", SENTRY_DSN);

    const firstResponse = proxy(requestFor("/login"));
    const secondResponse = proxy(requestFor("/login"));
    const firstPolicy = firstResponse.headers.get("content-security-policy") ?? "";
    const secondPolicy = secondResponse.headers.get("content-security-policy") ?? "";

    expect(firstPolicy).toContain(`connect-src 'self' ${API_URL} wss://api.hittiguess.com https://o1.ingest.sentry.io`);
    expect(scriptSourceDirective(firstPolicy)).toMatch(/'nonce-[A-Za-z0-9+/]+={0,2}'/);
    expect(scriptSourceDirective(firstPolicy)).not.toContain("'unsafe-inline'");
    expect(scriptSourceDirective(firstPolicy)).toContain("'wasm-unsafe-eval'");
    expect(firstPolicy).not.toBe(secondPolicy);
  });

  it("keeps the Content-Security-Policy response header on redirects", () => {
    const response = proxy(requestFor("/playlists"));

    expect(response.headers.get("location")).toBe("https://www.hittiguess.com/login");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'self'");
  });
});
