import { expect, test, type Page } from "@playwright/test";

import { GAME_STATES, openGameState, type GameState } from "./support/game-state-fixture";
import { waitForStableLayout } from "./support/layout-checks";
import { enlargeText, findGameLayoutProblems } from "./support/zoom-checks";

const API_ORIGIN = "http://localhost:8080";
const PHONE = { width: 390, height: 844 };
const COMPUTER = { width: 1440, height: 900 };
const SMALL_PHONE = { width: 375, height: 667 };
const SMALL_COMPUTER = { width: 1280, height: 720 };
const ZOOM_LEVELS = [1, 1.3, 1.5, 2];
const TEXT_LEVELS = [1.3, 1.6];
const PLAYED_CARD_COUNT = 7;
// The DJ places no card, so the DJ page may scroll when the text is large.
const SCROLLING_STATES: GameState[] = ["roomDj", "remoteDj"];
const CHECKED_STATES = GAME_STATES.filter((state) => state !== "intro");
// Below this height only the bottom row may leave the screen. The page scrolls to it.
const TINY_SCREEN_HEIGHT = 360;
const BOTTOM_ROW_PARTS = ["players", "chat", "tokens"];
const CORRECT_GUESS_COUNT = 3;
const LARGEST_ROOMY_TEXT_LEVEL = 1.3;
const DRAG_STEPS = 12;
const END_PLACE_INSET_PIXELS = 22;
const TIMELINE_CARD_SELECTOR = "[data-timeline-card]";

function zoomed(size: { width: number; height: number }, zoom: number) {
  // Page zoom gives the page fewer CSS pixels.
  return { width: Math.round(size.width / zoom), height: Math.round(size.height / zoom) };
}

const CASES = [{ name: "phone", size: PHONE }, { name: "small phone", size: SMALL_PHONE }, { name: "computer", size: COMPUTER }, { name: "small computer", size: SMALL_COMPUTER }].flatMap(({ name, size }) => [
  ...ZOOM_LEVELS.map((zoom) => ({ name: `${name} at ${zoom * 100}% zoom`, viewport: zoomed(size, zoom), textLevel: 1 })),
  ...TEXT_LEVELS.map((textLevel) => ({ name: `${name} at ${textLevel * 100}% text`, viewport: size, textLevel })),
]);

async function openState(page: Page, baseURL: string | undefined, state: GameState) {
  const fixture = await openGameState(page, state, { frontendOrigin: new URL(baseURL ?? "").origin, apiOrigin: API_ORIGIN, timelineCardCount: PLAYED_CARD_COUNT });
  await expect(page.locator("main[data-game-layout]")).toBeVisible();
  return fixture;
}

for (const { name, viewport, textLevel } of CASES) {
  test.describe(name, () => {
    const isTinyScreen = viewport.height < TINY_SCREEN_HEIGHT;
    const isSmallScreen = viewport.width < COMPUTER.width || textLevel > LARGEST_ROOMY_TEXT_LEVEL;
    test.use({ viewport, isMobile: textLevel > 1, contextOptions: { reducedMotion: "reduce" } });

    for (const state of CHECKED_STATES) {
      test(`keeps every part of the ${state} state apart and readable`, async ({ page, baseURL }) => {
        const { sendCorrectGuesses } = await openState(page, baseURL, state);
        if (textLevel > 1) await enlargeText(page, textLevel);
        if (state === "placed") await page.getByRole("button", { name: /^Place your card between/ }).first().dispatchEvent("click");
        await waitForStableLayout(page);
        // On a small screen a message lies over the bottom row for a moment, because no other place is free.
        if (!isSmallScreen) {
          sendCorrectGuesses();
          await expect(page.locator("[data-game-message]")).toHaveCount(CORRECT_GUESS_COUNT);
          await waitForStableLayout(page);
        }

        const { overlaps, outsideScreen, cutText } = await findGameLayoutProblems(page);
        expect(overlaps).toEqual([]);
        expect(cutText).toEqual([]);
        if (!SCROLLING_STATES.includes(state)) expect(outsideScreen.filter((part) => !isTinyScreen || !BOTTOM_ROW_PARTS.includes(part))).toEqual([]);
      });
    }
  });
}

