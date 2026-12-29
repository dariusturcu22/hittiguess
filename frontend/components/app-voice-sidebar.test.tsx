import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppVoiceSidebar } from "./app-voice-sidebar";

const navigationState = vi.hoisted(() => ({ pathname: "/playlists" }));
vi.mock("next/navigation", () => ({ usePathname: () => navigationState.pathname }));

const joinVoice = vi.fn();
const leaveVoice = vi.fn();
const reportAudioCapability = vi.fn();
const startMicrophone = vi.fn(async () => true);
let groupMembers: Array<{ id: number; userId: number; displayName: string; isInVoice: boolean }> = [];
let hasGroup = true;
let groupPlayMode = "REMOTE";
// An empty `/api/groups/active` answer (HTTP 204) resolves to "", not undefined.
let emptyMembershipData = false;
const toggleMute = vi.fn();
const toggleDeafen = vi.fn();
const stopVoice = vi.fn();

vi.mock("@/hooks/generated/group-management/group-management", () => ({
  getGetActiveMembershipQueryKey: () => ["active-membership"],
  getGetGroupQueryKey: (groupId: number) => ["group", groupId],
  useGetActiveMembership: () => ({
    data: emptyMembershipData ? "" : hasGroup ? { id: 4, playMode: groupPlayMode, members: groupMembers } : undefined,
    isLoading: false,
  }),
  useJoinVoice: () => ({ mutate: joinVoice, isPending: false }),
  useLeaveVoice: () => ({ mutate: leaveVoice, isPending: false }),
  useReportAudioCapability: () => ({ mutate: reportAudioCapability }),
}));

vi.mock("@/hooks/generated/user-management/user-management", () => ({
  useGetCurrentUser: () => ({ data: { id: 11 } }),
}));

const voiceMeshState = vi.hoisted(() => ({ holdSignalling: false, isVoiceStarted: true }));

vi.mock("@/hooks/use-voice-mesh", () => ({
  useVoiceMesh: (_groupId: number, _userId: number | undefined, _members: unknown[], isSignalling: boolean) => ({
    // The signalling socket connects as soon as the sidebar asks for it, unless a test
    // holds it back to check the join waits for it.
    isSignalConnected: isSignalling && !voiceMeshState.holdSignalling,
    isVoiceStarted: voiceMeshState.isVoiceStarted,
    startMicrophone,
    stopVoice,
    toggleMute,
    toggleDeafen,
    isMuted: false,
    isDeafened: false,
    microphoneError: false,
    microphoneErrorMessage: null,
    localStatus: { isMuted: false, isDeafened: false, isSpeaking: false },
    memberStatuses: {},
  }),
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({
    invalidateQueries: vi.fn(),
  }),
}));

