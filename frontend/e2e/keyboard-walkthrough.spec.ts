import { expect, test, type Locator, type Page } from "@playwright/test";

import { GROUP_ID, mockApi, SESSION_ID, type SessionState } from "./support/route-api-mock";

const API_ORIGIN = new URL(process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080").origin;
const MAXIMUM_TAB_PRESSES = 80;
const FOCUS_LOOP_PRESSES = 40;
const SESSION_HINT_COOKIE = "session_hint";

async function open(page: Page, baseURL: string, sessionState: SessionState, path: string) {
  const frontendOrigin = new URL(baseURL).origin;
  await page.emulateMedia({ reducedMotion: "reduce" });
  if (sessionState !== "signedOut") {
    await page.context().addCookies([{ name: SESSION_HINT_COOKIE, value: "keyboard-fixture", url: frontendOrigin }]);
  }
  await mockApi(page, sessionState, frontendOrigin, API_ORIGIN);
  await page.goto(path);
}

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let pressCount = 0; pressCount < MAXIMUM_TAB_PRESSES; pressCount += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target, "reachable with the Tab key").toBeFocused();
}

test("the sign-up form is filled and sent with the keyboard", async ({ page, baseURL }) => {
  await open(page, baseURL!, "signedOut", "/register");
  const fields = page.locator("form input:visible");
  await expect(fields.first()).toBeVisible();
  await tabTo(page, fields.first());
  await page.keyboard.type("Alex");
  await tabTo(page, page.getByPlaceholder("you@example.com"));
  await page.keyboard.type("alex@example.test");
  await tabTo(page, page.getByRole("button", { name: "Create account" }));
});

test("a new playlist dialog opens, traps focus and returns it", async ({ page, baseURL }) => {
  await open(page, baseURL!, "idle", "/playlists");
  const opener = page.getByRole("button", { name: "New playlist" }).filter({ visible: true }).first();
  await tabTo(page, opener);
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New playlist" });
  await expect(dialog).toBeVisible();
  await page.keyboard.type("Keyboard mix");
  await tabTo(page, dialog.getByRole("button", { name: "Create" }));
  await page.keyboard.press("Tab");
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
});

test("the lobby settings button is reachable with the keyboard", async ({ page, baseURL }) => {
  await open(page, baseURL!, "inLobby", `/groups/${GROUP_ID}`);
  await tabTo(page, page.getByRole("button", { name: "Settings" }));
});

test("the lobby settings keep the focus while the DJ help opens and closes", async ({ page, baseURL }) => {
  await open(page, baseURL!, "inLobby", `/groups/${GROUP_ID}`);
  await tabTo(page, page.getByRole("button", { name: "Settings" }));
  await page.keyboard.press("Enter");
  const settings = page.getByRole("dialog", { name: "Settings" });
  await expect(settings).toBeVisible();
  await tabTo(page, page.getByRole("button", { name: "What the DJ choices mean" }));
  await expect(page.getByRole("tooltip")).toContainText("Rotating");
  for (let pressCount = 0; pressCount < FOCUS_LOOP_PRESSES; pressCount += 1) {
    await page.keyboard.press("Tab");
    await expect(settings.locator(":focus"), `focus after ${pressCount + 1} presses`).toHaveCount(1);
  }
});

test("a card is placed on the timeline with the keyboard", async ({ page, baseURL }) => {
  await open(page, baseURL!, "inGame", `/sessions/${SESSION_ID}`);
  await tabTo(page, page.getByRole("button", { name: "Your card. Choose a timeline position." }));
  await page.keyboard.press("Enter");
  const placedCard = page.getByRole("button", { name: /Your card, placed but not locked/ });
  await expect(placedCard).toBeVisible();
  await page.getByRole("button", { name: /^Place your card / }).first().focus();
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByRole("button", { name: "Lock in answer" }));
});

test("the results actions are reachable with the keyboard", async ({ page, baseURL }) => {
  await open(page, baseURL!, "inLobby", `/sessions/${SESSION_ID}/results`);
  await tabTo(page, page.getByRole("link", { name: "Play again" }));
});
