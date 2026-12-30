import { expect, test, type Page } from "@playwright/test";

import { openGameState } from "./support/game-state-fixture";
import { mockApi } from "./support/route-api-mock";
import { ROUTE_CASES } from "./support/route-catalog";

const API_ORIGIN = "http://localhost:8080";
const PHONES = [{ width: 390, height: 844 }, { width: 320, height: 568 }, { width: 667, height: 375 }];
const PHONE = { width: 390, height: 844 };
const COMPUTER = { width: 1440, height: 900 };
const TIMELINE_CARD_COUNT = 3;
const CENTER_TOLERANCE_PIXELS = 1;
const DRAG_HEIGHTS = [360, 420, 480, 560];
const TYPED_ARTIST = "toto";

function frontendOrigin(baseURL: string | undefined): string {
  return new URL(baseURL ?? "").origin;
}

async function openTurn(page: Page, baseURL: string | undefined, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  await openGameState(page, "turn", { frontendOrigin: frontendOrigin(baseURL), apiOrigin: API_ORIGIN, timelineCardCount: TIMELINE_CARD_COUNT });
}

async function boxOf(page: Page, name: string) {
  const box = await page.getByRole("button", { name, exact: true }).boundingBox();
  if (!box) throw new Error(`${name} is not on the screen`);
  return box;
}

for (const viewport of PHONES) {
  test(`the menu button opens the bar from the middle of the bottom row at ${viewport.width}x${viewport.height}`, async ({ page, baseURL }) => {
    await openTurn(page, baseURL, viewport);
    const menuButton = await boxOf(page, "Open navigation");
    expect(Math.abs(menuButton.x + menuButton.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(CENTER_TOLERANCE_PIXELS);
    expect(menuButton.y).toBeGreaterThan(viewport.height / 2);

    await page.getByRole("button", { name: "Open navigation" }).click();
    await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Playlists" })).toBeInViewport();
    await page.getByRole("button", { name: "Close navigation", exact: true }).click();
    await expect(page.getByRole("button", { name: "Open navigation" })).toBeVisible();
  });
}

for (const viewport of PHONES) {
  test(`the results buttons leave room for the menu button at ${viewport.width}x${viewport.height}`, async ({ page, context, baseURL }) => {
    await page.setViewportSize(viewport);
    const results = ROUTE_CASES.find((routeCase) => routeCase.name === "results");
    if (!results) throw new Error("The results route is missing");
    await context.addCookies([{ name: "session_hint", value: "1", url: frontendOrigin(baseURL) }]);
    await mockApi(page, results.sessionState, frontendOrigin(baseURL), API_ORIGIN, { playMode: "ROOM" });
    await page.goto(results.path);
    await results.expectRendered(page);

    const menuButton = await boxOf(page, "Open navigation");
    const playAgain = await page.getByRole("link", { name: "Play again" }).boundingBox();
    const lobby = await page.getByRole("link", { name: "Back to lobby" }).boundingBox();
    expect((playAgain?.x ?? 0) + (playAgain?.width ?? 0)).toBeLessThanOrEqual(menuButton.x);
    expect(lobby?.x ?? 0).toBeGreaterThanOrEqual(menuButton.x + menuButton.width);
  });
}

test("the held card follows the finger over the timeline on a phone", async ({ page, baseURL }) => {
  await openTurn(page, baseURL, PHONE);
  const card = await boxOf(page, "Your card. Choose a timeline position.");
  await page.mouse.move(card.x + card.width / 2, card.y + card.height / 2);
  await page.mouse.down();
  const distances: number[] = [];
  for (const pointerY of DRAG_HEIGHTS) {
    await page.mouse.move(PHONE.width / 2, pointerY);
    const transform = await page.locator("[data-dragged-placement-card]").evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).f);
    distances.push(Math.round(pointerY - transform));
  }
  await page.mouse.up();
  expect(new Set(distances)).toEqual(new Set([0]));
});

test("dragging over the game selects no text, and a text field still can", async ({ page, baseURL }) => {
  await openTurn(page, baseURL, COMPUTER);
  await page.mouse.move(COMPUTER.width / 3, COMPUTER.height / 2);
  await page.mouse.down();
  await page.mouse.move(COMPUTER.width - 300, COMPUTER.height / 2 + 80, { steps: 8 });
  await page.mouse.up();
  expect(await page.evaluate(() => getSelection()?.toString())).toBe("");

  const artistField = page.getByRole("textbox", { name: "Guess the artist" });
  await artistField.fill(TYPED_ARTIST);
  await artistField.selectText();
  expect(await artistField.evaluate((field: HTMLInputElement) => (field.selectionEnd ?? 0) - (field.selectionStart ?? 0))).toBe(TYPED_ARTIST.length);
});
