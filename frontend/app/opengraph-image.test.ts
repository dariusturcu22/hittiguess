// @vitest-environment node
import { describe, it, expect } from "vitest";

import OpenGraphImage, { size } from "./opengraph-image";
import JoinOpenGraphImage from "./(join)/opengraph-image";

const PNG_SIGNATURE_START = 1;
const PNG_SIGNATURE_END = 4;
const PNG_WIDTH_OFFSET = 16;
const PNG_HEIGHT_OFFSET = 20;

describe("share image rendering", () => {
  it("renders a PNG of the declared size with the bundled fonts", async () => {
    const response = await OpenGraphImage();
    const image = Buffer.from(await response.arrayBuffer());

    expect(image.subarray(PNG_SIGNATURE_START, PNG_SIGNATURE_END).toString("ascii")).toBe("PNG");
    expect(image.readUInt32BE(PNG_WIDTH_OFFSET)).toBe(size.width);
    expect(image.readUInt32BE(PNG_HEIGHT_OFFSET)).toBe(size.height);
  });

  it("uses the same image for invite links", () => {
    expect(JoinOpenGraphImage).toBe(OpenGraphImage);
  });
});
