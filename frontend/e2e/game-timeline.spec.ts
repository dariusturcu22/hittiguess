import { expect, test } from "@playwright/test";

import { findHorizontalOverflow, waitForStableLayout } from "./support/layout-checks";
import { mockApi, SESSION_ID } from "./support/route-api-mock";

const VIEWPORTS = [
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];
const CARD_COUNTS = [4, 11];
const THEMES = ["light", "dark"] as const;
const TEST_TIMEOUT_MILLISECONDS = 90_000;
const CLICK_TIMEOUT_MILLISECONDS = 10_000;
const DEV_OVERLAY_STYLE = "nextjs-portal { display: none; }";

for (const viewport of VIEWPORTS) {
  for (const cardCount of CARD_COUNTS) {
    for (const theme of THEMES) {
      test(`the game timeline with ${cardCount} cards at ${viewport.width}px in the ${theme} theme fits horizontally`, async ({ page, context, baseURL }, testInfo) => {
        test.setTimeout(TEST_TIMEOUT_MILLISECONDS);
        const frontendOrigin = new URL(baseURL!).origin;
        const apiOrigin = new URL(process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080").origin;

        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await page.addInitScript((storedTheme) => localStorage.setItem("theme", storedTheme), theme);
        await context.addCookies([{ name: "session_hint", value: "timeline-check-fixture", url: frontendOrigin }]);
        const unmockedPaths = await mockApi(page, "inGame", frontendOrigin, apiOrigin, { timelineCardCount: cardCount });

        await page.goto(`/sessions/${SESSION_ID}`);
        await expect(page.getByText("Your turn").first()).toBeVisible({ timeout: TEST_TIMEOUT_MILLISECONDS });
        await expect(page.locator("html")).toContainClass(theme);
        await expect(page.locator("[data-timeline-card]")).toHaveCount(cardCount);
        await waitForStableLayout(page);
        expect(unmockedPaths, "API paths without a fixture").toEqual([]);

        const screenshotName = `game-timeline-${cardCount}-${viewport.width}-${theme}.png`;
        await testInfo.attach(screenshotName, {
          body: await page.screenshot({ fullPage: true, style: DEV_OVERLAY_STYLE }),
          contentType: "image/png",
        });
        expect(await findHorizontalOverflow(page)).toEqual([]);
      });
    }
  }
}

test("the game header controls take clicks", async ({ page, context, baseURL }) => {
  test.setTimeout(TEST_TIMEOUT_MILLISECONDS);
  const frontendOrigin = new URL(baseURL!).origin;
  const apiOrigin = new URL(process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080").origin;
  await context.addCookies([{ name: "session_hint", value: "timeline-check-fixture", url: frontendOrigin }]);
  await mockApi(page, "inGame", frontendOrigin, apiOrigin);

  await page.goto(`/sessions/${SESSION_ID}`);
  await expect(page.getByText("Your turn").first()).toBeVisible({ timeout: TEST_TIMEOUT_MILLISECONDS });
  await page.addStyleTag({ content: DEV_OVERLAY_STYLE });
  await waitForStableLayout(page);

  // A trial click fails when another element covers the control.
  for (const name of ["Song volume", "Leave game"]) {
    await page.getByRole("button", { name }).click({ trial: true, timeout: CLICK_TIMEOUT_MILLISECONDS });
  }
});
