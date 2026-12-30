import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const toastMocks = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock("sonner", () => ({
  toast: toastMocks,
}));

import GroupLobbyPage from "./page";

const GROUP_PARAMS = Promise.resolve({ groupId: "1" });

const startSessionMutate = vi.fn();
let lobbySearchParams = new URLSearchParams();

const updateSettingsMutate = vi.fn();
const leaveMutate = vi.fn();
const removeMemberMutate = vi.fn();
const promoteMemberMutate = vi.fn();
let lobbyMembers = [
  { id: 1, userId: 11, displayName: "Admin", isAdmin: true, isConnected: true },
  { id: 2, userId: 12, displayName: "Sam", isAdmin: false, isConnected: true },
];

// One router for the whole file: next/navigation's useRouter returns a stable instance,
// and a fresh object per render would change every callback that depends on it.
const routerMock = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
const lobbyState = vi.hoisted(() => ({
  status: "OPEN",
  cachedSessionId: undefined as number | undefined,
  isSessionRefetching: false,
  playMode: "REMOTE",
  djMode: "ROTATING",
  fixedDjMemberId: undefined as number | undefined,
  tvMemberId: undefined as number | undefined,
  unreadChatCount: 0,
  playlists: [] as { id: number; name: string; songCount: number }[],
}));
const lobbyQueryState = vi.hoisted(() => ({
  isLoading: false,
  isError: false,
  hasCachedData: false,
  error: undefined as unknown,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
  usePathname: () => "/groups/1",
  useSearchParams: () => lobbySearchParams,
}));

vi.mock("@/hooks/generated/group-management/group-management", () => ({
  getGetGroupQueryKey: (groupId: number) => [`/api/groups/${groupId}`],
  getGetActiveMembershipQueryKey: () => ["/api/users/me/active-group"],
  useGetGroup: () => ({
    data: lobbyQueryState.isLoading || (lobbyQueryState.isError && !lobbyQueryState.hasCachedData) ? undefined : {
      id: 1,
      status: lobbyState.status,
      playMode: lobbyState.playMode,
      djMode: lobbyState.djMode,
      fixedDjMemberId: lobbyState.fixedDjMemberId,
      tvMemberId: lobbyState.tvMemberId,
      winConditionCardCount: 5,
      joinCode: "ABCD",
      inviteCode: "invite-code",
      members: lobbyMembers,
      playlists: lobbyState.playlists,
    },
    isLoading: lobbyQueryState.isLoading,
    isError: lobbyQueryState.isError,
    error: lobbyQueryState.error,
  }),
  useLeaveGroup: () => ({ mutate: leaveMutate, isPending: false }),
  useRemoveMember: () => ({ mutate: removeMemberMutate, isPending: false }),
  usePromoteMember1: () => ({ mutate: promoteMemberMutate, isPending: false }),
  useStartGameSession: () => ({ mutate: startSessionMutate, isPending: false }),
  useUpdateGroupSettings: () => ({ mutate: updateSettingsMutate, isPending: false }),
}));

const currentUserState = { remotePlayModeAllowed: true };

vi.mock("@/hooks/generated/user-management/user-management", () => ({
  useGetCurrentUser: () => ({ data: { id: 11, remotePlayModeAllowed: currentUserState.remotePlayModeAllowed } }),
  useGetUserPlaylists: () => ({
    data: [{ id: 21, name: "Party mix", color: "cba6f7", songCount: 9, previewYoutubeIds: [] }],
  }),
}));

vi.mock("@/hooks/generated/playlist-management/playlist-management", () => ({
  useGetPlaylist: () => ({ data: undefined }),
}));

vi.mock("@/hooks/generated/game-session/game-session", () => ({
  useGetActiveSessionForGroup: () => ({
    data: lobbyState.cachedSessionId === undefined ? undefined : { id: lobbyState.cachedSessionId },
    isSuccess: lobbyState.cachedSessionId !== undefined,
    isFetchedAfterMount: true,
    isFetching: lobbyState.isSessionRefetching,
  }),
}));

vi.mock("@/hooks/use-group-realtime", () => ({
  useGroupRealtime: () => ({ connectionState: "connected", sendChat: vi.fn(() => true), unreadChatCount: lobbyState.unreadChatCount }),
}));

const songCheckState = vi.hoisted(() => ({
  isEnabled: false,
  data: undefined as { availableSongCount: number; requiredSongCount: number; playerCount: number; enoughSongs: boolean } | undefined,
}));

vi.mock("@/hooks/use-group-song-check", () => ({
  useGroupSongCheck: (_groupId: number, _group: unknown, isEnabled: boolean) => {
    songCheckState.isEnabled = isEnabled;
    return { data: isEnabled ? songCheckState.data : undefined };
  },
  useSongChoiceCheck: () => ({ songCheck: undefined, error: null }),
}));

