import { expect, test, type Page } from "@playwright/test";

import { GROUP_ID, mockApi, type SessionState } from "./support/route-api-mock";

const API_ORIGIN = "http://localhost:8080";
const PHONE_VIEWPORT = { width: 390, height: 844 };

test.use({ viewport: PHONE_VIEWPORT, contextOptions: { reducedMotion: "reduce" } });

const POP_UPS: { name: string; path: string; sessionState: SessionState; opener: string }[] = [
  { name: "How to play", path: "/", sessionState: "signedOut", opener: "How to play" },
  { name: "account menu", path: "/settings", sessionState: "idle", opener: "Account" },
  { name: "lobby settings", path: `/groups/${GROUP_ID}`, sessionState: "inLobby", opener: "Settings" },
  { name: "leave lobby", path: `/groups/${GROUP_ID}`, sessionState: "inLobby", opener: "Leave lobby" },
];

async function countMovingParts(page: Page) {
  return page.locator("[role='dialog'], [role='alertdialog']").last().evaluate((popUp) => popUp.getAnimations().length);
}

for (const popUp of POP_UPS) {
  test(`the pop-up "${popUp.name}" opens without movement`, async ({ page, context, baseURL }) => {
    const frontendOrigin = new URL(baseURL ?? "").origin;
    if (popUp.sessionState !== "signedOut") {
      await context.addCookies([{ name: "session_hint", value: "reduced-motion-fixture", url: frontendOrigin }]);
    }
    await mockApi(page, popUp.sessionState, frontendOrigin, API_ORIGIN);
    await page.goto(popUp.path);
    await page.getByRole("button", { name: popUp.opener, exact: true }).first().click();
    await expect(page.locator("[role='dialog'], [role='alertdialog']").last()).toBeVisible();
    expect(await countMovingParts(page)).toBe(0);
  });
}
