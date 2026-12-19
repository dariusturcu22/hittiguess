import { readdirSync } from "node:fs";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { mockApi } from "./support/route-api-mock";
import { ROUTE_CASES, type RouteCase } from "./support/route-catalog";
import { EXPECTED_OVERFLOWS } from "./support/route-expected-overflows";
import { findHorizontalOverflow, waitForStableLayout } from "./support/layout-checks";

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];
const THEMES = ["light", "dark"] as const;
const APP_DIRECTORY = path.resolve(__dirname, "../app");
const API_ORIGIN = new URL(process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080").origin;
const TEST_TIMEOUT_MILLISECONDS = 90_000;
const DEV_OVERLAY_STYLE = "nextjs-portal { display: none; }";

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
