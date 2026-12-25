import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/local", () => ({ default: () => ({ variable: "" }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("./globals.css", () => ({}));
vi.mock("./providers", () => ({ Providers: () => null }));

describe("root layout", () => {
  it("asks browsers not to translate the pages", async () => {
    const { metadata } = await import("./layout");

    expect(metadata.other).toEqual({ google: "notranslate" });
  });
});
