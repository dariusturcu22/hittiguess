import { expect, test } from "@playwright/test";

const MINIMUM_CONTRAST = 3;

for (const theme of ["dark", "light"]) {
  test(`${theme}: the tick of Remember me stands out from its box`, async ({ page }, testInfo) => {
    await page.addInitScript((storedTheme) => localStorage.setItem("theme", storedTheme), theme);
    await page.goto("/login");
    const checkbox = page.getByRole("checkbox", { name: "Remember me" });
    await checkbox.click();
    await expect(checkbox).toBeChecked();

    const contrast = await checkbox.evaluate((box) => {
      const luminance = (color: string) => {
        const canvas = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
        canvas.fillStyle = color;
        canvas.fillRect(0, 0, 1, 1);
        const [red, green, blue] = Array.from(canvas.getImageData(0, 0, 1, 1).data, (channel) => {
          const share = channel / 255;
          return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      };
      const tick = box.querySelector("svg") as SVGElement;
      const [darker, lighter] = [luminance(getComputedStyle(tick).color), luminance(getComputedStyle(box).backgroundColor)].sort((first, second) => first - second);
      return (lighter + 0.05) / (darker + 0.05);
    });
    await page.screenshot({ path: testInfo.outputPath("remember-me.png") });
    await checkbox.screenshot({ path: testInfo.outputPath("tick.png"), animations: "disabled" });
    expect(contrast).toBeGreaterThanOrEqual(MINIMUM_CONTRAST);
  });
}
