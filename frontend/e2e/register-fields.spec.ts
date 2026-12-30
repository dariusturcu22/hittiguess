import { expect, test } from "@playwright/test";

const PHONE = { width: 360, height: 740 };

test("the two password boxes stay in line when one shows an error", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/register");
  const password = page.getByRole("textbox", { name: "Password", exact: true });
  const repeated = page.getByRole("textbox", { name: "Repeat it" });
  await password.fill("a-long-password");
  await repeated.fill("another-password");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Passwords do not match")).toBeVisible();

  const passwordBox = await password.boundingBox();
  const repeatedBox = await repeated.boundingBox();
  expect(repeatedBox?.y).toBe(passwordBox?.y);
});
