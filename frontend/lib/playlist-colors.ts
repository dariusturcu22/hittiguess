export const PLAYLIST_COLOR_PRESETS = ["cba6f7", "fab387", "a6e3a1", "89b4fa", "f5c2e7", "f9e2af"] as const;

export const DEFAULT_PLAYLIST_COLOR = PLAYLIST_COLOR_PRESETS[0];

const HEX_COLOR_PATTERN = /^[0-9a-f]{6}$/;

// Title colors need a darker foreground on light cards to keep readable contrast.
const LIGHT_TITLE_COLORS: Record<string, string> = {
  cba6f7: "8839ef",
  fab387: "c2410c",
  a6e3a1: "15803d",
  "89b4fa": "1d4ed8",
  f5c2e7: "be185d",
  f9e2af: "a16207",
};

function normalizeColor(color: string | null | undefined): string {
  const candidate = (color ?? DEFAULT_PLAYLIST_COLOR).replace(/^#/, "").toLowerCase();
  return HEX_COLOR_PATTERN.test(candidate) ? candidate : DEFAULT_PLAYLIST_COLOR;
}

export function playlistTitleColor(color: string | null | undefined): string {
  const normalized = normalizeColor(color);
  if (normalized in LIGHT_TITLE_COLORS) {
    return `var(--playlist-title-${normalized}, #${normalized})`;
  }
  return `#${normalized}`;
}

export function playlistColorHex(color: string | null | undefined): string {
  return `#${normalizeColor(color)}`;
}
