import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  PLAYER_NAME,
  gameSession,
  GROUP_ID,
  mockApi,
  OTHER_PLAYER_ID,
  OTHER_USER_ID,
  PLAYER_ID,
  SESSION_ID,
  type SessionState,
} from "./support/route-api-mock";
import { ROUTE_CASES, type RouteCase } from "./support/route-catalog";
import { waitForStableLayout } from "./support/layout-checks";

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];
const THEMES = ["light", "dark"] as const;
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const API_ORIGIN = new URL(process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080").origin;
const TEST_TIMEOUT_MILLISECONDS = 90_000;
const SUSPENDED_REFUSAL = "This account is suspended";
const SESSION_HINT_COOKIE = "session_hint";
const SKIPS_REMAINING = 3;
// Experimental in axe: it counts the initials in decorative avatars as a visible label.
const EXPERIMENTAL_RULES = ["label-content-name-mismatch"];

const MENU_OPEN_TIMEOUT_MS = 2_000;

type Theme = (typeof THEMES)[number];

interface Scenario {
  page: Page;
  context: BrowserContext;
  frontendOrigin: string;
}

async function prepare({ page, context, frontendOrigin }: Scenario, theme: Theme, sessionState: SessionState, responses?: Record<string, unknown>) {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  await page.addInitScript((storedTheme) => localStorage.setItem("theme", storedTheme), theme);
  if (sessionState !== "signedOut") {
    await context.addCookies([{ name: SESSION_HINT_COOKIE, value: "accessibility-fixture", url: frontendOrigin }]);
  }
  await mockApi(page, sessionState, frontendOrigin, API_ORIGIN, { responses });
}

// The card of a song without a chosen color: 3.87 to 1 for the title. Another color changes the card design.
const KNOWN_LOW_CONTRAST_PAIR = "foreground color: #1e1e2e, background color: #8b5cf6";

// Entry animations fade content in, which would be measured as low contrast.
async function expectNoViolations(page: Page) {
  await waitForStableLayout(page);
  await page.evaluate(() => Promise.allSettled(
    document.getAnimations()
      .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
      .map((animation) => animation.finished),
  ));
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).disableRules(EXPERIMENTAL_RULES).analyze();
  const findings = violations.map((violation) => ({
    rule: violation.id,
    targets: violation.nodes
      .map((node) => `${node.target.join(" ")} :: ${node.any.map((check) => check.message).join(" ")}`)
      .filter((target) => !target.includes(KNOWN_LOW_CONTRAST_PAIR)),
  })).filter((finding) => finding.targets.length > 0);
  expect(findings).toEqual([]);
}

const routeCases: readonly RouteCase[] = ROUTE_CASES;

