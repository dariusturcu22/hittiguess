import { describe, expect, it } from "vitest";

import { playlistColorHex, playlistTitleColor } from "./playlist-colors";

describe("playlist colors", () => {
  it("maps saved preset colors to theme-aware title variables", () => {
    expect(playlistTitleColor("cba6f7")).toBe("var(--playlist-title-cba6f7, #cba6f7)");
    expect(playlistTitleColor("#FAB387")).toBe("var(--playlist-title-fab387, #fab387)");
  });

  it("keeps the raw hex for tile backgrounds", () => {
    expect(playlistColorHex("89b4fa")).toBe("#89b4fa");
    expect(playlistColorHex("#A6E3A1")).toBe("#a6e3a1");
  });

  it("falls back to the default color for missing or invalid values", () => {
    expect(playlistTitleColor(undefined)).toBe("var(--playlist-title-cba6f7, #cba6f7)");
    expect(playlistTitleColor("not-a-color")).toBe("var(--playlist-title-cba6f7, #cba6f7)");
    expect(playlistColorHex("url(javascript:alert(1))")).toBe("#cba6f7");
  });

  it("returns a literal hex for colors outside the preset list", () => {
    expect(playlistTitleColor("123456")).toBe("#123456");
  });
});
