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

test("the tutorial and its captions load for a visitor without an account", async ({ page, request }) => {
  const requestedUrls: string[] = [];
  page.on("request", (pageRequest) => requestedUrls.push(new URL(pageRequest.url()).pathname));
  await page.goto("/");
  await page.getByRole("button", { name: "How to play", exact: true }).click();
  const watchButton = page.getByRole("button", { name: "Watch tutorial" });
  await expect(watchButton).toBeVisible();
  expect(requestedUrls.filter((path) => path.startsWith("/tutorial/"))).toEqual([]);

  const videoRequest = page.waitForRequest((pageRequest) => pageRequest.url().endsWith("/tutorial/how-to-play.mp4"));
  await watchButton.click();
  await videoRequest;

  const firstBytes = await request.get("/tutorial/how-to-play.mp4", { headers: { Range: "bytes=0-99" }, maxRedirects: 0 });
  expect(firstBytes.status()).toBe(206);
  expect(firstBytes.headers()["content-type"]).toBe("video/mp4");
  const captions = await request.get("/tutorial/how-to-play.vtt", { maxRedirects: 0 });
  expect(await captions.text()).toMatch(/^WEBVTT/);
});
