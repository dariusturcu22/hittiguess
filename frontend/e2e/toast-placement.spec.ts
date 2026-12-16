import { expect, test, type Locator, type Page } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "mobile", width: 390, height: 844 },
];

const API_ORIGIN_PATTERN = /^http:\/\/localhost:8080\//;
const MOCK_PLAYER = { id: 1, username: "player", email: "player@example.com", provider: "LOCAL", role: "USER" };

async function box(locator: Locator) {
  const boundingBox = await locator.boundingBox();
  expect(boundingBox).not.toBeNull();
  return boundingBox!;
}

async function expectNoOverlap(toast: Locator, control: Locator) {
  const toastBox = await box(toast);
  const controlBox = await box(control);
  const overlaps =
    toastBox.x < controlBox.x + controlBox.width &&
    controlBox.x < toastBox.x + toastBox.width &&
    toastBox.y < controlBox.y + controlBox.height &&
    controlBox.y < toastBox.y + toastBox.height;
  expect(overlaps).toBe(false);
}

// The slide-in animation moves the toast, so measuring waits for it to end.
async function settledToast(page: Page) {
  const toast = page.locator("[data-sonner-toast]");
  await expect(toast).toHaveCount(1);
  await expect(toast).toHaveAttribute("data-mounted", "true");
  await toast.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
  return toast;
}

for (const viewport of VIEWPORTS) {
  test(`an OAuth error shows one toast clear of the login controls on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/login?error=oauth_failed");

    const toast = await settledToast(page);
    await expect(toast).toContainText("Google sign-in failed.");
    await expect(toast.getByRole("button", { name: "Close toast" })).toBeVisible();

    await expectNoOverlap(toast, page.locator(".auth-theme-toggle"));
    await expectNoOverlap(toast, page.getByLabel("Email"));
    await expectNoOverlap(toast, page.getByLabel("Password", { exact: true }));
    await expectNoOverlap(toast, page.getByRole("button", { name: "Log in", exact: true }));
  });
}

test("a toast in the app shell stays between the side rails", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "session_hint", value: "1", url: baseURL }]);
  await page.route(API_ORIGIN_PATTERN, (route) =>
    route.fulfill({
      json: route.request().url().endsWith("/api/users/me") ? MOCK_PLAYER : {},
      headers: {
        "access-control-allow-origin": new URL(baseURL!).origin,
        "access-control-allow-credentials": "true",
      },
    }),
  );
  await page.goto("/settings");
  const username = page.getByLabel("Username", { exact: true });
  await expect(username).toHaveValue(MOCK_PLAYER.username);
  await username.fill("ab");
  await page.getByRole("button", { name: /save/i }).click();

  const toast = await settledToast(page);
  const rails = page.locator("[data-app-shell] > aside");
  await expect(rails).toHaveCount(2);
  for (const rail of await rails.all()) {
    await expectNoOverlap(toast, rail);
  }
});