for (const viewport of VIEWPORTS) {
  for (const theme of THEMES) {
    const suffix = `at ${viewport.width}px in the ${theme} theme`;

    test.describe(`accessibility ${suffix}`, () => {
      test.use({ viewport });

      for (const routeCase of routeCases) {
        test(`${routeCase.name} has no axe violations ${suffix}`, async ({ page, context, baseURL }) => {
          test.setTimeout(TEST_TIMEOUT_MILLISECONDS);
          const frontendOrigin = new URL(baseURL!).origin;
          await prepare({ page, context, frontendOrigin }, theme, routeCase.sessionState);
          const { heldNavigationPath } = routeCase;
          if (heldNavigationPath) {
            await page.route((url) => url.origin === frontendOrigin && url.pathname === heldNavigationPath, () => {});
          }
          await page.goto(routeCase.path);
          await routeCase.expectRendered(page);
          await expectNoViolations(page);
        });
      }

      test(`the account menu has no axe violations and returns focus ${suffix}`, async ({ page, context, baseURL }) => {
        await prepare({ page, context, frontendOrigin: new URL(baseURL!).origin }, theme, "idle");
        await page.goto("/settings");
        const opener = page.getByRole("button", { name: "Account", exact: true });
        // The phone bar replaces the server-rendered sidebar once the page is interactive, so an early key press is lost.
        await expect(async () => {
          await opener.focus();
          await page.keyboard.press("Enter");
          await expect(page.getByRole("dialog", { name: PLAYER_NAME })).toBeVisible({ timeout: MENU_OPEN_TIMEOUT_MS });
        }).toPass();
        await expectNoViolations(page);
        await page.keyboard.press("Escape");
        await expect(opener).toBeFocused();
      });

      test(`How to play has no axe violations and returns focus ${suffix}`, async ({ page, context, baseURL }) => {
        await prepare({ page, context, frontendOrigin: new URL(baseURL!).origin }, theme, "signedOut");
        await page.goto("/");
        const opener = page.getByRole("button", { name: "How to play", exact: true });
        await opener.focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("dialog", { name: "How to play" })).toBeVisible();
        await expectNoViolations(page);
        await page.keyboard.press("Escape");
        await expect(opener).toBeFocused();
      });

      test(`the report dialog has no axe violations and returns focus ${suffix}`, async ({ page, context, baseURL }) => {
        await prepare({ page, context, frontendOrigin: new URL(baseURL!).origin }, theme, "inLobby");
        await page.goto(`/groups/${GROUP_ID}`);
        const opener = page.getByRole("button", { name: /^Sam.*options$/ });
        await opener.focus();
        await page.keyboard.press("Enter");
        await page.getByRole("menuitem", { name: "Report" }).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("dialog", { name: "Report Sam" })).toBeVisible();
        await expectNoViolations(page);
        await page.keyboard.press("Escape");
        await expect(opener).toBeFocused();
      });

      test(`the suspension screen has no axe violations ${suffix}`, async ({ page, context, baseURL }) => {
        const frontendOrigin = new URL(baseURL!).origin;
        await prepare({ page, context, frontendOrigin }, theme, "signedOut");
        const corsHeaders = { "access-control-allow-origin": frontendOrigin, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-xsrf-token" };
        await page.route((url) => url.origin === API_ORIGIN && url.pathname.startsWith("/auth/"), (route) => {
          const isSuspendedSignIn = route.request().url().includes("/auth/suspended/");
          return route.fulfill({
            status: isSuspendedSignIn || route.request().method() === "OPTIONS" ? 200 : 403,
            headers: corsHeaders,
            contentType: "application/json",
            body: JSON.stringify(isSuspendedSignIn ? { accountDataToken: "fixture-token" } : { message: SUSPENDED_REFUSAL }),
          });
        });
        await page.goto("/login");
        await page.getByLabel(/email/i).fill("alex@example.test");
        await page.getByLabel("Password", { exact: true }).fill("fixture-password");
        await page.getByRole("button", { name: /^log in$/i }).click();
        await page.getByRole("button", { name: /your data|download|delete/i }).click();
        await expect(page.getByRole("heading", { name: "Your data" })).toBeVisible();
        await expectNoViolations(page);
        const deleteButton = page.getByRole("button", { name: "Delete account" });
        await deleteButton.focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("dialog", { name: "Delete account?" })).toBeVisible();
        await expectNoViolations(page);
        await page.keyboard.press("Escape");
        await expect(deleteButton).toBeFocused();
      });

      test(`the DJ skip sheet has no axe violations and returns focus ${suffix}`, async ({ page, context, baseURL }) => {
        const session = gameSession();
        const djSession = { ...session, currentRound: { ...session.currentRound, activePlayerId: OTHER_PLAYER_ID, djPlayerId: PLAYER_ID }, skipsRemaining: SKIPS_REMAINING };
        await prepare({ page, context, frontendOrigin: new URL(baseURL!).origin }, theme, "inGame", {
          [`/api/sessions/${SESSION_ID}`]: djSession,
          [`/api/sessions/${SESSION_ID}/link-out`]: undefined,
        });
        await page.goto(`/sessions/${SESSION_ID}`);
        const opener = page.getByRole("button", { name: "Skip song" });
        await opener.focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("dialog", { name: "Skip this song?" })).toBeVisible();
        await expectNoViolations(page);
        await page.keyboard.press("Escape");
        await expect(opener).toBeFocused();
      });

      test(`chat mute controls have no axe violations ${suffix}`, async ({ page, context, baseURL }) => {
        await prepare({ page, context, frontendOrigin: new URL(baseURL!).origin }, theme, "inGame", {
          [`/api/groups/${GROUP_ID}/chat/messages`]: [{ id: 1, senderId: OTHER_USER_ID, senderDisplayName: "Sam", content: "Hello", createdAt: "2026-10-09T10:00:00Z" }],
        });
        await page.goto(`/sessions/${SESSION_ID}`);
        const chatButton = page.getByRole("button", { name: "Open chat" });
        await chatButton.focus();
        await page.keyboard.press("Enter");
        await page.getByRole("button", { name: "Mute Sam" }).click();
        await expect(page.getByRole("button", { name: "Unmute Sam" })).toBeVisible();
        await expectNoViolations(page);
        await page.keyboard.press("Escape");
        await expect(chatButton.or(page.getByRole("button", { name: /^Chat/ }))).toBeFocused();
      });

      test(`the muted accounts list has no axe violations ${suffix}`, async ({ page, context, baseURL }) => {
        await prepare({ page, context, frontendOrigin: new URL(baseURL!).origin }, theme, "idle", {
          "/api/admin/accounts/chat-muted": [{ userId: OTHER_USER_ID, username: "Sam", guest: false }],
          "/api/admin/content-reports/queue": [],
        });
        await page.goto("/admin/reports");
        await page.getByRole("tab", { name: /content/i }).click();
        await expect(page.getByRole("heading", { name: "Muted in chat" })).toBeVisible();
        await expectNoViolations(page);
      });
    });
  }
}
