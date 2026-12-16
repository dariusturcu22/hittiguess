import { readdirSync } from "node:fs";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { mockApi } from "./support/route-api-mock";
import { ROUTE_CASES, type RouteCase } from "./support/route-catalog";
import { EXPECTED_OVERFLOWS } from "./support/route-expected-overflows";

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];
const THEMES = ["light", "dark"] as const;
const APP_DIRECTORY = path.resolve(__dirname, "../app");
const API_ORIGIN = new URL(process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080").origin;
const OVERFLOW_TOLERANCE_PIXELS = 1;
const TEST_TIMEOUT_MILLISECONDS = 90_000;
const DEV_OVERLAY_STYLE = "nextjs-portal { display: none; }";

async function waitForStableLayout(page: Page) {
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
async function findHorizontalOverflow(page: Page) {
  return page.evaluate((tolerance) => {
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
            const isScreenReaderOnly = bounds.width <= tolerance;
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

    if (root.scrollWidth - root.clientWidth > tolerance) {
      findings.push(`document is ${root.scrollWidth - root.clientWidth}px wider than the viewport`);
    }

    for (const element of document.body.querySelectorAll("*")) {
      if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;

      const excess = element.scrollWidth - element.clientWidth;
      if (scrollsHorizontally(getComputedStyle(element)) && element.clientWidth > 0 && excess > tolerance) {
        findings.push(`scroll container ${describe(element)} overflows by ${excess}px`);
      }

      const rectangles = paintedRectangles(element).filter(
        (rectangle) => rectangle.width > tolerance && rectangle.height > tolerance,
      );
      if (rectangles.length === 0) continue;
      const bounds = horizontalBounds(element);
      if (!bounds) continue;
      const cutRectangle = rectangles.find(
        (rectangle) => rectangle.left < bounds.leftBound - tolerance || rectangle.right > bounds.rightBound + tolerance,
      );
      if (cutRectangle) {
        findings.push(`${describe(element)} is cut off (${Math.round(cutRectangle.left)} to ${Math.round(cutRectangle.right)}px)`);
      }
    }

    return findings;
  }, OVERFLOW_TOLERANCE_PIXELS);
}

function listPageFiles() {
  return readdirSync(APP_DIRECTORY, { recursive: true, encoding: "utf8" })
    .map((file) => file.split(path.sep).join("/"))
    .filter((file) => /(^|\/)(page|not-found)\.tsx$/.test(file))
    .sort();
}

test("every page under app/ has a screenshot case", () => {
  expect(ROUTE_CASES.map((routeCase) => routeCase.pageFile).sort()).toEqual(listPageFiles());
});

test("every expected overflow names a checked width", () => {
  const checkedWidths = VIEWPORTS.map((viewport) => viewport.width);
  for (const expected of EXPECTED_OVERFLOWS) {
    expect(checkedWidths).toContain(expected.width);
  }
});

const routeCases: readonly RouteCase[] = ROUTE_CASES;

for (const routeCase of routeCases) {
  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      test(`${routeCase.name} at ${viewport.width}px in the ${theme} theme fits horizontally`, async ({ page, context, baseURL }, testInfo) => {
        test.setTimeout(TEST_TIMEOUT_MILLISECONDS);
        const frontendOrigin = new URL(baseURL!).origin;

        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await page.addInitScript((storedTheme) => localStorage.setItem("theme", storedTheme), theme);
        if (routeCase.sessionState !== "signedOut") {
          await context.addCookies([{ name: "session_hint", value: "route-screenshot-fixture", url: frontendOrigin }]);
        }
        const unmockedPaths = await mockApi(page, routeCase.sessionState, frontendOrigin, API_ORIGIN);
        const { heldNavigationPath } = routeCase;
        if (heldNavigationPath) {
          await page.route((url) => url.origin === frontendOrigin && url.pathname === heldNavigationPath, () => {});
        }

        await page.goto(routeCase.path);
        await routeCase.expectRendered(page);
        await expect(page.locator("html")).toContainClass(theme);
        await waitForStableLayout(page);
        expect(unmockedPaths, "API paths without a fixture").toEqual([]);

        const screenshotName = `${routeCase.name}-${viewport.width}-${theme}.png`;
        const screenshotPath = testInfo.outputPath(screenshotName);
        await page.screenshot({ path: screenshotPath, fullPage: true, style: DEV_OVERLAY_STYLE });
        await testInfo.attach(screenshotName, { path: screenshotPath, contentType: "image/png" });

        const findings = await findHorizontalOverflow(page);
        // Marked only after the screen has rendered, so a broken screen never counts as the expected failure.
        const isExpectedToOverflow = EXPECTED_OVERFLOWS.some(
          (expected) => expected.route === routeCase.name && expected.width === viewport.width && expected.themes.includes(theme),
        );
        test.fail(isExpectedToOverflow, "This screen is not rebuilt yet.");
        expect(findings).toEqual([]);
      });
    }
  }
}
