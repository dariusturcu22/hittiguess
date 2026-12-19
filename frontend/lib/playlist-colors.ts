export const PLAYLIST_COLOR_PRESETS = [
  "cba6f7",
  "fab387",
  "f5c2e7",
  "a6e3a1",
  "89b4fa",
  "f9e2af",
  "94e2d5",
  "e78284",
] as const;

export const PLAYLIST_COLOR_NAMES: Record<(typeof PLAYLIST_COLOR_PRESETS)[number], string> = {
  cba6f7: "Mauve",
  fab387: "Peach",
  f5c2e7: "Pink",
  a6e3a1: "Green",
  "89b4fa": "Blue",
  f9e2af: "Yellow",
  "94e2d5": "Teal",
  e78284: "Red",
};

export const DEFAULT_PLAYLIST_COLOR = PLAYLIST_COLOR_PRESETS[0];

const HEX_COLOR_PATTERN = /^[0-9a-f]{6}$/;

// Title colors need a darker foreground on light cards to keep readable contrast.
const LIGHT_TITLE_COLORS: Record<string, string> = {
  cba6f7: "8839ef",
  fab387: "c2410c",
  a6e3a1: "166534",
  "89b4fa": "1d4ed8",
  f5c2e7: "be185d",
  f9e2af: "854d0e",
  "94e2d5": "0f766e",
  e78284: "b91c1c",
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
