import { describe, expect, it } from "vitest";

import { scrubBreadcrumb, scrubTelemetry, sentryOptions } from "@/lib/sentry-options";

describe("error reporting options", () => {
  it("removes email addresses and token values from a payload", () => {
    expect(scrubTelemetry({ message: "player@example.com at /reset-password?token=sample-value" })).toEqual({
      message: "[redacted email] at /reset-password?token=[redacted]",
    });
  });

  it("handles circular references and BigInt values without throwing", () => {
    const payload: Record<string, unknown> = {
      message: "player@example.com token=sample-value",
      count: BigInt(42),
    };
    payload.self = payload;

    const scrubbed = scrubTelemetry(payload);

    expect(scrubbed.message).toBe("[redacted email] token=[redacted]");
    expect(scrubbed.count).toBe(BigInt(42));
    expect(scrubbed.self).toBe(scrubbed);
  });

  it.each(["ui.click", "ui.input", "console"])("drops %s breadcrumbs", (category) => {
    expect(scrubBreadcrumb({ category, message: "what a player typed" })).toBeNull();
  });

  it("keeps navigation breadcrumbs", () => {
    expect(scrubBreadcrumb({ category: "navigation", data: { to: "/playlists" } })).not.toBeNull();
  });

  it("collects no user, cookie, header, body or variable data and no traces", () => {
    const options = sentryOptions("https://public@example.test/1");

    expect(options.dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      stackFrameVariables: false,
    });
    expect(options.tracesSampleRate).toBe(0);
  });
});
