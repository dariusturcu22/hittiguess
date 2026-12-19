import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FitText } from "./fit-text";

const DEFAULT_FONT_PIXELS = 20;
const MINIMUM_FONT_PIXELS = 4;
const AREA_HEIGHT_PIXELS = 70;
const AREA_WIDTH_PIXELS = 220;
const LINE_HEIGHT = 1.15;
const CHARACTER_WIDTH_RATIO = 0.6;
const SHORT_TEXT = "Torn";
const LONG_TITLE = "Several Species of Small Furry Animals Gathered Together in a Cave and Grooving with a Pict";
const SINGLE_LONG_WORD = "a".repeat(120);

function characterWidth(element: HTMLElement): number {
  return Number.parseFloat(element.style.fontSize) * CHARACTER_WIDTH_RATIO;
}

function longestWordLength(element: HTMLElement): number {
  return Math.max(...(element.textContent ?? "").split(" ").map((word) => word.length));
}

// A rough text layout: a fixed width per character, wrapped over as many lines as needed.
function stubTextLayout() {
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(AREA_HEIGHT_PIXELS);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(AREA_WIDTH_PIXELS);
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
    const textWidth = (this.textContent ?? "").length * characterWidth(this);
    return Math.ceil(textWidth / AREA_WIDTH_PIXELS) * Number.parseFloat(this.style.fontSize) * LINE_HEIGHT;
  });
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) {
    if (this.style.overflowWrap === "anywhere") return AREA_WIDTH_PIXELS;
    return Math.max(AREA_WIDTH_PIXELS, longestWordLength(this) * characterWidth(this));
  });
}

function renderText(text: string): HTMLElement {
  render(<FitText text={text} style={{ fontSize: `${DEFAULT_FONT_PIXELS}px` }} />);
  return screen.getByText(text);
}

function fontPixels(element: HTMLElement): number {
  return Number.parseFloat(element.style.fontSize);
}

describe("FitText", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps the default size of the box when the text fits", () => {
    stubTextLayout();

    expect(fontPixels(renderText(SHORT_TEXT))).toBe(DEFAULT_FONT_PIXELS);
  });

  it("shrinks long text below the default size until all of it fits", () => {
    stubTextLayout();

    const element = renderText(LONG_TITLE);

    expect(fontPixels(element)).toBeLessThan(DEFAULT_FONT_PIXELS);
    expect(fontPixels(element)).toBeGreaterThan(MINIMUM_FONT_PIXELS);
    expect(element.scrollHeight).toBeLessThanOrEqual(AREA_HEIGHT_PIXELS);
    expect(element.style.overflowWrap).toBe("normal");
  });

  it("breaks a word only when no size keeps it whole", () => {
    stubTextLayout();

    const element = renderText(SINGLE_LONG_WORD);

    expect(element.style.overflowWrap).toBe("anywhere");
    expect(element.scrollHeight).toBeLessThanOrEqual(AREA_HEIGHT_PIXELS);
  });

  it("leaves the size to the box while the box has no layout", () => {
    expect(renderText(LONG_TITLE).style.fontSize).toBe("");
  });
});
