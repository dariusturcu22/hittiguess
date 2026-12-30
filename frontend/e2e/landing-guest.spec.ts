import { test, expect } from "@playwright/test";

import { FRONTEND_ORIGIN } from "./support/frontend-url";

const INVITE_PREVIEW = { name: "Road trip", color: "cba6f7", songCount: 12, members: [] };

/**
 * Guest entry gates: logged-out users see the landing page and stay there,
 * and logged-out invite links lead into login with a return to the invite.
 * Needs the local stack running (see docs/DEV_SETUP.md); not part of CI.
 */
test("logged-out landing stays put with hero, toggle, and animation", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL("/");

  await expect(page.getByRole("heading", { name: /PLACE IT/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Start a game" }).first()).toBeVisible();

  const toggle = page.getByRole("switch").first();
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(page.locator("html.dark")).toHaveCount(1);

  const animationName = await page.evaluate(() => {
    const bar = document.querySelector(".waveform-calm-bar");
    return bar ? getComputedStyle(bar).animationName : null;
  });
  expect(animationName).toBe("waveform-calm");
});

test("logged-out playlist invite links into login with a return target", async ({ page }) => {
  await page.route("**/api/playlists/invites/**", (route) => route.fulfill({ json: INVITE_PREVIEW, headers: { "access-control-allow-origin": FRONTEND_ORIGIN, "access-control-allow-credentials": "true" } }));
  await page.goto("/playlists/join/abc123");

  const loginLink = page.getByRole("link", { name: "Log in to join" });
  await expect(loginLink).toBeVisible();
  await expect(loginLink).toHaveAttribute("href", "/login?returnTo=%2Fplaylists%2Fjoin%2Fabc123");
});
