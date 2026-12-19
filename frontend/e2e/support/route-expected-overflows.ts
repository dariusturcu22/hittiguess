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
  // The TV board is laid out for the TV viewport.
  { route: "session-tv", width: 390, themes: BOTH_THEMES },
];
