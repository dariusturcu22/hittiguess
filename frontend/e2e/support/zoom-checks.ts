import type { Page } from "@playwright/test";

const TEXT_PROBE_SELECTOR = "[data-text-probe]";
const GROWN_ATTRIBUTE = "data-grown-text";
const LAYOUT_SETTLE_MILLISECONDS = 150;

async function growTextOf(page: Page, selector: string, factor: number) {
  await page.evaluate(({ elementSelector, ratio, grownAttribute }) => {
    const elements = [...document.querySelectorAll<HTMLElement>(elementSelector)].filter((element) => !element.hasAttribute(grownAttribute)
      && (element.matches("input, textarea") || [...element.childNodes].some((child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim())));
    const measured = elements.map((element) => {
      const { fontSize, lineHeight } = getComputedStyle(element);
      return { element, fontSize: Number.parseFloat(fontSize), lineHeight };
    });
    for (const { element, fontSize, lineHeight } of measured) {
      element.setAttribute(grownAttribute, "");
      element.style.setProperty("font-size", `${fontSize * ratio}px`, "important");
      if (lineHeight.endsWith("px")) element.style.setProperty("line-height", `${Number.parseFloat(lineHeight) * ratio}px`, "important");
    }
  }, { elementSelector: selector, ratio: factor, grownAttribute: GROWN_ATTRIBUTE });
}

// Enlarges only the text, as the text size setting of a phone does. The layout pixels stay the same.
// The probe grows first, so the page can choose its layout before the rest of the text grows.
export async function growText(page: Page, factor: number) {
  await growTextOf(page, TEXT_PROBE_SELECTOR, factor);
  await page.waitForTimeout(LAYOUT_SETTLE_MILLISECONDS);
  await growTextOf(page, "body *", factor);
}
