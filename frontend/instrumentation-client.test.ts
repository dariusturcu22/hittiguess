import { afterEach, describe, expect, it, vi } from "vitest";

const initialise = vi.fn();

vi.mock("@sentry/nextjs", () => ({
  init: initialise,
  addBreadcrumb: vi.fn(),
}));

type Scrubber = (payload: { url: string }) => { url: string };

describe("browser error reporting", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    initialise.mockReset();
  });

  it.each(["beforeSend", "beforeBreadcrumb", "beforeSendSpan"])("removes token values in %s", async (hookName) => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://public@example.test/1");

    await import("./instrumentation-client");

    const [options] = initialise.mock.lastCall as [Record<string, Scrubber>];
    expect(options[hookName]({ url: "/reset-password?token=sample-value" })).toEqual({
      url: "/reset-password?token=[redacted]",
    });
  });
});
