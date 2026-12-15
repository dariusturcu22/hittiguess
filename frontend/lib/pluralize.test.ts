import { describe, expect, it } from "vitest";

import { pluralize } from "./pluralize";

describe("pluralize", () => {
  it("uses the singular form for one and zero", () => {
    expect(pluralize(1, "song")).toBe("1 song");
    expect(pluralize(1, "minute")).toBe("1 minute");
    expect(pluralize(1, "card")).toBe("1 card");
  });

  it("uses the plural form for other counts", () => {
    expect(pluralize(0, "song")).toBe("0 songs");
    expect(pluralize(2, "minute")).toBe("2 minutes");
    expect(pluralize(12, "member")).toBe("12 members");
  });

  it("accepts an explicit plural", () => {
    expect(pluralize(2, "entry", "entries")).toBe("2 entries");
    expect(pluralize(1, "entry", "entries")).toBe("1 entry");
  });
});
