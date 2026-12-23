import { mkdirSync } from "node:fs";
import path from "node:path";

import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

import { gameSession, GROUP_ID, mockApi, PLAYER_ID, SESSION_ID, type SessionState } from "./support/route-api-mock";
import { findHorizontalOverflow, waitForStableLayout } from "./support/layout-checks";

const API_ORIGIN = new URL(process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080").origin;
const SCREENSHOT_DIRECTORY = process.env.LAYOUT_SCREENSHOT_DIRECTORY;
const PHONE_HEIGHT = 844;
const PHONE_WIDTHS = [390, 360, 320];
const CONSENT_WIDTHS = [1440, 390];
const DJ_VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1366, height: 650 },
  { width: 390, height: PHONE_HEIGHT },
];
const SAME_LINE_TOLERANCE_PIXELS = 2;
const LEGAL_ROUTES = ["/privacy", "/terms", "/legal", "/copyright"];
const HEADER_WIDTHS = [390, 375, 360, 320];
const TWO_DIGIT_ROUND = 12;
const SUBSCRIPTION_ID_HEADER = "id:";

async function open(page: Page, context: BrowserContext, frontendOrigin: string, route: string, sessionState: SessionState, responses?: Record<string, unknown>) {
  if (sessionState !== "signedOut") {
    await context.addCookies([{ name: "session_hint", value: "layout-fixture", url: frontendOrigin }]);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockApi(page, sessionState, frontendOrigin, API_ORIGIN, { responses });
  if (sessionState === "inGame") await announceRoundStart(page);
  await page.goto(route);
}

// The turn notice shows only after a round event, so the broker sends one on subscription.
async function announceRoundStart(page: Page) {
  await page.routeWebSocket("**/ws", (socket) => {
    socket.onMessage((message) => {
      const frame = message.toString();
      const [command] = frame.split("\n");
      if (command === "CONNECT" || command === "STOMP") socket.send("CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0");
      const subscriptionId = frame.split("\n").find((line) => line.startsWith(SUBSCRIPTION_ID_HEADER))?.slice(SUBSCRIPTION_ID_HEADER.length);
      const destination = `/topic/sessions/${SESSION_ID}/round`;
      if (command === "SUBSCRIBE" && frame.includes(`destination:${destination}`)) {
        socket.send(`MESSAGE\ndestination:${destination}\nsubscription:${subscriptionId}\nmessage-id:1\n\n${JSON.stringify({ type: "ROUND_STARTED", sessionId: SESSION_ID })}\0`);
      }
    });
  });
}

async function capture(page: Page, name: string) {
  if (!SCREENSHOT_DIRECTORY) return;
  mkdirSync(SCREENSHOT_DIRECTORY, { recursive: true });
  await page.screenshot({ path: path.join(SCREENSHOT_DIRECTORY, `${name}.png`) });
}

async function box(locator: Locator) {
  await expect(locator).toBeVisible();
  return (await locator.boundingBox())!;
}

for (const width of PHONE_WIDTHS) {
  for (const screen of [
    { name: "game", route: `/sessions/${SESSION_ID}`, sessionState: "inGame" as const },
    { name: "lobby", route: `/groups/${GROUP_ID}`, sessionState: "inLobby" as const },
  ]) {
    test(`${screen.name} chat panel stays on screen at ${width}px`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width, height: PHONE_HEIGHT });
      await open(page, context, new URL(baseURL!).origin, screen.route, screen.sessionState);
      await page.getByRole("button", { name: /chat/i }).filter({ visible: true }).first().click();
      const panel = page.getByRole("complementary").filter({ has: page.getByLabel("Chat message") });
      await expect(panel).toBeVisible();
      await waitForStableLayout(page);
      await capture(page, `chat-${screen.name}-${width}`);
      const panelBox = await box(panel);
      expect(panelBox.x).toBeGreaterThanOrEqual(0);
      expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(width);
      expect(panelBox.y).toBeGreaterThanOrEqual(0);
    });
  }
}

// The period follows the last link on the same line only when the sentence is inline text.
async function expectFlowingSentence(label: Locator) {
  await expect(label).toBeVisible();
  const gap = await label.evaluate((element) => {
    const lastLink = Array.from(element.querySelectorAll("a")).at(-1)!;
    const linkRectangle = Array.from(lastLink.getClientRects()).at(-1)!;
    const range = document.createRange();
    range.selectNodeContents(lastLink.nextSibling!);
    const periodRectangle = range.getClientRects()[0];
    return { horizontal: periodRectangle.left - linkRectangle.right, vertical: periodRectangle.top - linkRectangle.top };
  });
  expect(Math.abs(gap.horizontal)).toBeLessThanOrEqual(SAME_LINE_TOLERANCE_PIXELS);
  expect(Math.abs(gap.vertical)).toBeLessThanOrEqual(SAME_LINE_TOLERANCE_PIXELS);
}

