import type { RouteName } from "./route-catalog";

export interface ExpectedOverflow {
  route: RouteName;
  width: number;
  themes: readonly ("light" | "dark")[];
}

/**
 * Screens that still overflow until their rebuild. A listed case that stops overflowing fails the run,
 * so remove its entry in the same change.
 */
export const EXPECTED_OVERFLOWS: readonly ExpectedOverflow[] = [];
