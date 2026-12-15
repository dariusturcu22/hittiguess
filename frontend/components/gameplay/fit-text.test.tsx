import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FitText } from "./fit-text";

const MINIMUM_FONT_PIXELS = 12;
const SMALL_AREA_HEIGHT_PIXELS = 30;
const SMALL_AREA_WIDTH_PIXELS = 80;
const OVERFLOWING_TEXT_PIXELS = 1000;

describe("FitText", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps the font size at or above 12px when the text cannot fit the area", () => {
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(SMALL_AREA_HEIGHT_PIXELS);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(SMALL_AREA_WIDTH_PIXELS);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(OVERFLOWING_TEXT_PIXELS);
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(OVERFLOWING_TEXT_PIXELS);

    render(<FitText text="A very long artist name that cannot fit" />);

    expect(screen.getByText("A very long artist name that cannot fit")).toHaveStyle({ fontSize: `${MINIMUM_FONT_PIXELS}px` });
  });
});