for (const width of CONSENT_WIDTHS) {
  test(`sign-up consent reads as one sentence at ${width}px`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, context, new URL(baseURL!).origin, "/register", "signedOut");
    const label = page.locator("label[for='register-accept-terms']");
    await label.scrollIntoViewIfNeeded();
    await waitForStableLayout(page);
    await capture(page, `consent-register-${width}`);
    await expectFlowingSentence(label);
  });

  test(`consent pop-up reads as one sentence at ${width}px`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, context, new URL(baseURL!).origin, "/playlists", "idle", {
      "/api/users/me": { id: 11, username: "Alex", provider: "LOCAL", role: "USER", termsAcceptanceRequired: true },
    });
    const label = page.locator("label[for='consent-gate-accept-terms']");
    await expect(label).toBeVisible();
    await waitForStableLayout(page);
    await capture(page, `consent-popup-${width}`);
    await expectFlowingSentence(label);
  });
}

for (const viewport of DJ_VIEWPORTS) {
  test(`remote DJ stage does not overlap at ${viewport.width}x${viewport.height}`, async ({ page, context, baseURL }) => {
    await page.setViewportSize(viewport);
    const session = gameSession();
    session.currentRound.djPlayerId = PLAYER_ID;
    session.currentRound.activePlayerId = session.players[1].id;
    await open(page, context, new URL(baseURL!).origin, `/sessions/${SESSION_ID}`, "inGame", {
      [`/api/sessions/${SESSION_ID}`]: session,
      [`/api/sessions/${SESSION_ID}/link-out`]: { roundId: session.currentRound.id, watchUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", artist: "Hidden artist", title: "Hidden track", releaseYear: 2014, color: "a6e3a1" },
    });

    const notice = page.getByText(/turn: get ready$/).filter({ visible: true }).first();
    await expect(notice).toBeVisible();
    const parts = {
      turnTag: page.locator("[data-turn-tag]"),
      notice: notice.locator("xpath=ancestor::div[1]"),
      songCard: page.getByRole("article").filter({ hasText: "Hidden track" }),
      youtube: page.getByRole("link", { name: "Open on YouTube to play" }),
      youtubeMusic: page.getByRole("link", { name: "Open in YouTube Music" }),
      skip: page.getByRole("button", { name: "Skip song" }),
      timelineFirst: page.getByRole("article").filter({ hasText: "First track" }),
      timelineSecond: page.getByRole("article").filter({ hasText: "Second track" }),
      players: page.getByRole("button", { name: /^Players/ }),
    };
    await expect(parts.songCard).toBeVisible();
    await waitForStableLayout(page);
    await capture(page, `dj-${viewport.width}x${viewport.height}`);

    const boxes: [string, NonNullable<Awaited<ReturnType<Locator["boundingBox"]>>>][] = [];
    for (const [name, locator] of Object.entries(parts)) boxes.push([name, await box(locator)]);
    const overlaps = boxes.flatMap(([firstName, first], firstIndex) =>
      boxes.slice(firstIndex + 1)
        .filter(([, second]) => first.x < second.x + second.width && second.x < first.x + first.width && first.y < second.y + second.height && second.y < first.y + first.height)
        .map(([secondName]) => `${firstName} overlaps ${secondName}`),
    );
    expect(overlaps).toEqual([]);
  });
}

for (const width of PHONE_WIDTHS) {
  for (const route of LEGAL_ROUTES) {
    test(`${route} fits at ${width}px`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width, height: PHONE_HEIGHT });
      await open(page, context, new URL(baseURL!).origin, route, "signedOut");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await waitForStableLayout(page);
      if (SCREENSHOT_DIRECTORY) {
        const table = page.locator("table").first();
        if (await table.count()) await table.scrollIntoViewIfNeeded();
        await capture(page, `legal-${route.slice(1)}-${width}`);
      }
      expect(await findHorizontalOverflow(page)).toEqual([]);
    });
  }
}

for (const width of HEADER_WIDTHS) {
  for (const roundNumber of [2, TWO_DIGIT_ROUND]) {
    test(`round ${roundNumber} title is clear of the header buttons at ${width}px`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width, height: PHONE_HEIGHT });
      const session = { ...gameSession(), currentRoundNumber: roundNumber };
      session.currentRound.roundNumber = roundNumber;
      await open(page, context, new URL(baseURL!).origin, `/sessions/${SESSION_ID}`, "inGame", { [`/api/sessions/${SESSION_ID}`]: session });
      const title = page.getByRole("heading", { name: `Round ${roundNumber}` });
      await expect(title).toBeVisible();
      await expect(page.getByRole("button", { name: "Leave game" })).toBeVisible();
      await expect(page.locator("[data-voice-toggle]")).toBeVisible();
      await waitForStableLayout(page);
      await capture(page, `header-round${roundNumber}-${width}`);
      const collisions = await title.evaluate((heading) => {
        const range = document.createRange();
        range.selectNodeContents(heading);
        const textRectangles = Array.from(range.getClientRects());
        return Array.from(document.querySelectorAll("button"))
          .filter((button) => {
            const buttonRectangle = button.getBoundingClientRect();
            return textRectangles.some((rectangle) => rectangle.left < buttonRectangle.right && buttonRectangle.left < rectangle.right && rectangle.top < buttonRectangle.bottom && buttonRectangle.top < rectangle.bottom);
          })
          .map((button) => button.getAttribute("aria-label") ?? button.textContent);
      });
      expect(collisions).toEqual([]);
    });
  }
}
