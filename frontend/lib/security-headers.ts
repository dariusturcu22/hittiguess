export const DEFAULT_API_URL = "http://localhost:8080";

const HSTS_MAX_AGE_SECONDS = 63_072_000;
const REFERRER_POLICY = "strict-origin-when-cross-origin";
// Voice chat needs the microphone. Tab audio capture uses display-capture, which stays at its default.
const PERMISSIONS_POLICY = "microphone=(self), camera=(), geolocation=()";
const CROSS_ORIGIN_OPENER_POLICY = "same-origin-allow-popups";

export interface StaticSecurityHeader {
  key: string;
  value: string;
}

export interface ContentSecurityPolicyOptions {
  nonce: string;
  isDevelopment: boolean;
  apiUrl: string;
  sentryDsn?: string;
}

export function createScriptNonce(): string {
  return Buffer.from(crypto.randomUUID()).toString("base64");
}

export function sentryIngestOrigin(sentryDsn?: string): string | undefined {
  if (!sentryDsn) {
    return undefined;
  }
  try {
    return new URL(sentryDsn).origin;
  } catch {
    return undefined;
  }
}

export function buildContentSecurityPolicy(options: ContentSecurityPolicyOptions): string {
  const apiUrl = new URL(options.apiUrl);
  const apiWebSocketUrl = new URL(apiUrl);
  apiWebSocketUrl.protocol = apiUrl.protocol === "https:" ? "wss:" : "ws:";
  const sentryOrigin = sentryIngestOrigin(options.sentryDsn);
  const scriptSources = [
    "'self'",
    `'nonce-${options.nonce}'`,
    "'strict-dynamic'",
    // The noise filter compiles WebAssembly, which needs wasm-unsafe-eval.
    "'wasm-unsafe-eval'",
    // React uses eval in development only, to rebuild call stacks for its debugging tools.
    ...(options.isDevelopment ? ["'unsafe-eval'"] : []),
  ];
  const connectSources = [
    "'self'",
    apiUrl.origin,
    apiWebSocketUrl.origin,
    ...(sentryOrigin === undefined ? [] : [sentryOrigin]),
  ];

  return [
    "default-src 'self'",
    `script-src ${scriptSources.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${apiUrl.origin} https://i.ytimg.com https://*.googleusercontent.com`,
    `connect-src ${connectSources.join(" ")}`,
    "font-src 'self'",
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

export function buildStaticSecurityHeaders(isProduction: boolean): StaticSecurityHeader[] {
  return [
    { key: "Referrer-Policy", value: REFERRER_POLICY },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
    { key: "Cross-Origin-Opener-Policy", value: CROSS_ORIGIN_OPENER_POLICY },
    ...(isProduction
      ? [{ key: "Strict-Transport-Security", value: `max-age=${HSTS_MAX_AGE_SECONDS}` }]
      : []),
  ];
}
