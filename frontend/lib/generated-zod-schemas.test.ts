import { describe, expect, it } from "vitest";
import * as generatedSchemas from "@/hooks/zod";

describe("generated Zod schemas", () => {
  it("loads every generated schema module without regex syntax errors", () => {
    expect(generatedSchemas.UpdatePlaylistBody).toBeDefined();
  });

  it("validates approved playlist colors regardless of letter case", () => {
    expect(generatedSchemas.UpdatePlaylistBody.safeParse({ color: "cba6f7" }).success).toBe(true);
    expect(generatedSchemas.UpdatePlaylistBody.safeParse({ color: "CBA6F7" }).success).toBe(true);
    expect(generatedSchemas.UpdatePlaylistBody.safeParse({ color: "94E2d5" }).success).toBe(true);
    expect(generatedSchemas.UpdatePlaylistBody.safeParse({ color: "000000" }).success).toBe(false);
  });
});
