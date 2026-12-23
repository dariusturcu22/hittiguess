import path from "node:path";
import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

import { buildStaticSecurityHeaders } from "./lib/security-headers";

// The dev server rejects non-localhost origins on dev-only assets, which
// leaves a LAN-loaded page with no client JavaScript at all. Derive the
// extra origin from the API URL so a LAN playtest needs no manual edit here.
function lanDevOrigin(): string | undefined {
  const apiHostname = new URL(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080").hostname;
  return apiHostname === "localhost" || apiHostname === "127.0.0.1" ? undefined : apiHostname;
}

const extraDevOrigin = lanDevOrigin();
const isProduction = process.env.NODE_ENV === "production";
const staticSecurityHeaders = buildStaticSecurityHeaders(isProduction);

// Vercel sets the commit of the deployment, which names the release in error reports.
const sentryRelease = process.env.VERCEL_GIT_COMMIT_SHA ?? "";

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_SENTRY_RELEASE: sentryRelease },
  poweredByHeader: false,
  allowedDevOrigins: extraDevOrigin === undefined ? [] : [extraDevOrigin],
  outputFileTracingRoot: path.join(__dirname, ".."),
  outputFileTracingIncludes: {
    "/privacy": ["../docs/legal/privacy-policy.md"],
    "/terms": ["../docs/legal/terms-of-service.md"],
    "/legal": ["../docs/legal/privacy-policy.md", "../docs/legal/terms-of-service.md"],
  },
  async headers() {
    return [{
      source: "/(.*)",
      headers: staticSecurityHeaders,
    }];
  },
};

// Source maps are built and uploaded only where an upload token is set, and are removed from
// the deployed output afterwards.
export default process.env.SENTRY_AUTH_TOKEN
  ? withSentryConfig(nextConfig, {
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      authToken: process.env.SENTRY_AUTH_TOKEN,
      release: { name: sentryRelease || undefined },
      sourcemaps: { deleteSourcemapsAfterUpload: true },
      telemetry: false,
    })
  : nextConfig;
