import { describe, expect, it } from "vitest";

import { resolvePictureUrl } from "@/lib/picture-url";
import { DEFAULT_API_URL } from "@/lib/security-headers";

const API_URL = process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL;

describe("resolvePictureUrl", () => {
  it("puts an uploaded picture on the server address and keeps its version", () => {
    expect(resolvePictureUrl("/api/pictures/7?version=3")).toBe(`${API_URL}/api/pictures/7?version=3`);
  });

  it("keeps a path with two leading slashes on the server address", () => {
    const resolvedUrl = resolvePictureUrl("//example.com/picture.png");

    expect(new URL(resolvedUrl ?? "").origin).toBe(new URL(API_URL).origin);
  });

  it("keeps a full web address", () => {
    expect(resolvePictureUrl("https://example.com/picture.png")).toBe("https://example.com/picture.png");
  });

  it.each([null, undefined, "", "javascript:alert(1)", "data:text/html,picture", "not an address"])(
    "refuses %s",
    (pictureUrl) => {
      expect(resolvePictureUrl(pictureUrl)).toBeNull();
    },
  );
});
