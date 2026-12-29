import { describe, expect, it } from "vitest";

import { buildLobbyModel, isTvUser, maximumGroupMembers, parseWinConditionDraft } from "./lobby-model";

const MEMBERS = [
  { id: 2, userId: 12, displayName: "Sam", isAdmin: false, joinedAt: "2026-01-02T00:00:00" },
  { id: 1, userId: 11, displayName: "Ana", isAdmin: true, joinedAt: "2026-01-01T00:00:00" },
];
const MIX = { id: 1, name: "Party mix", color: "cba6f7", songCount: 9, previewYoutubeIds: [] };
const CLASSICS = { id: 2, name: "Classics", color: "a6e3a1", songCount: 4, previewYoutubeIds: [] };

describe("buildLobbyModel", () => {
  it("orders members by join time and finds the current member and the admin", () => {
    const model = buildLobbyModel({ members: MEMBERS }, 12);

    expect(model.members.map((member) => member.displayName)).toEqual(["Ana", "Sam"]);
    expect(model.currentMember?.displayName).toBe("Sam");
    expect(model.isCurrentUserAdmin).toBe(false);
    expect(model.adminName).toBe("Ana");
  });

  it.each([
    { name: "no playlist", group: { playlists: [] }, label: "No playlist selected", songCount: null },
    { name: "one playlist", group: { playlists: [MIX] }, label: "Party mix", songCount: 9 },
    { name: "several playlists", group: { playlists: [MIX, CLASSICS] }, label: "2 playlists", songCount: 13 },
    { name: "a difficulty tier", group: { playlists: [MIX], difficultyTier: "HARD" as const }, label: "Hard difficulty", songCount: null },
  ])("summarizes $name", ({ group, label, songCount }) => {
    const { playlist } = buildLobbyModel(group, 11);

    expect(playlist.label).toBe(label);
    expect(playlist.songCount).toBe(songCount);
  });

  it("summarizes room mode with the stored DJ mode", () => {
    const model = buildLobbyModel({ playMode: "ROOM", djMode: "ROTATING", members: MEMBERS }, 12);

    expect(model.playModeSummary).toBe("Play mode: Room");
    expect(model.djModeSummary).toBe("DJ: Rotating");
  });

  it("summarizes remote mode with the stored DJ mode", () => {
    const model = buildLobbyModel({ playMode: "REMOTE", djMode: "FIXED", members: MEMBERS, fixedDjMemberId: 2 }, 12);

    expect(model.playModeSummary).toBe("Play mode: Remote");
    expect(model.djModeSummary).toBe("DJ: Fixed, Sam");
  });

  it("keeps the TV apart from the players", () => {
    const [firstMember] = MEMBERS;
    const group = { playMode: "ROOM" as const, members: MEMBERS, tvMemberId: firstMember?.id };
    const model = buildLobbyModel(group, 12);

    expect(model.tvMember).toEqual(firstMember);
    expect(model.players).toHaveLength(MEMBERS.length - 1);
    expect(model.players).not.toContainEqual(firstMember);
    expect(model.tvSummary).toBe(`TV: ${firstMember?.displayName}`);
    expect(isTvUser(group, firstMember?.userId)).toBe(true);
    expect(isTvUser(group, 999)).toBe(false);
  });

  it("counts every member as a player without a TV", () => {
    const model = buildLobbyModel({ playMode: "ROOM", members: MEMBERS }, 12);

    expect(model.players).toEqual(model.members);
    expect(model.tvSummary).toBeUndefined();
    expect(isTvUser({ members: MEMBERS }, 12)).toBe(false);
  });

  it("holds 16 members in room mode and 8 in remote mode", () => {
    expect(maximumGroupMembers("ROOM")).toBe(16);
    expect(maximumGroupMembers(undefined)).toBe(16);
    expect(maximumGroupMembers("REMOTE")).toBe(8);
  });

  it("keeps a typed win condition inside the limits", () => {
    expect(parseWinConditionDraft("", 20)).toBe(5);
    expect(parseWinConditionDraft("99", 15)).toBe(15);
    expect(parseWinConditionDraft("8", 15)).toBe(8);
  });
});
