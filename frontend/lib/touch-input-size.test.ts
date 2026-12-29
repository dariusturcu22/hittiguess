import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
const viewportSource = readFileSync(join(process.cwd(), "app/layout.tsx"), "utf8");

describe("text fields on touch screens", () => {
  it("use at least 16px so a focused field does not zoom the page", () => {
    expect(stylesheet).toMatch(/@media \(pointer: coarse\) \{\s+input:not\([^)]*\),\s+textarea,\s+select \{\s+font-size: max\(16px, 1rem\) !important;/);
  });

  it("leave user zoom on", () => {
    expect(viewportSource).not.toMatch(/maximumScale|userScalable/);
  });
});
