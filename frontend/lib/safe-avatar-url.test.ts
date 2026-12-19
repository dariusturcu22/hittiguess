import { describe, expect, it } from "vitest";

import { safeAvatarPreviewUrl } from "./safe-avatar-url";

describe("safeAvatarPreviewUrl", () => {
  it("accepts https and http image URLs", () => {
    expect(safeAvatarPreviewUrl("https://lh3.googleusercontent.com/photo.png")).toBe(
      "https://lh3.googleusercontent.com/photo.png",
    );
    expect(safeAvatarPreviewUrl(" http://example.com/avatar.jpg ")).toBe(
      "http://example.com/avatar.jpg",
    );
  });

  it("rejects empty strings and invalid URLs", () => {
    expect(safeAvatarPreviewUrl("")).toBeNull();
    expect(safeAvatarPreviewUrl("   ")).toBeNull();
    expect(safeAvatarPreviewUrl("not a url")).toBeNull();
  });

  it("rejects javascript and data URLs", () => {
    expect(safeAvatarPreviewUrl("javascript:alert(1)")).toBeNull();
    expect(safeAvatarPreviewUrl("data:image/svg+xml,<svg onload=alert(1)>")).toBeNull();
  });
});
