import type { Page } from "@playwright/test";

export const OVERFLOW_TOLERANCE_PIXELS = 1;

export async function waitForStableLayout(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const finiteAnimations = document.getAnimations().filter((animation) => animation.effect?.getTiming().iterations !== Infinity);
    await Promise.allSettled(finiteAnimations.map((animation) => animation.finished));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

/**
 * Lists content wider than its box: the document, any horizontal scroll container (the app shell
 * scrolls inside its own pane), and any text, image or control cut off by the viewport or a clipping
 * ancestor. Deliberate ellipsis truncation does not count.
 */
export async function findHorizontalOverflow(page: Page, tolerance = OVERFLOW_TOLERANCE_PIXELS) {
  return page.evaluate((allowedOverflow) => {
    const controlSelector = "button, a[href], input, select, textarea, img, [role='button'], [role='tab']";
    const maximumLabelLength = 40;
    const root = document.documentElement;
    const findings: string[] = [];

    const describe = (element: Element) => {
      const label = element.getAttribute("aria-label") || element.textContent || element.getAttribute("placeholder") || "";
      return `${element.tagName.toLowerCase()} "${label.trim().replace(/\s+/g, " ").slice(0, maximumLabelLength)}"`;
    };

    const scrollsHorizontally = (style: CSSStyleDeclaration) => style.overflowX === "auto" || style.overflowX === "scroll";

    const paintedRectangles = (element: Element) => {
      if (element.matches(controlSelector)) return [element.getBoundingClientRect()];
      return Array.from(element.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
        .map((node) => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return range.getBoundingClientRect();
        });
    };

    // Null means that the content is hidden or truncated on purpose. Past a scroll container only its
    // left edge still clips, because scrolling reaches everything to the right.
    const horizontalBounds = (element: Element) => {
      let leftBound = -Infinity;
      let rightBound = Infinity;
      const isControl = element.matches(controlSelector);
      // An absolutely positioned box is not clipped by static ancestors below its containing block.
      let isAbsolute = isControl && getComputedStyle(element).position === "absolute";
      let current: Element | null = isControl ? element.parentElement : element;
      while (current && current !== document.body) {
        const style = getComputedStyle(current);
        const isStaticBelowContainingBlock = isAbsolute && style.position === "static" && style.transform === "none";
        if (!isStaticBelowContainingBlock) {
          if (scrollsHorizontally(style)) {
            leftBound = Math.max(leftBound, current.getBoundingClientRect().left - current.scrollLeft);
            return { leftBound, rightBound };
          }
          if (style.overflowX === "hidden" || style.overflowX === "clip") {
            const bounds = current.getBoundingClientRect();
            const isScreenReaderOnly = bounds.width <= allowedOverflow;
            if (isScreenReaderOnly || style.textOverflow === "ellipsis") return null;
            leftBound = Math.max(leftBound, bounds.left);
            rightBound = Math.min(rightBound, bounds.right);
          }
          isAbsolute = style.position === "absolute";
        }
        if (style.position === "fixed") break;
        current = current.parentElement;
      }
      return { leftBound: Math.max(leftBound, 0), rightBound: Math.min(rightBound, root.clientWidth) };
    };

    if (root.scrollWidth - root.clientWidth > allowedOverflow) {
      findings.push(`document is ${root.scrollWidth - root.clientWidth}px wider than the viewport`);
    }

    for (const element of document.body.querySelectorAll("*")) {
      if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;

      const excess = element.scrollWidth - element.clientWidth;
      // The timeline is a deliberate horizontal scroller; its own row is allowed to be wider than the track.
      const isAllowedHorizontalScroller = element.hasAttribute("data-timeline-track");
      if (scrollsHorizontally(getComputedStyle(element)) && !isAllowedHorizontalScroller && element.clientWidth > 0 && excess > allowedOverflow) {
        findings.push(`scroll container ${describe(element)} overflows by ${excess}px`);
      }

      const rectangles = paintedRectangles(element).filter(
        (rectangle) => rectangle.width > allowedOverflow && rectangle.height > allowedOverflow,
      );
      if (rectangles.length === 0) continue;
      const bounds = horizontalBounds(element);
      if (!bounds) continue;
      const cutRectangle = rectangles.find(
        (rectangle) => rectangle.left < bounds.leftBound - allowedOverflow || rectangle.right > bounds.rightBound + allowedOverflow,
      );
      if (cutRectangle) {
        findings.push(`${describe(element)} is cut off (${Math.round(cutRectangle.left)} to ${Math.round(cutRectangle.right)}px)`);
      }
    }

    return findings;
  }, tolerance);
}