test.describe("drag at 200% zoom on a phone", () => {
  test.use({ viewport: zoomed(PHONE, 2) });

  test("a card is dragged to a gap and locked in", async ({ page, baseURL }) => {
    const { sentFrames } = await openState(page, baseURL, "turn");
    const card = page.getByRole("button", { name: /^Your card\. Choose/ });
    const cardBounds = await card.boundingBox();
    const trackBounds = await page.locator("[data-timeline-track]").boundingBox();
    if (!cardBounds || !trackBounds) throw new Error("The card and the timeline must be on screen");

    await page.mouse.move(cardBounds.x + cardBounds.width / 2, cardBounds.y + cardBounds.height / 2);
    await page.mouse.down();
    await page.mouse.move(trackBounds.x + trackBounds.width / 2, trackBounds.y + trackBounds.height / 2, { steps: DRAG_STEPS });
    await expect(page.locator("[data-dragged-placement-card]")).toBeVisible();
    await page.mouse.up();

    const placedCard = page.getByRole("button", { name: /^Your card, placed/ });
    await expect(placedCard).toBeInViewport({ ratio: 1 });
    expect(await page.locator(TIMELINE_CARD_SELECTOR).count()).toBe(PLAYED_CARD_COUNT);
    const lockIn = page.getByRole("button", { name: "Lock in answer" });
    await expect(lockIn).toBeInViewport({ ratio: 1 });
    await lockIn.click();
    await expect.poll(() => sentFrames.some((frame) => frame.includes("/place"))).toBe(true);
  });
});

for (const viewport of [zoomed(PHONE, 2), PHONE]) {
  test(`stays at the lifted card while the timeline is under the finger at ${viewport.width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize(viewport);
    await openState(page, baseURL, "turn");
    const track = page.locator("[data-timeline-track]");
    const topBefore = (await track.boundingBox())?.y;
    const cardBounds = await page.getByRole("button", { name: /^Your card\. Choose/ }).boundingBox();
    if (!cardBounds) throw new Error("The card must be on screen");
    await page.mouse.move(cardBounds.x + cardBounds.width / 2, cardBounds.y + cardBounds.height / 2);
    await page.mouse.down();
    await page.mouse.move(cardBounds.x + cardBounds.width / 2, cardBounds.y + cardBounds.height, { steps: DRAG_STEPS });

    expect((await track.boundingBox())?.y).toBeCloseTo(topBefore ?? 0, 0);
    await page.mouse.up();
  });
}

for (const width of [PHONE.width, SMALL_PHONE.width]) for (const cardCount of [10, 20]) for (const end of ["first", "last"] as const) {
  test(`a touch drag reaches the ${end} place of ${cardCount} cards at ${width}px`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, viewport: { width, height: SMALL_PHONE.height }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await openGameState(page, "turn", { frontendOrigin: new URL(baseURL ?? "").origin, apiOrigin: API_ORIGIN, timelineCardCount: cardCount });
    const track = page.locator("[data-timeline-track]");
    await expect(track).toBeVisible();
    await track.evaluate((element, isFirst) => element.scrollTo({ left: isFirst ? 0 : element.scrollWidth, behavior: "instant" }), end === "first");
    await waitForStableLayout(page);
    const cardBounds = await page.getByRole("button", { name: /^Your card\. Choose/ }).boundingBox();
    const trackBounds = await track.boundingBox();
    if (!cardBounds || !trackBounds) throw new Error("The card and the timeline must be on screen");

    const touch = await context.newCDPSession(page);
    const start = { x: cardBounds.x + cardBounds.width / 2, y: cardBounds.y + cardBounds.height / 2 };
    const target = { x: end === "first" ? END_PLACE_INSET_PIXELS : width - END_PLACE_INSET_PIXELS, y: trackBounds.y + trackBounds.height / 2 };
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
    for (let step = 1; step <= DRAG_STEPS; step += 1) {
      const progress = step / DRAG_STEPS;
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: start.x + (target.x - start.x) * progress, y: start.y + (target.y - start.y) * progress }] });
    }
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

    await expect(page.getByRole("button", { name: /^Your card, placed/ })).toBeVisible();
    await expect(page.getByRole("status").first()).toContainText(end === "first" ? "Placed before" : "Placed after");
    await context.close();
  });
}