vi.mock("@/components/group-chat-overlay", () => ({
  GroupChatOverlay: () => <aside aria-label="Chat" />,
}));

const stopSongCapture = vi.hoisted(() => vi.fn());

vi.mock("@/components/audio-check/audio-check-route", () => ({
  AudioCheckRoute: ({ groupId }: { groupId: number }) => <section aria-label={`Audio check for group ${groupId}`} />,
}));

vi.mock("@/lib/song-capture", () => ({ stopSongCapture }));

async function renderPage() {
  const queryClient = new QueryClient();
  await act(async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <GroupLobbyPage params={GROUP_PARAMS} />
      </QueryClientProvider>,
    );
  });
}

const PLAYLIST_BUTTON = { name: /Choose the music/ };
const DESKTOP_WIDTH_PIXELS = 1024;
const MENU_OPEN_ATTEMPTS = 3;
const PHONE_WIDTH_PIXELS = 390;

// In jsdom, Radix closes the first menu opened after another one in the same file, so opening is retried.
async function openPlayerMenu(displayName: string) {
  const name = new RegExp(`^${displayName}.*options$`);
  for (let attempt = 0; attempt < MENU_OPEN_ATTEMPTS && !screen.queryByRole("menu"); attempt += 1) {
    fireEvent.keyDown(screen.getByRole("button", { name, hidden: true }), { key: "ArrowDown" });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  }
}

async function choosePlayerAction(displayName: string, action: string) {
  await openPlayerMenu(displayName);
  fireEvent.click(screen.getByRole("menuitem", { name: action }));
}

