import type { RouteName } from "./route-catalog";

const BOTH_THEMES = ["light", "dark"] as const;

export interface ExpectedOverflow {
  route: RouteName;
  width: number;
  themes: readonly ("light" | "dark")[];
}

/**
 * Screens that still overflow until their rebuild. A listed case that stops overflowing fails the run,
 * so remove its entry in the same change.
 */
export const EXPECTED_OVERFLOWS: readonly ExpectedOverflow[] = [
  // The theme toggle leaves the left edge.
  { route: "oauth2-redirect", width: 390, themes: BOTH_THEMES },
  // The standings table is wider than the page.
  { route: "history-detail", width: 390, themes: BOTH_THEMES },
  // The TV board is laid out for the TV viewport.
  { route: "session-tv", width: 390, themes: BOTH_THEMES },
  // Admin tables are wider than the page.
  { route: "admin-dashboard", width: 390, themes: BOTH_THEMES },
  { route: "admin-queue-stage", width: 390, themes: BOTH_THEMES },
  { route: "admin-queue-stage", width: 768, themes: BOTH_THEMES },
  { route: "admin-songs", width: 390, themes: BOTH_THEMES },
  { route: "admin-audit", width: 390, themes: BOTH_THEMES },
];
