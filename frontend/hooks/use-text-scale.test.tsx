import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { textScaleFromProbeHeight, useTextScale } from "./use-text-scale";

function Probe() {
  const { probeReference, textScale } = useTextScale();
  return <><span ref={probeReference}>x</span><output>{textScale}</output></>;
}

describe("useTextScale", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([[100, 1], [130, 1.3], [161, 1.6], [80, 1], [0, 1]])("reads a probe of %i pixels as a scale of %f", (probeHeight, expectedScale) => {
    expect(textScaleFromProbeHeight(probeHeight)).toBeCloseTo(expectedScale);
  });

  it("measures the probe once it is on the page", () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(160);
    render(<Probe />);

    expect(screen.getByRole("status")).toHaveTextContent("1.6");
  });
});
