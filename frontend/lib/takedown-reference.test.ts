import { describe, expect, it } from "vitest";

import { takedownReference } from "./takedown-reference";

describe("takedownReference", () => {
  it("reads the id out of a playlist or song link", () => {
    expect(takedownReference("PLAYLIST", "https://hittiguess.com/playlists/12 ")).toBe("12");
    expect(takedownReference("SONG", "https://hittiguess.com/playlists/12/songs/34")).toBe("34");
  });

  it("keeps a typed id or username", () => {
    expect(takedownReference("SONG", " 34 ")).toBe("34");
    expect(takedownReference("PROFILE_PICTURES", "someone")).toBe("someone");
  });
});
