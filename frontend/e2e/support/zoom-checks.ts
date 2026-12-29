import type { Page } from "@playwright/test";

const LAYOUT_SETTLE_MILLISECONDS = 200;
const PERCENT = 100;

// Enlarges only the text, as the text size setting of a phone does. The layout pixels stay the same.
// Chromium applies the setting only on an emulated phone, so the test needs `isMobile`.
export async function enlargeText(page: Page, factor: number) {
  await page.addStyleTag({ content: `html { -webkit-text-size-adjust: ${factor * PERCENT}% !important; text-size-adjust: ${factor * PERCENT}% !important; }` });
  await page.waitForTimeout(LAYOUT_SETTLE_MILLISECONDS);
}

export interface GameLayoutProblems {
  overlaps: string[];
  outsideScreen: string[];
  cutText: string[];
}

// The parts of the game screen that must never cover each other.
const GAME_PARTS: Record<string, string> = {
  menu: "button[aria-label$=' navigation'][aria-expanded]",
  voice: "[data-voice-toggle]",
  leave: "button[aria-label='Leave game']",
  title: "[data-turn-tag]",
  clock: "[data-turn-status] [role='timer']",
  instruction: "[data-turn-instruction]",
  card: "button[aria-label^='Your card. Choose']",
  timeline: "[data-timeline-track]",
  artist: "label:has(input[aria-label='Guess the artist'])",
  song: "label:has(input[aria-label='Guess the title'])",
  lockIn: "button[aria-label='Lock in answer']",
  ownTimeline: "section[aria-label='Your timeline']",
  players: "button[aria-label^='Players']",
  chat: "button[aria-label*='hat']",
  tokens: "[role='img'][aria-label^='Your tokens']",
  message: "[data-game-message]",
};

export async function findGameLayoutProblems(page: Page): Promise<GameLayoutProblems> {
  return page.evaluate((partSelectors) => {
    const tolerancePixels = 1;
    const smallestCardTextPixels = 6;
    // The row of cards has empty padding above and below, where the owner label may stand.
    const parts = Object.entries(partSelectors).flatMap(([name, selector]) => [...document.querySelectorAll<HTMLElement>(selector)].map((element) => {
      const bounds = element.getBoundingClientRect();
      if (name !== "timeline") return { name, element, left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom };
      const [firstCard] = element.querySelectorAll("[data-timeline-card]");
      const cardBounds = firstCard?.getBoundingClientRect() ?? bounds;
      return { name, element, left: bounds.left, right: bounds.right, top: cardBounds.top, bottom: cardBounds.bottom };
    })).filter((part) => part.right > part.left && part.bottom > part.top);
    const overlaps: string[] = [];
    parts.forEach((part, partIndex) => parts.slice(partIndex + 1).forEach((other) => {
      const sharedWidth = Math.min(part.right, other.right) - Math.max(part.left, other.left);
      const sharedHeight = Math.min(part.bottom, other.bottom) - Math.max(part.top, other.top);
      if (sharedWidth > tolerancePixels && sharedHeight > tolerancePixels) overlaps.push(`${part.name} and ${other.name}`);
    }));
    const outsideScreen = parts.filter((part) => part.left < -tolerancePixels || part.top < -tolerancePixels || part.right > window.innerWidth + tolerancePixels || part.bottom > window.innerHeight + tolerancePixels).map((part) => part.name);
    const textElements = [...document.querySelectorAll<HTMLElement>("[data-timeline-track] article > strong, section[aria-label='Your timeline'] li, main button, main a")];
    const cutText = textElements.filter((element) => element.textContent?.trim() && element.offsetWidth > 0 && element.scrollWidth > element.clientWidth + tolerancePixels).map((element) => element.textContent?.trim() ?? "");
    // The artist and the title stay inside their own box on the card, at a size that people can read.
    document.querySelectorAll<HTMLElement>("[data-timeline-track] article > div").forEach((box) => {
      const [text] = box.children;
      if (!text) return;
      const isTooTall = text.getBoundingClientRect().height > box.clientHeight + tolerancePixels;
      const isTooSmall = Number.parseFloat(getComputedStyle(text).fontSize) < smallestCardTextPixels;
      if (isTooTall || isTooSmall) cutText.push(text.textContent ?? "");
    });
    return { overlaps, outsideScreen, cutText };
  }, GAME_PARTS);
}