describe("GroupLobbyPage start options", () => {
  it("requires confirmation and refreshes admin permissions after transfer", async () => {
    promoteMemberMutate.mockImplementation((_arguments, options) => options.onSuccess({ id: 1, members: lobbyMembers.map((member) => ({ ...member, isAdmin: member.userId === 12 })) }));
    await renderPage();
    expect(screen.queryByRole("button", { name: /^Admin.*options$/ })).not.toBeInTheDocument();
    await choosePlayerAction("Sam", "Make host");
    expect(promoteMemberMutate).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Make host" }));
    expect(promoteMemberMutate).toHaveBeenCalledWith({ groupId: 1, memberId: 2 }, expect.anything());
    await waitFor(() => expect(toastMocks.success).toHaveBeenCalledWith("Host changed"));
  });

  it("keeps the confirmation open and reports a failed transfer", async () => {
    promoteMemberMutate.mockImplementation((_arguments, options) => options.onError({ response: { data: { message: "Only the host can do this" } } }));
    await renderPage();
    await choosePlayerAction("Sam", "Make host");
    fireEvent.click(await screen.findByRole("button", { name: "Make host" }));
    const dialog = within(screen.getByRole("alertdialog"));
    expect(dialog.getByRole("alert")).toHaveTextContent("Only the host can do this");
    expect(toastMocks.error).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Make host" })).toBeVisible();

    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await choosePlayerAction("Sam", "Make host");
    expect(within(screen.getByRole("alertdialog")).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("hides transfer controls from non-admin members", async () => {
    lobbyMembers = lobbyMembers.map((member) => ({ ...member, isAdmin: member.userId === 12 }));
    await renderPage();
    await openPlayerMenu("Sam");
    expect(screen.queryByRole("menuitem", { name: "Make host" })).not.toBeInTheDocument();
  });
  beforeEach(() => {
    lobbyState.status = "OPEN";
    lobbyState.isSessionRefetching = false;
    lobbyState.cachedSessionId = undefined;
    lobbyState.playMode = "REMOTE";
    lobbyState.djMode = "ROTATING";
    lobbyState.fixedDjMemberId = undefined;
    lobbyState.playlists = [];
    songCheckState.data = undefined;
    lobbyState.tvMemberId = undefined;
    currentUserState.remotePlayModeAllowed = true;
    routerMock.replace.mockClear();
    startSessionMutate.mockReset();
    updateSettingsMutate.mockReset();
    leaveMutate.mockReset();
    removeMemberMutate.mockReset();
    lobbySearchParams = new URLSearchParams();
    lobbyMembers = [
      { id: 1, userId: 11, displayName: "Admin", isAdmin: true, isConnected: true },
      { id: 2, userId: 12, displayName: "Sam", isAdmin: false, isConnected: true },
    ];
    updateSettingsMutate.mockImplementation((_args, options) => options?.onSuccess?.({}));
    toastMocks.success.mockReset();
    toastMocks.error.mockReset();
  });

  it("asks for songs before Start game when no playlist is chosen", async () => {
    songCheckState.data = { availableSongCount: 0, requiredSongCount: 10, playerCount: 2, enoughSongs: false };
    await renderPage();

    expect(screen.getByText("Choose your songs before you start.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Choose songs" }));
    expect(screen.getByRole("dialog", { name: "Choose songs" })).toBeVisible();
  });

  it("says how many songs are missing when the playlist is too small", async () => {
    lobbyState.playlists = [{ id: 21, name: "Party mix", songCount: 9 }];
    songCheckState.data = { availableSongCount: 8, requiredSongCount: 10, playerCount: 2, enoughSongs: false };
    await renderPage();

    expect(screen.getByText("You could run out of songs. 2 players need 10 songs, and you have 8.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Choose more songs" }));
    expect(screen.getByRole("dialog", { name: "Choose songs" })).toBeVisible();
  });

  it("shows no song warning when there are enough songs", async () => {
    lobbyState.playlists = [{ id: 21, name: "Party mix", songCount: 40 }];
    songCheckState.data = { availableSongCount: 40, requiredSongCount: 10, playerCount: 2, enoughSongs: true };
    await renderPage();

    expect(screen.queryByText(/run out of songs|Choose your songs/)).not.toBeInTheDocument();
  });

  it("does not ask or warn a guest about songs", async () => {
    lobbyMembers = lobbyMembers.map((member) => ({ ...member, isAdmin: member.userId === 12 }));
    songCheckState.data = { availableSongCount: 0, requiredSongCount: 10, playerCount: 2, enoughSongs: false };
    await renderPage();

    expect(songCheckState.isEnabled).toBe(false);
    expect(screen.queryByText(/Choose your songs/)).not.toBeInTheDocument();
  });

  it("stays in the reopened lobby when a finished game's session is still cached", async () => {
    lobbyState.cachedSessionId = 44;
    await renderPage();

    expect(routerMock.replace).not.toHaveBeenCalledWith("/sessions/44");
  });

  it("waits for the current game when the previous one is still cached", async () => {
    lobbyState.cachedSessionId = 44;
    lobbyState.status = "LOCKED";
    lobbyState.isSessionRefetching = true;
    await renderPage();
    expect(routerMock.replace).not.toHaveBeenCalled();
    cleanup();

    lobbyState.cachedSessionId = 45;
    lobbyState.isSessionRefetching = false;
    await renderPage();
    expect(routerMock.replace).toHaveBeenCalledWith("/sessions/45");
  });

  it("shows the audio check instead of the lobby while the group checks audio", async () => {
    stopSongCapture.mockClear();
    lobbyState.status = "AUDIO_CHECK";
    await renderPage();

    expect(screen.getByLabelText("Audio check for group 1")).toBeVisible();
    expect(screen.queryByRole("button", PLAYLIST_BUTTON)).toBeNull();
    expect(stopSongCapture).not.toHaveBeenCalled();
  });

  it("stops a share left over from a cancelled audio check once the group is back in its lobby", async () => {
    stopSongCapture.mockClear();
    await renderPage();

    expect(stopSongCapture).toHaveBeenCalled();
  });

  it("shows the lobby loader, not the lobby, while joining a locked group's game", async () => {
    lobbyState.status = "LOCKED";
    lobbyState.cachedSessionId = 44;
    await renderPage();

    expect(routerMock.replace).toHaveBeenCalledWith("/sessions/44");
    expect(screen.getByLabelText("Loading lobby")).toBeVisible();
    expect(screen.queryByRole("button", PLAYLIST_BUTTON)).toBeNull();
  });

  it("shows only the code and the players on the TV", async () => {
    lobbyState.playMode = "ROOM";
    lobbyState.tvMemberId = 1;
    await renderPage();

    expect(screen.getByRole("img", { name: "Code ABCD" })).toBeVisible();
    expect(screen.getByText("Sam")).toBeVisible();
    expect(screen.queryByText("Admin")).toBeNull();
    expect(screen.queryByRole("button", { name: "Start game" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Settings" })).toBeNull();
  });

  it("opens the TV screen of the game on the TV", async () => {
    lobbyState.playMode = "ROOM";
    lobbyState.tvMemberId = 1;
    lobbyState.status = "LOCKED";
    lobbyState.cachedSessionId = 44;
    await renderPage();

    expect(routerMock.replace).toHaveBeenCalledWith("/sessions/44/tv");
  });

  it("does not count the TV towards the players that a game needs", async () => {
    lobbyState.playMode = "ROOM";
    lobbyState.tvMemberId = 2;
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Start game" }));

    expect(startSessionMutate).not.toHaveBeenCalled();
    expect(screen.queryByText("Sam")).toBeNull();
  });

  it("saves the difficulty without starting", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", PLAYLIST_BUTTON));
    fireEvent.click(screen.getByRole("radio", { name: /^Medium/ }));
    fireEvent.click(screen.getByRole("button", { name: "Use Medium" }));
    expect(updateSettingsMutate).toHaveBeenCalledWith(
      { groupId: 1, data: { difficultyTier: "MEDIUM" } }, expect.anything(),
    );
    expect(startSessionMutate).not.toHaveBeenCalled();
    expect(screen.queryByText("Song One")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    expect(startSessionMutate).toHaveBeenCalledWith({ groupId: 1 }, expect.anything());
  });

  it("saves chosen playlists without starting", async () => {
    startSessionMutate.mockImplementation((_args, options) => options?.onSuccess?.({}));
    await renderPage();

    fireEvent.click(screen.getByRole("button", PLAYLIST_BUTTON));
    fireEvent.click(screen.getByRole("button", { name: /^Playlists/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Party mix/ }));
    fireEvent.click(screen.getByRole("button", { name: "Use 1 playlist" }));

    expect(updateSettingsMutate).toHaveBeenCalledWith(
      { groupId: 1, data: { playlistIds: [21], confirmedYearsOnly: false } },
      expect.anything(),
    );
    expect(startSessionMutate).not.toHaveBeenCalled();
  });

  it("saves the playlist from the link at once, without the pop-up", async () => {
    lobbySearchParams = new URLSearchParams("playlist=21");
    await renderPage();

    expect(updateSettingsMutate).toHaveBeenCalledTimes(1);
    expect(updateSettingsMutate).toHaveBeenCalledWith(
      { groupId: 1, data: { playlistIds: [21] } },
      expect.anything(),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(routerMock.replace).toHaveBeenCalledWith("/groups/1", { scroll: false });
  });

  it("opens the pop-up with the playlist ticked when saving it fails", async () => {
    updateSettingsMutate.mockImplementationOnce((_input, options) => options.onError(new Error("network failure")));
    lobbySearchParams = new URLSearchParams("playlist=21");
    await renderPage();

    expect(screen.getByRole("checkbox", { name: /Party mix/ })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not change the songs for a player who is not the host", async () => {
    lobbySearchParams = new URLSearchParams("playlist=21");
    const hostMembers = lobbyMembers;
    lobbyMembers = hostMembers.map((member) => ({ ...member, isAdmin: member.userId !== 11 }));
    await renderPage();
    lobbyMembers = hostMembers;

    expect(updateSettingsMutate).not.toHaveBeenCalled();
  });

  it("shows the stored DJ mode in the lobby", async () => {
    await renderPage();

    expect(screen.getByText("DJ: Rotating")).toBeVisible();
  });

  it("shows a fixed DJ mode with the first member as DJ when none was chosen", async () => {
    lobbyState.djMode = "FIXED";
    await renderPage();

    expect(screen.getByText("DJ: Fixed, first to join")).toBeVisible();
  });

  it("names the chosen fixed DJ in the lobby", async () => {
    lobbyState.djMode = "FIXED";
    lobbyState.fixedDjMemberId = 2;
    await renderPage();

    expect(screen.getByText("DJ: Fixed, Sam")).toBeVisible();
  });

  it("saves a fixed DJ choice from settings", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Fixed" }));
    fireEvent.click(screen.getByRole("button", { name: "Choose player" }));
    fireEvent.click(screen.getByRole("radio", { name: "Sam" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(updateSettingsMutate).toHaveBeenCalledWith(
      {
        groupId: 1,
        data: { playMode: "REMOTE", djMode: "FIXED", winConditionCardCount: 5, fixedDjMemberId: 2, tvEnabled: false, tvMemberId: undefined },
      },
      expect.anything(),
    );
    expect(toastMocks.success).toHaveBeenCalledWith("Settings saved");
  });

  it("saves rotating without the fixed DJ of a member who has since left", async () => {
    lobbyState.fixedDjMemberId = 999;
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(updateSettingsMutate).toHaveBeenCalledWith(
      { groupId: 1, data: { playMode: "REMOTE", djMode: "ROTATING", winConditionCardCount: 5, fixedDjMemberId: undefined, tvEnabled: false, tvMemberId: undefined } },
      expect.anything(),
    );
  });

  it("saves room play mode and keeps the DJ mode controls", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Room" }));

    expect(screen.getByRole("group", { name: "DJ" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(updateSettingsMutate).toHaveBeenCalledWith(
      {
        groupId: 1,
        data: { playMode: "ROOM", djMode: "ROTATING", winConditionCardCount: 5, fixedDjMemberId: undefined, tvEnabled: false, tvMemberId: undefined },
      },
      expect.anything(),
    );
  });

  it("offers no remote option when the account is not allowlisted", async () => {
    currentUserState.remotePlayModeAllowed = false;
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));

    expect(screen.queryByRole("group", { name: "Where you play" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remote" })).toBeNull();
  });

  it("disables the remote option once the group is past the remote limit", async () => {
    lobbyState.playMode = "ROOM";
    lobbyMembers = Array.from({ length: 9 }, (_, index) => ({ id: index + 1, userId: index + 11, displayName: `Player ${index + 1}`, isAdmin: index === 0, isConnected: true }));
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByText("Remote play holds at most 8 players.")).toBeVisible();

    expect(screen.getByRole("button", { name: "Remote" })).toBeDisabled();
  });

  it("shows room mode to guests with the DJ mode line", async () => {
    lobbyState.playMode = "ROOM";
    lobbyState.djMode = "FIXED";
    lobbyMembers = lobbyMembers.map((member) => ({ ...member, isAdmin: member.userId === 12 }));
    await renderPage();

    expect(screen.getByText("Where you play: Room")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const settings = screen.getByRole("dialog", { name: "Settings" });
    expect(within(settings).getByText("Where you play: Room")).toBeVisible();
    expect(within(settings).getByText(/^DJ:/)).toBeVisible();
  });

  it("hides the desktop-only notice and audio share warning in room mode", async () => {
    const originalWidth = window.innerWidth;
    lobbyState.playMode = "ROOM";
    window.innerWidth = PHONE_WIDTH_PIXELS;
    try {
      await renderPage();

      expect(screen.queryByTestId("phone-remote-notice")).toBeNull();
      expect(screen.queryByText(/can't share the song's audio/)).toBeNull();
    } finally {
      window.innerWidth = originalWidth;
    }
  });

  it("shows the min-players popup only when starting below the minimum", async () => {
    lobbyMembers = [
      { id: 1, userId: 11, displayName: "Admin", isAdmin: true, isConnected: true },
    ];
    await renderPage();

    expect(screen.queryByText("Not enough players")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Start game" }));

    expect(screen.getByText("Not enough players")).toBeVisible();
    expect(startSessionMutate).not.toHaveBeenCalled();
  });

  it("clamps Cards to win to the server minimum and maximum", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const winConditionInput = screen.getByRole("spinbutton", { name: "Cards to win" });

    fireEvent.change(winConditionInput, { target: { value: "2" } });
    fireEvent.blur(winConditionInput);
    expect(winConditionInput).toHaveValue(5);

    fireEvent.change(winConditionInput, { target: { value: "99" } });
    fireEvent.blur(winConditionInput);
    expect(winConditionInput).toHaveValue(20);
    expect(screen.getByText("5 to 20")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(updateSettingsMutate).toHaveBeenCalledWith(
      { groupId: 1, data: { playMode: "REMOTE", djMode: "ROTATING", winConditionCardCount: 20, fixedDjMemberId: undefined, tvEnabled: false, tvMemberId: undefined } },
      expect.anything(),
    );
  });

  it("lets a player clear Cards to win and type a multi-digit value before clamping on blur", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const winConditionInput = screen.getByRole("spinbutton", { name: "Cards to win" });

    fireEvent.change(winConditionInput, { target: { value: "" } });
    expect(winConditionInput).toHaveValue(null);

    fireEvent.change(winConditionInput, { target: { value: "1" } });
    expect(winConditionInput).toHaveValue(1);

    fireEvent.change(winConditionInput, { target: { value: "12" } });
    expect(winConditionInput).toHaveValue(12);
    fireEvent.blur(winConditionInput);
    expect(winConditionInput).toHaveValue(12);

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(updateSettingsMutate).toHaveBeenCalledWith(
      { groupId: 1, data: { playMode: "REMOTE", djMode: "ROTATING", winConditionCardCount: 12, fixedDjMemberId: undefined, tvEnabled: false, tvMemberId: undefined } },
      expect.anything(),
    );
  });

  it("uses the smaller maximum for groups with more than three members", async () => {
    lobbyMembers = [
      ...lobbyMembers,
      { id: 3, userId: 13, displayName: "Alex", isAdmin: false, isConnected: true },
      { id: 4, userId: 14, displayName: "Jo", isAdmin: false, isConnected: true },
    ];
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const winConditionInput = screen.getByRole("spinbutton", { name: "Cards to win" });
    fireEvent.change(winConditionInput, { target: { value: "18" } });
    fireEvent.blur(winConditionInput);

    expect(winConditionInput).toHaveValue(15);
    expect(screen.getByText("5 to 15")).toBeVisible();
  });

  it("shows the server error when settings are refused", async () => {
    updateSettingsMutate.mockImplementation((_args, options) =>
      options?.onError?.({
        response: { data: { message: "Win-condition card count must be between 5 and 15 for a group of this size" } },
      }),
    );
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const message = "Win-condition card count must be between 5 and 15 for a group of this size";
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(toastMocks.error).toHaveBeenCalledWith(message);
    expect(screen.getByRole("button", { name: "Save" })).toBeVisible();
  });

  it("closes settings with the close button", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByText("Cards to win")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));

    expect(screen.queryByText("Cards to win")).toBeNull();
  });

  it("keeps only one popup open at a time", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByText("Cards to win")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
    fireEvent.click(screen.getByRole("button", PLAYLIST_BUTTON));
    expect(screen.queryByText("Cards to win")).toBeNull();
    fireEvent.click(within(screen.getByRole("dialog", { name: "Choose songs" })).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: "Choose songs" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByText("Cards to win")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Chat" }));
    expect(screen.queryByText("Cards to win")).toBeNull();
    expect(screen.getByRole("complementary", { name: "Chat" })).toBeVisible();
  });

  it("closes every popup when the session starts", async () => {
    startSessionMutate.mockImplementation((_args, options) => options?.onSuccess?.({}));
    await renderPage();

    fireEvent.click(screen.getByRole("button", PLAYLIST_BUTTON));
    expect(screen.getByRole("dialog", { name: "Choose songs" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Start game", hidden: true }));

    expect(startSessionMutate).toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "Choose songs" })).toBeNull();
  });

  it("asks for confirmation before leaving the lobby", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Leave lobby" }));

    expect(await screen.findByText("Leave the lobby?")).toBeVisible();
    expect(leaveMutate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Leave" }));

    expect(leaveMutate).toHaveBeenCalledWith({ groupId: 1 }, expect.anything());
  });

  it("toasts an error when leaving the lobby fails", async () => {
    leaveMutate.mockImplementation((_args, options) => options?.onError?.(new Error("network down")));
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Leave lobby" }));
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));

    await waitFor(() => expect(toastMocks.error).toHaveBeenCalled());
  });

  it("toasts an error when starting the game fails", async () => {
    startSessionMutate.mockImplementation((_args, options) => options?.onError?.(new Error("network down")));
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Start game" }));

    await waitFor(() => expect(toastMocks.error).toHaveBeenCalled());
  });

  it("shows the server's reason next to the Start button when starting fails", async () => {
    startSessionMutate.mockImplementation((_args, options) =>
      options?.onError?.({ response: { data: { message: "Not enough internationally known verified songs: 3 available, 10 needed" } } }),
    );
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Start game" }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Could not start the game: Not enough internationally known verified songs: 3 available, 10 needed",
      ),
    );
  });

  it("lets the admin remove another member after confirming", async () => {
    await renderPage();

    expect(screen.queryByRole("button", { name: /^Admin.*options$/ })).not.toBeInTheDocument();
    await choosePlayerAction("Sam", "Remove");

    expect(await screen.findByText("Remove Sam?")).toBeVisible();
    expect(removeMemberMutate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));

    expect(removeMemberMutate).toHaveBeenCalledWith({ groupId: 1, memberId: 2 }, expect.anything());
  });

  it("toasts the server's reason when removing a member fails", async () => {
    removeMemberMutate.mockImplementation((_args, options) =>
      options?.onError?.({ response: { data: { message: "Members can't be removed while a game session is running" } } }),
    );
    await renderPage();

    await choosePlayerAction("Sam", "Remove");
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));

    await waitFor(() =>
      expect(toastMocks.error).toHaveBeenCalledWith("Members can't be removed while a game session is running"),
    );
  });

  it("shows no remove controls to a member who isn't the admin", async () => {
    lobbyMembers = [
      { id: 1, userId: 11, displayName: "Admin", isAdmin: false, isConnected: true },
      { id: 2, userId: 12, displayName: "Sam", isAdmin: true, isConnected: true },
    ];
    await renderPage();

    await openPlayerMenu("Sam");

    expect(screen.getByRole("menuitem", { name: "Report" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Remove" })).not.toBeInTheDocument();
  });

  it("leaves the settings open until the admin closes them", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Settings" })).getByRole("button", { name: "Close settings" }));

    expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull();
  });

});

describe("GroupLobbyPage viewport layout", () => {
  beforeEach(() => {
    lobbyQueryState.isLoading = false;
    lobbyQueryState.isError = false;
    lobbyQueryState.hasCachedData = false;
    lobbyQueryState.error = undefined;
    lobbyState.status = "OPEN";
    lobbyState.cachedSessionId = undefined;
    lobbyMembers = [
      { id: 1, userId: 11, displayName: "Admin", isAdmin: true, isConnected: true },
      { id: 2, userId: 12, displayName: "Sam", isAdmin: false, isConnected: true },
    ];
  });

  it("pins the lobby root to the viewport without page scrolling", async () => {
    await renderPage();
    const root = screen.getByRole("main");

    expect(root.className).toContain("h-full");
    expect(root.className).toContain("overflow-hidden");
    expect(root.className).not.toContain("min-h-[720px]");
  });

  it("centres the loading state inside the viewport", async () => {
    lobbyQueryState.isLoading = true;
    await renderPage();

    const root = screen.getByRole("main");
    expect(root.className).toContain("h-full");
    expect(root.className).toContain("overflow-hidden");
    expect(root.className).not.toContain("min-h-[720px]");

    const loadingStage = screen.getByLabelText("Loading lobby").parentElement;
    expect(loadingStage?.className).toContain("min-h-0");
    expect(loadingStage?.className).not.toContain("min-h-[480px]");
  });

  it("centres the error state inside the viewport", async () => {
    lobbyQueryState.isError = true;
    await renderPage();

    const root = screen.getByRole("main");
    expect(root.className).toContain("h-full");
    expect(root.className).toContain("overflow-hidden");
    expect(root.className).not.toContain("min-h-[720px]");
    expect(screen.getByRole("heading", { name: "Lobby unavailable" })).toBeVisible();
  });

  it("keeps the lobby on screen when a background refetch fails with a server error", async () => {
    lobbyQueryState.isError = true;
    lobbyQueryState.hasCachedData = true;
    lobbyQueryState.error = { isAxiosError: true, response: { status: 500 } };
    await renderPage();

    expect(screen.getByRole("heading", { name: "Lobby" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Lobby unavailable" })).toBeNull();
  });

  it("shows group unavailable when a background refetch answers forbidden", async () => {
    lobbyQueryState.isError = true;
    lobbyQueryState.hasCachedData = true;
    lobbyQueryState.error = { isAxiosError: true, response: { status: 403 } };
    await renderPage();

    expect(screen.getByRole("heading", { name: "Lobby unavailable" })).toBeVisible();
  });

  it("shows group unavailable instead of the lobby on a first load 500 or 429", async () => {
    for (const status of [500, 429]) {
      lobbyQueryState.isLoading = false;
      lobbyQueryState.isError = true;
      lobbyQueryState.hasCachedData = false;
      lobbyQueryState.error = { isAxiosError: true, response: { status } };
      const view = render(
        <QueryClientProvider client={new QueryClient()}>
          <GroupLobbyPage params={GROUP_PARAMS} />
        </QueryClientProvider>,
      );
      expect(screen.getByRole("heading", { name: "Lobby unavailable" })).toBeVisible();
      view.unmount();
    }
  });

  it("fills the height and scrolls inside the lobby when the content is taller", async () => {
    await renderPage();
    const stage = screen.getByText("Game code").closest("section")?.parentElement;

    expect(stage?.className).toContain("flex-1");
    expect(stage?.className).toContain("min-h-0");
    expect(stage?.className).toContain("overflow-y-auto");
  });

  it("makes the join code the largest text and keeps the avatars at their design size", async () => {
    await renderPage();

    expect(screen.getByText("ABCD").className).toContain("xl:text-[104px]");
    const avatarTrigger = screen.getByRole("button", { name: /^Sam/ });
    expect(avatarTrigger).toHaveStyle({ width: "88px", height: "88px" });
  });
});

describe("GroupLobbyPage host and guest controls", () => {
  beforeEach(() => {
    lobbyState.status = "OPEN";
    lobbyState.cachedSessionId = undefined;
    lobbyState.playMode = "REMOTE";
    lobbyState.djMode = "ROTATING";
    lobbyState.fixedDjMemberId = undefined;
    lobbyState.unreadChatCount = 0;
    lobbyQueryState.isLoading = false;
    lobbyQueryState.isError = false;
    lobbyQueryState.error = undefined;
    lobbySearchParams = new URLSearchParams();
    window.innerWidth = DESKTOP_WIDTH_PIXELS;
    lobbyMembers = [
      { id: 1, userId: 11, displayName: "Admin", isAdmin: true, isConnected: true },
      { id: 2, userId: 12, displayName: "Sam", isAdmin: false, isConnected: true },
    ];
  });

  function makeCurrentUserGuest() {
    lobbyMembers = [
      { id: 1, userId: 11, displayName: "Admin", isAdmin: false, isConnected: true },
      { id: 2, userId: 12, displayName: "Sam", isAdmin: true, isConnected: false },
    ];
  }

  it("gives the host the join code, the playlist button, Start game and Leave lobby", async () => {
    await renderPage();

    expect(screen.getByText("ABCD")).toBeVisible();
    expect(screen.getByRole("button", { name: "Choose the music" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Copy link" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Start game" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Leave lobby" })).toBeVisible();
  });

  it("shows a guest who picks the playlist and who starts, with nothing to press for either", async () => {
    makeCurrentUserGuest();
    await renderPage();

    expect(screen.getByText("Sam picks the playlist")).toBeVisible();
    expect(screen.getByText("Waiting for Sam")).toBeVisible();
    expect(screen.queryByRole("button", PLAYLIST_BUTTON)).toBeNull();
    expect(screen.queryByRole("button", { name: "Start game" })).toBeNull();
    expect(screen.getByRole("button", { name: "Leave lobby" })).toBeVisible();
  });

  it("lets a guest read the settings without controls to change them", async () => {
    makeCurrentUserGuest();
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const settings = within(screen.getByRole("dialog", { name: "Settings" }));

    expect(settings.getByText("DJ: Rotating")).toBeVisible();
    expect(settings.getByText("Cards to win: 5")).toBeVisible();
    expect(settings.queryByRole("combobox")).toBeNull();
    expect(settings.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("confirms the copied invite link and reports it to screen readers", async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn(() => Promise.resolve()) } });
    await renderPage();

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy link" })); });

    const copiedButton = screen.getByRole("button", { name: "Copied!" });
    expect(copiedButton).toHaveAttribute("data-copied", "true");
    expect(copiedButton.className).toContain("!bg-green");
    expect(screen.getByText("Invite link copied")).toBeInTheDocument();
  });

  it("says so when the invite link could not be copied", async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn(() => Promise.reject(new Error("denied"))) } });
    document.execCommand = vi.fn(() => false);
    await renderPage();

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy link" })); });

    expect(toastMocks.error).toHaveBeenCalledWith("Couldn't copy the link. Try again.");
    expect(screen.getByRole("button", { name: "Copy link" })).toBeVisible();
  });

  it("counts unread chat messages on the Chat button", async () => {
    lobbyState.unreadChatCount = 2;
    await renderPage();

    expect(screen.getByRole("button", { name: "Chat, 2 unread" })).toHaveTextContent("2");
  });

  it.each([2, 3, 4, 5, 6, 7, 8])("spaces %i seats evenly along the ellipse, starting top left", async (seatCount) => {
    lobbyMembers = Array.from({ length: seatCount }, (_, index) => ({ id: index + 1, userId: index + 11, displayName: `Player ${index + 1}`, isAdmin: index === 0, isConnected: true }));
    await renderPage();

    const seats = within(screen.getByRole("list", { name: `Players, ${seatCount} of 8` })).getAllByRole("listitem");
    const offsets = seats.map((seat) => Number.parseFloat(seat.style.getPropertyValue("--lobby-seat-offset")));

    expect(offsets).toEqual(Array.from({ length: seatCount }, (_, index) => Number((((0.625 + index / seatCount) % 1) * 100).toFixed(3))));
    seats.forEach((seat) => expect(seat.style.offsetPath).toContain("A 460 300"));
  });

  it("turns all seats on one clock and stops under reduced motion", async () => {
    await renderPage();
    expect(screen.getByRole("list", { name: "Players, 2 of 8" }).className).toContain("lobby-orbit-turning");
  });

  it("keeps the seats still under reduced motion", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    await renderPage();

    expect(screen.getByRole("list", { name: "Players, 2 of 8" }).className).not.toContain("lobby-orbit-turning");
    vi.unstubAllGlobals();
  });

  it("holds the seats still while a player menu is open", async () => {
    await renderPage();
    await openPlayerMenu("Sam");

    expect(screen.getByRole("list", { name: "Players, 2 of 8", hidden: true })).toHaveAttribute("data-paused", "true");
    expect(screen.getByRole("menuitem", { name: "Make host" })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Remove" })).toBeVisible();
  });

  it("shows 16 places for a room group", async () => {
    window.innerWidth = PHONE_WIDTH_PIXELS;
    lobbyState.playMode = "ROOM";
    await renderPage();

    expect(screen.getByRole("list", { name: "Players, 2 of 16" }).querySelectorAll("li")).toHaveLength(16);
  });

  it("shows a still grid with the free seats on a phone", async () => {
    window.innerWidth = PHONE_WIDTH_PIXELS;
    await renderPage();

    const players = screen.getByRole("list", { name: "Players, 2 of 8" });
    expect(players).toHaveAttribute("data-arrangement", "grid");
    expect(players.className).not.toContain("lobby-orbit-turning");
    expect(players.querySelectorAll("li")).toHaveLength(8);
    expect(within(players).getByText("(you)", { exact: false })).not.toHaveClass("sr-only");
    expect(screen.getByTestId("phone-remote-notice")).toBeInTheDocument();
  });
});