describe("AppVoiceSidebar", () => {
  beforeEach(() => {
    hasGroup = true;
    groupPlayMode = "REMOTE";
    emptyMembershipData = false;
    voiceMeshState.holdSignalling = false;
    voiceMeshState.isVoiceStarted = true;
    groupMembers = [{ id: 1, userId: 11, displayName: "Alex", isInVoice: true }];
    window.localStorage.clear();
    joinVoice.mockClear();
    leaveVoice.mockClear();
    reportAudioCapability.mockClear();
    startMicrophone.mockClear();
    startMicrophone.mockResolvedValue(true);
    toggleMute.mockClear();
    toggleDeafen.mockClear();
    stopVoice.mockClear();
  });

  it("exposes labeled voice controls that activate from the keyboard", async () => {
    render(<AppVoiceSidebar />);

    expect(screen.getByRole("button", { name: "Mute" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Deafen" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Leave voice" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Mute" }));
    fireEvent.click(screen.getByRole("button", { name: "Deafen" }));

    expect(toggleMute).toHaveBeenCalledOnce();
    expect(toggleDeafen).toHaveBeenCalledOnce();
  });

  it("reports the mute and deafen toggle states to assistive technology", async () => {
    render(<AppVoiceSidebar />);

    expect(screen.getByRole("button", { name: "Mute" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Deafen" })).toHaveAttribute("aria-pressed", "false");
  });

  it("labels the join action and starts the microphone before joining", async () => {
    groupMembers = [{ id: 1, userId: 11, displayName: "Alex", isInVoice: false }];
    render(<AppVoiceSidebar />);

    fireEvent.click(screen.getByRole("button", { name: "Join call" }));

    await waitFor(() => expect(startMicrophone).toHaveBeenCalledOnce());
    await waitFor(() => expect(joinVoice).toHaveBeenCalledWith({ groupId: 4 }, expect.anything()));
  });

  it("lists who is in the call before joining", () => {
    groupMembers = [
      { id: 1, userId: 11, displayName: "Alex", isInVoice: false },
      { id: 2, userId: 22, displayName: "Blair", isInVoice: true },
    ];
    render(<AppVoiceSidebar />);

    expect(screen.getByText("Blair")).toBeVisible();
    expect(screen.queryByText("Alex")).toBeNull();
    expect(screen.getByRole("button", { name: "Join call" })).toBeVisible();
  });

  it("puts the join slot first when nobody is in the call", () => {
    groupMembers = [{ id: 1, userId: 11, displayName: "Alex", isInVoice: false }];
    render(<AppVoiceSidebar />);

    const memberColumn = screen.getByRole("complementary", { name: "Voice sidebar" }).firstElementChild;
    expect(memberColumn?.firstElementChild).toContainElement(screen.getByRole("button", { name: "Join call" }));
    expect(screen.getByText("Join")).toBeVisible();
  });

  it("puts the join slot directly after the last member in the call", () => {
    groupMembers = [
      { id: 1, userId: 11, displayName: "Alex", isInVoice: false },
      { id: 2, userId: 22, displayName: "Blair", isInVoice: true },
      { id: 3, userId: 33, displayName: "Casey", isInVoice: true },
    ];
    render(<AppVoiceSidebar />);

    const memberColumn = screen.getByRole("complementary", { name: "Voice sidebar" }).firstElementChild;
    const joinSlot = screen.getByRole("button", { name: "Join call" }).parentElement;
    const slots = Array.from(memberColumn?.children ?? []);
    expect(slots.at(-1)).toBe(joinSlot);
    expect(slots.filter((slot) => slot !== joinSlot)).toHaveLength(2);
  });

  it("shows the rail with the join action outside a call on any page in a group", () => {
    groupMembers = [{ id: 1, userId: 11, displayName: "Alex", isInVoice: false }];
    render(<AppVoiceSidebar />);

    expect(screen.getByRole("complementary", { name: "Voice sidebar" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Join call" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /ollapse|Expand/ })).toBeNull();
  });

  it("hides the rail only when the user is in no group", () => {
    hasGroup = false;
    render(<AppVoiceSidebar />);

    expect(screen.queryByRole("complementary", { name: "Voice sidebar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Join call" })).toBeNull();
  });

  it("hides the rail for a room-mode group", () => {
    groupPlayMode = "ROOM";
    render(<AppVoiceSidebar />);

    expect(screen.queryByRole("complementary", { name: "Voice sidebar" })).toBeNull();
  });

  it("stops the microphone and hides the rail on an empty active-group answer", async () => {
    emptyMembershipData = true;
    render(<AppVoiceSidebar />);

    expect(screen.queryByRole("complementary", { name: "Voice sidebar" })).toBeNull();
    await waitFor(() => expect(stopVoice).toHaveBeenCalled());
  });

  it("keeps the full sidebar everywhere while in a call", () => {
    render(<AppVoiceSidebar />);

    expect(screen.getByRole("button", { name: "Leave voice" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /ollapse|Expand/ })).toBeNull();
  });

  it("announces the join only once its signalling socket is connected", async () => {
    groupMembers = [{ id: 1, userId: 11, displayName: "Alex", isInVoice: false }];
    voiceMeshState.holdSignalling = true;
    const { rerender } = render(<AppVoiceSidebar />);

    fireEvent.click(screen.getByRole("button", { name: "Join call" }));
    await waitFor(() => expect(startMicrophone).toHaveBeenCalledOnce());
    expect(joinVoice).not.toHaveBeenCalled();

    voiceMeshState.holdSignalling = false;
    rerender(<AppVoiceSidebar />);
    await waitFor(() => expect(joinVoice).toHaveBeenCalledWith({ groupId: 4 }, expect.anything()));
  });

  it("still joins the call as a listener when the microphone can't start", async () => {
    groupMembers = [{ id: 1, userId: 11, displayName: "Alex", isInVoice: false }];
    startMicrophone.mockResolvedValue(false);
    render(<AppVoiceSidebar />);

    fireEvent.click(screen.getByRole("button", { name: "Join call" }));

    await waitFor(() => expect(joinVoice).toHaveBeenCalledWith({ groupId: 4 }, expect.anything()));
  });

  it("says so and frees the microphone when the server refuses the join", async () => {
    groupMembers = [{ id: 1, userId: 11, displayName: "Alex", isInVoice: false }];
    joinVoice.mockImplementationOnce((_request: unknown, options: { onError: () => void; onSettled: () => void }) => {
      options.onError();
      options.onSettled();
    });
    render(<AppVoiceSidebar />);

    fireEvent.click(screen.getByRole("button", { name: "Join call" }));

    expect(await screen.findByText("Couldn't join the call. Try again.")).toBeVisible();
    expect(stopVoice).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Join call" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Join call" }));

    await waitFor(() => expect(joinVoice).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("Couldn't join the call. Try again.")).toBeNull();
  });

  it("keeps the same 76px width as the left sidebar in and out of a call", () => {
    groupMembers = [{ id: 1, userId: 11, displayName: "Alex", isInVoice: false }];
    const { unmount } = render(<AppVoiceSidebar />);
    expect(screen.getByRole("complementary", { name: "Voice sidebar" })).toHaveClass("w-[76px]");
    unmount();

    groupMembers = [{ id: 1, userId: 11, displayName: "Alex", isInVoice: true }];
    render(<AppVoiceSidebar />);
    expect(screen.getByRole("complementary", { name: "Voice sidebar" })).toHaveClass("w-[76px]");
  });

  it("scales its rail height with the sidebar height steps", () => {
    groupMembers = [{ id: 1, userId: 11, displayName: "Alex", isInVoice: false }];
    render(<AppVoiceSidebar />);
    const rail = screen.getByRole("complementary", { name: "Voice sidebar" });

    expect(rail.className).toContain("h-full");
    expect(rail.className).toContain("min-h-0");
    expect(rail.className).toContain("short:py-4");
    expect(rail.className).toContain("very-short:py-3");
  });

  it("clears a stale in-call listing when this browser never opened its audio", () => {
    voiceMeshState.isVoiceStarted = false;
    render(<AppVoiceSidebar />);

    expect(leaveVoice).toHaveBeenCalledOnce();
    expect(leaveVoice).toHaveBeenCalledWith({ groupId: 4 }, expect.anything());
  });

  it("keeps a call this browser actually started", () => {
    render(<AppVoiceSidebar />);

    expect(leaveVoice).not.toHaveBeenCalled();
  });

  it("waits for the current user to be a member before reporting capability", () => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36");
    groupMembers = [{ id: 2, userId: 22, displayName: "Blair", isInVoice: false }];
    const { rerender } = render(<AppVoiceSidebar />);

    expect(reportAudioCapability).not.toHaveBeenCalled();

    groupMembers = [
      { id: 2, userId: 22, displayName: "Blair", isInVoice: false },
      { id: 3, userId: 11, displayName: "Alex", isInVoice: false },
    ];
    rerender(<AppVoiceSidebar />);

    expect(reportAudioCapability).toHaveBeenCalledOnce();
    expect(reportAudioCapability).toHaveBeenCalledWith({ groupId: 4, data: { canShareAudio: true } });
  });

  it("reports once per group whether this browser can capture audio", () => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)");
    const { rerender } = render(<AppVoiceSidebar />);
    rerender(<AppVoiceSidebar />);

    expect(reportAudioCapability).toHaveBeenCalledOnce();
    expect(reportAudioCapability).toHaveBeenCalledWith({ groupId: 4, data: { canShareAudio: false } });
  });

  it("reports that a desktop Chromium browser can capture audio", () => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36");
    render(<AppVoiceSidebar />);

    expect(reportAudioCapability).toHaveBeenCalledWith({ groupId: 4, data: { canShareAudio: true } });
  });

  it("reports that desktop Firefox cannot capture audio", () => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0");
    render(<AppVoiceSidebar />);

    expect(reportAudioCapability).toHaveBeenCalledWith({ groupId: 4, data: { canShareAudio: false } });
  });
});

describe("AppVoiceSidebar on the group page", () => {
  beforeEach(() => {
    hasGroup = true;
    emptyMembershipData = false;
    voiceMeshState.isVoiceStarted = true;
    groupMembers = [{ id: 1, userId: 11, displayName: "Alex", isInVoice: true }];
  });

  it("opens the rail as a drawer from a button that counts the call", () => {
    navigationState.pathname = "/groups/4";
    render(<AppVoiceSidebar />);
    const rail = screen.getByRole("complementary", { name: "Voice sidebar" });
    const toggle = screen.getByRole("button", { name: "Voice, 1 in the call" });

    expect(toggle.className).toContain("lobby-rail-toggle");
    expect(rail).toHaveAttribute("data-open", "false");

    fireEvent.click(toggle);
    expect(rail).toHaveAttribute("data-open", "true");
    fireEvent.click(screen.getByRole("button", { name: "Close voice overlay" }));
    expect(rail).toHaveAttribute("data-open", "false");
  });

  it("adds the drawer button on the results page only while a call is running", () => {
    navigationState.pathname = "/sessions/9/results";
    const { rerender } = render(<AppVoiceSidebar />);
    expect(screen.getByRole("button", { name: "Voice, 1 in the call" }).className).toContain("bottom-3.5");

    groupMembers = [{ id: 1, userId: 11, displayName: "Alex", isInVoice: false }];
    rerender(<AppVoiceSidebar />);
    expect(screen.queryByRole("button", { name: /^Voice(,|$)/ })).toBeNull();
  });

  it("adds no drawer button on other pages", () => {
    navigationState.pathname = "/playlists";
    render(<AppVoiceSidebar />);

    expect(screen.queryByRole("button", { name: /^Voice(,|$)/ })).toBeNull();
  });
});

describe("AppVoiceSidebar on a phone", () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    hasGroup = true;
    groupPlayMode = "REMOTE";
    emptyMembershipData = false;
    voiceMeshState.holdSignalling = false;
    voiceMeshState.isVoiceStarted = true;
    groupMembers = [
      { id: 1, userId: 11, displayName: "Alex", isInVoice: true },
      { id: 2, userId: 22, displayName: "Blair", isInVoice: true },
    ];
    window.localStorage.clear();
    window.matchMedia = ((query: string) => ({
      matches: query.includes("767"),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  it("shows a voice pill instead of the side rail and opens the voice sheet", () => {
    render(<AppVoiceSidebar />);

    expect(screen.queryByRole("complementary", { name: "Voice sidebar" })).toBeNull();
    const pill = screen.getByRole("button", { name: "Voice, 2 in the call" });
    expect(pill).toHaveAttribute("data-voice-toggle");

    fireEvent.click(pill);

    expect(screen.getByRole("dialog", { name: "Voice" })).toBeVisible();
    expect(screen.getByText("Alex (you)")).toBeVisible();
    expect(screen.getByText("Blair")).toBeVisible();
    expect(screen.getByRole("button", { name: "Mute" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Deafen" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Leave voice" })).toBeVisible();
  });

  it("opens the voice settings sheet from the voice sheet", () => {
    render(<AppVoiceSidebar />);

    fireEvent.click(screen.getByRole("button", { name: "Voice, 2 in the call" }));
    fireEvent.click(screen.getByRole("button", { name: "Voice settings" }));

    expect(screen.getByRole("dialog", { name: "Voice settings" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Voice settings" })).toBeVisible();
  });

  it("offers Join call in the sheet when not in a call", async () => {
    groupMembers = [{ id: 1, userId: 11, displayName: "Alex", isInVoice: false }];
    render(<AppVoiceSidebar />);

    fireEvent.click(screen.getByRole("button", { name: "Voice" }));
    fireEvent.click(screen.getByRole("button", { name: "Join call" }));

    await waitFor(() => expect(startMicrophone).toHaveBeenCalledOnce());
    await waitFor(() => expect(joinVoice).toHaveBeenCalledWith({ groupId: 4 }, expect.anything()));
  });
});
