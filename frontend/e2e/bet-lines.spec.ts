import { expect, test } from "@playwright/test";

import { openGameState } from "./support/game-state-fixture";
import { FRONTEND_ORIGIN } from "./support/frontend-url";

const API_ORIGIN = "http://localhost:8080";
const VIEWPORTS = [
  { name: "phone", width: 360, height: 740 },
  { name: "tablet", width: 820, height: 1100 },
  { name: "laptop", width: 1366, height: 700 },
  { name: "desktop", width: 1440, height: 900 },
];
const LINE_WIDTH_PIXELS = 6;
const WIDEST_CARD_GAP_PIXELS = 24;
const TOLERANCE_PIXELS = 1;

for (const viewport of VIEWPORTS) {
  test(`${viewport.name}: bet lines stand on the edges of cards that stay together`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    await openGameState(page, "bet", { frontendOrigin: FRONTEND_ORIGIN, apiOrigin: API_ORIGIN });
    await expect(page.locator("[data-bet-target]").first()).toBeAttached();
    await page.screenshot({ path: testInfo.outputPath("bet-lines.png"), animations: "disabled" });

    const measured = await page.evaluate(() => {
      const edges = (element: Element) => { const { left, right } = element.getBoundingClientRect(); return { left, right }; };
      return {
        cards: Array.from(document.querySelectorAll("[data-timeline-card]"), edges),
        focus: Array.from(document.querySelectorAll("[data-timeline-focus]"), edges),
        lines: Array.from(document.querySelectorAll("[data-bet-target] > span:first-child"), edges),
      };
    });
    const row = [...measured.cards, ...measured.focus].sort((first, second) => first.left - second.left);
    row.slice(1).forEach((card, index) => expect(card.left - row[index].right).toBeLessThanOrEqual(WIDEST_CARD_GAP_PIXELS + TOLERANCE_PIXELS));
    for (const line of measured.lines) {
      const center = (line.left + line.right) / 2;
      const nearestEdge = Math.min(...row.flatMap((card) => [Math.abs(card.left - center), Math.abs(card.right - center)]));
      expect(nearestEdge).toBeLessThanOrEqual(WIDEST_CARD_GAP_PIXELS / 2 + LINE_WIDTH_PIXELS / 2);
    }
    expect(measured.lines.length).toBeGreaterThan(1);
  });
}
