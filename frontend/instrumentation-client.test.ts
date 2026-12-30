import { afterEach, describe, expect, it, vi } from "vitest";

const initialise = vi.fn();
const captureMessage = vi.fn();
const reporter = vi.hoisted(() => ({ reportOutage: () => {} }));

vi.mock("@sentry/nextjs", () => ({
  init: initialise,
  addBreadcrumb: vi.fn(),
  captureMessage,
}));
vi.mock("@/lib/server-wake", () => ({
  onServerOutage: (report: () => void) => { reporter.reportOutage = report; },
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

  it("sends an outage as one issue for each day", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://public@example.test/1");
    vi.useFakeTimers({ now: new Date("2026-12-31T20:00:00Z") });

    await import("./instrumentation-client");
    reporter.reportOutage();
    vi.useRealTimers();

    expect(captureMessage).toHaveBeenCalledWith("The server does not answer", {
      level: "fatal", fingerprint: ["The server does not answer", "2026-12-31"],
    });
  });
});
