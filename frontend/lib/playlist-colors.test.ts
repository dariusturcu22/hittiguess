import { describe, expect, it } from "vitest";

import { PLAYLIST_COLOR_NAMES, PLAYLIST_COLOR_PRESETS, playlistColorHex, playlistTitleColor } from "./playlist-colors";

describe("playlist colors", () => {
  it("maps saved preset colors to theme-aware title variables", () => {
    expect(playlistTitleColor("cba6f7")).toBe("var(--playlist-title-cba6f7, #cba6f7)");
    expect(playlistTitleColor("#FAB387")).toBe("var(--playlist-title-fab387, #fab387)");
    expect(playlistTitleColor("94e2d5")).toBe("var(--playlist-title-94e2d5, #94e2d5)");
    expect(playlistTitleColor("e78284")).toBe("var(--playlist-title-e78284, #e78284)");
  });

  it("offers eight named presets in palette order", () => {
    expect(PLAYLIST_COLOR_PRESETS).toHaveLength(8);
    expect(PLAYLIST_COLOR_PRESETS.map((preset) => PLAYLIST_COLOR_NAMES[preset])).toEqual([
      "Mauve",
      "Peach",
      "Pink",
      "Green",
      "Blue",
      "Yellow",
      "Teal",
      "Red",
    ]);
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
