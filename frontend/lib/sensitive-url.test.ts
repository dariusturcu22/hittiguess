import { afterEach, describe, expect, it } from "vitest";

import { redactTokens, takeLinkToken } from "./sensitive-url";

describe("takeLinkToken", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("reads a fragment token and removes it from the address", () => {
    window.history.replaceState(null, "", "/reset-password#token=sample-value");

    expect(takeLinkToken()).toBe("sample-value");
    expect(window.location.href).not.toContain("sample-value");
  });

  it("reads a query token and keeps the other parameters", () => {
    window.history.replaceState(null, "", "/verify-email?token=sample-value&lang=en");

    expect(takeLinkToken()).toBe("sample-value");
    expect(window.location.search).toBe("?lang=en");
  });

  it("returns an empty value for a link without a token", () => {
    window.history.replaceState(null, "", "/verify-email");

    expect(takeLinkToken()).toBe("");
  });
});

describe("redactTokens", () => {
  it("removes token values from every string of a payload", () => {
    const payload = {
      request: { url: "https://example.test/reset-password?token=first-value&lang=en" },
      breadcrumbs: [
        { data: { from: "/login#twoFactorPendingToken=second-value", to: "/verify-email#token=third-value" } },
      ],
      timestamp: 1,
    };

    const redacted = redactTokens(payload);

    expect(redacted.request.url).toBe("https://example.test/reset-password?token=[redacted]&lang=en");
    expect(redacted.breadcrumbs).toEqual([
      { data: { from: "/login#twoFactorPendingToken=[redacted]", to: "/verify-email#token=[redacted]" } },
    ]);
    expect(redacted.timestamp).toBe(1);
    expect(payload.request.url).toContain("first-value");
  });

  it("handles a payload that refers to itself", () => {
    const payload: { url: string; self?: unknown } = { url: "/verify-email?token=sample-value" };
    payload.self = payload;

    const redacted = redactTokens(payload);

    expect(redacted.url).toBe("/verify-email?token=[redacted]");
    expect(redacted.self).toBe(redacted);
  });
});
