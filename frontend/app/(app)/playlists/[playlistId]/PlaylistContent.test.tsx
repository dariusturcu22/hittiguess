import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PlaylistContent, { buildInviteMessage } from "./PlaylistContent";

const SERVER_PAGE_SIZE = 2;

const routerPush = vi.fn();
const leaveMutate = vi.fn();
const createGroupMutate = vi.fn();
const leaveGroupMutate = vi.fn();
const deleteMutate = vi.fn();
const updateGrantsMutate = vi.fn();
const kickMutate = vi.fn();
const banMutate = vi.fn();
let createGroupPending = false;
let leaveGroupPending = false;
let membership: { id: number; status?: string } | undefined = { id: 4, status: "OPEN" };
let playlistMembers = [
  { userId: 11, displayName: "Alex", username: "alex", owner: true },
  { userId: 12, displayName: "Sam", username: "sam", owner: false, canRead: true, canWrite: false, canDelete: false },
];
let playlistSongs: Array<{ id: number; title: string; artists: Array<{ name: string }>; youtubeId: string; durationSeconds?: number; releaseYear?: number; verificationStatus?: string; needsUserAttention?: boolean; yearUnconfirmed?: boolean }> = [];
let needsReviewFacts: { needsReviewCount: number; firstNeedsReviewSongId?: number } = { needsReviewCount: 0 };
let getPlaylistResult: { isLoading?: boolean; isError?: boolean } = {};
// Stands in for the paged, searched song endpoint.
const getPlaylistSongs = vi.hoisted(() => vi.fn());

function serveSongPage(_playlistId: number, { page, search }: { page: number; search: string }) {
  const query = search.toLowerCase();
  const matches = playlistSongs.filter(
    (song) =>
      song.title.toLowerCase().includes(query) ||
      song.artists.some((artist) => artist.name.toLowerCase().includes(query)),
  );
  const first = page * SERVER_PAGE_SIZE;
  return Promise.resolve({
    items: matches.slice(first, first + SERVER_PAGE_SIZE),
    page,
    size: SERVER_PAGE_SIZE,
    totalElements: matches.length,
    hasMore: first + SERVER_PAGE_SIZE < matches.length,
  });
}

function numberedSong(id: number, title: string, artist = "Artist") {
  return { id, title, artists: [{ name: artist }], youtubeId: `video-${id}`, releaseYear: 1998 };
}

const playlistDetail = {
  id: 7,
  name: "Party mix",
  color: "cba6f7",
  songCount: 0,
  inviteCode: "ABCD1234",
  members: playlistMembers,
};

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => (
    <a href={typeof href === "string" ? href : "#"} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush }),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock("@/components/playlist-cover-mosaic", () => ({
  PlaylistCoverMosaic: () => <div aria-hidden="true" />,
}));

vi.mock("@/components/phantom-empty-state", () => ({
  PhantomTrio: () => <div aria-hidden="true" />,
  PhantomEmptyState: ({ title, message }: { title: string; message?: string }) => (
    <div>
      <div>{title}</div>
      {message ? <div>{message}</div> : null}
    </div>
  ),
}));

vi.mock("@/hooks/generated/playlist-management/playlist-management", () => ({
  getGetPlaylistQueryKey: (playlistId: number) => ["playlist", playlistId],
  getGetMembersQueryKey: (playlistId: number) => ["members", playlistId],
  useGetPlaylist: () => ({
    data: getPlaylistResult.isLoading
      ? undefined
      : { ...playlistDetail, ...needsReviewFacts, members: playlistMembers, songCount: playlistSongs.length },
    isLoading: Boolean(getPlaylistResult.isLoading),
    isError: Boolean(getPlaylistResult.isError),
  }),
  useGetMembers: () => ({ data: playlistMembers }),
  useUpdateMemberGrants: () => ({ mutate: updateGrantsMutate, isPending: false }),
  useKickMember: () => ({ mutate: kickMutate, isPending: false }),
  useBanMember: () => ({ mutate: banMutate, isPending: false }),
  getPlaylistSongs,
  useDeleteSong: () => ({ mutate: deleteMutate }),
}));

vi.mock("@/hooks/generated/user-management/user-management", () => ({
  getGetUserPlaylistsQueryKey: () => ["user-playlists"],
  getGetCurrentUserQueryKey: () => ["current-user"],
  useGetCurrentUser: () => ({ data: { id: 11 } }),
  useLeavePlaylist: () => ({ mutate: leaveMutate, isPending: false }),
}));

vi.mock("@/hooks/generated/game-session/game-session", () => ({
  getGetActiveSessionForGroupQueryKey: (groupId: number) => ["active-session", groupId],
}));

vi.mock("@/hooks/generated/group-management/group-management", () => ({
  getGetActiveMembershipQueryKey: () => ["active-membership"],
  getGetGroupQueryKey: (groupId: number) => ["group", groupId],
  useGetActiveMembership: () => ({ data: membership }),
  useCreateGroup: () => ({ mutate: createGroupMutate, isPending: createGroupPending }),
  useLeaveGroup: () => ({ mutate: leaveGroupMutate, isPending: leaveGroupPending }),
}));

let activeImportResponse: { data?: unknown; isError: boolean } = { isError: false, data: undefined };

vi.mock("@/hooks/generated/playlist-import-jobs/playlist-import-jobs", () => ({
  useActiveImport: () => activeImportResponse,
}));

async function renderContent() {
  const queryClient = new QueryClient();
  await act(async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <PlaylistContent playlistId={7} />
      </QueryClientProvider>,
    );
  });
}

describe("PlaylistContent detail states", () => {
  beforeEach(() => {
    routerPush.mockReset();
    leaveMutate.mockReset();
    createGroupMutate.mockReset();
    leaveGroupMutate.mockReset();
    deleteMutate.mockReset();
    updateGrantsMutate.mockReset();
    kickMutate.mockReset();
    banMutate.mockReset();
    createGroupPending = false;
    leaveGroupPending = false;
    membership = { id: 4, status: "OPEN" };
    playlistSongs = [];
    needsReviewFacts = { needsReviewCount: 0 };
    getPlaylistResult = {};
    getPlaylistSongs.mockReset();
    getPlaylistSongs.mockImplementation(serveSongPage);
    playlistMembers = [
      { userId: 11, displayName: "Alex", username: "alex", owner: true },
      { userId: 12, displayName: "Sam", username: "sam", owner: false, canRead: true, canWrite: false, canDelete: false },
    ];
    activeImportResponse = { isError: false, data: undefined };
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText: vi.fn(() => Promise.resolve()) },
      configurable: true,
    });
  });

  it("shows an empty meta date and empty duration cell for legacy rows", async () => {
    playlistSongs = [
      { id: 31, title: "Legacy track", artists: [{ name: "Artist" }], youtubeId: "legacy-video" },
    ];
    await renderContent();

    expect(screen.queryByText("Creation date unavailable")).toBeNull();
    expect(screen.queryByText("Unavailable")).toBeNull();
    expect(screen.getByText("1 song · by Alex")).toBeVisible();
  });

  it("shows the empty state without a song search when empty", async () => {
    await renderContent();

    expect(screen.getByText("No songs yet")).toBeVisible();
    expect(screen.getByRole("link", { name: "Add a song" })).toHaveAttribute("href", "/playlists/7/songs/add");
    expect(screen.getByRole("link", { name: "Import a playlist" })).toHaveAttribute("href", "/playlists/7/import");
    expect(screen.queryByPlaceholderText("Search songs")).toBeNull();
  });

  it("loads further songs page by page, keeping the server order", async () => {
    playlistSongs = [numberedSong(1, "Alpha"), numberedSong(2, "Bravo"), numberedSong(3, "Charlie")];
    await renderContent();

    expect(await screen.findByText("Bravo")).toBeVisible();
    expect(screen.queryByText("Charlie")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));

    expect(await screen.findByText("Charlie")).toBeVisible();
    expect(screen.getAllByText(/^(Alpha|Bravo|Charlie)$/).map((row) => row.textContent)).toEqual(["Alpha", "Bravo", "Charlie"]);
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  it("searches on the server, so songs on unloaded pages are found", async () => {
    playlistSongs = [numberedSong(1, "Alpha"), numberedSong(2, "Bravo"), numberedSong(3, "Charlie", "Zeta")];
    await renderContent();
    await screen.findByText("Alpha");

    fireEvent.change(screen.getByPlaceholderText("Search songs"), { target: { value: "zeta" } });

    expect(await screen.findByText("Charlie")).toBeVisible();
    await waitFor(() => expect(screen.queryByText("Alpha")).toBeNull());
    expect(getPlaylistSongs).toHaveBeenLastCalledWith(7, expect.objectContaining({ page: 0, search: "zeta" }), undefined, expect.anything());

    fireEvent.change(screen.getByPlaceholderText("Search songs"), { target: { value: "nothing" } });
    expect(await screen.findByText("No matches")).toBeVisible();
  });

  it("says No year for a song stored without one, and never 0", async () => {
    playlistSongs = [
      { ...numberedSong(1, "Alpha"), releaseYear: 0 },
      { ...numberedSong(2, "Bravo"), releaseYear: undefined },
    ];
    await renderContent();
    await screen.findByText("Alpha");

    expect(screen.getAllByText("No year")).toHaveLength(2);
    expect(screen.queryByText("0")).toBeNull();
  });

  it("marks a year that nobody confirmed, and leaves a confirmed one alone", async () => {
    playlistSongs = [
      { ...numberedSong(1, "Alpha"), verificationStatus: "UNVERIFIED", needsUserAttention: false, yearUnconfirmed: true },
      { ...numberedSong(2, "Bravo"), verificationStatus: "VERIFIED", needsUserAttention: false, yearUnconfirmed: false },
    ];
    await renderContent();
    const unconfirmedRow = (await screen.findByText("Alpha")).closest<HTMLElement>(".lib-song-row")!;
    const confirmedRow = screen.getByText("Bravo").closest<HTMLElement>(".lib-song-row")!;

    expect(within(unconfirmedRow).getAllByText("Year not confirmed").length).toBeGreaterThan(0);
    expect(within(confirmedRow).queryByText("Year not confirmed")).toBeNull();
  });

  it("links the review banner to a song that is not loaded yet", async () => {
    playlistSongs = [numberedSong(1, "Alpha"), numberedSong(2, "Bravo"), numberedSong(3, "Charlie")];
    needsReviewFacts = { needsReviewCount: 2, firstNeedsReviewSongId: 3 };
    await renderContent();

    expect(screen.getByText("2 songs need review")).toBeVisible();
    expect(screen.getByRole("link", { name: "Review" })).toHaveAttribute("href", "/playlists/7/songs/3");
  });

  it("offers a retry when the songs cannot be loaded", async () => {
    playlistSongs = [numberedSong(1, "Alpha")];
    getPlaylistSongs.mockReset();
    getPlaylistSongs.mockRejectedValueOnce(new Error("offline")).mockImplementation(serveSongPage);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <PlaylistContent playlistId={7} />
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Alpha")).toBeVisible();
  });

  it("links pending imports to the progress page", async () => {
    activeImportResponse = {
      isError: false,
      data: {
        id: "job-1",
        playlistId: 7,
        status: "RUNNING",
        items: [
          { youtubeId: "video-9", status: "PENDING" },
          { youtubeId: "video-8", status: "UNRESOLVED" },
          { youtubeId: "video-7", status: "RESOLVED", songId: 77 },
        ],
      },
    };
    playlistSongs = [numberedSong(1, "Alpha")];
    await renderContent();

    expect(screen.getByText("Importing 2 songs")).toBeVisible();
    expect(screen.getByRole("link", { name: /Importing 2 songs/ })).toHaveAttribute(
      "href",
      "/playlists/7/import/youtube",
    );
  });

  it("builds a ready invite message for the code action", () => {
    expect(buildInviteMessage("Party mix", "ABCD1234", "http://localhost/playlists/join/ABCD1234")).toBe(
      'Hey, join my playlist "Party mix" on hittiguess! Invite code: ABCD1234. Open http://localhost/playlists/join/ABCD1234 to join.',
    );
  });

  it("copies the invite link from the code pill and shows Link copied", async () => {
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Copy invite link, code ABCD1234" }));

    await waitFor(() => expect(window.navigator.clipboard.writeText).toHaveBeenCalledWith(
      "http://localhost:3000/playlists/join/ABCD1234",
    ));
    expect(await screen.findByText("Link copied")).toBeInTheDocument();
  });

  it("shows an error toast and leaves the label unchanged when copying the invite link fails", async () => {
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText: vi.fn(() => Promise.reject(new Error("denied"))) },
      configurable: true,
    });
    document.execCommand = vi.fn(() => false);
    const { toast } = await import("sonner");
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Copy invite link, code ABCD1234" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't copy the link. Try again."));
    expect(screen.queryByText("Link copied")).toBeNull();
  });

  it("asks what to do with the current lobby and can use it", async () => {
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Play" }));

    expect(screen.getByRole("dialog")).toHaveTextContent("You're in a lobby");
    fireEvent.click(screen.getByRole("button", { name: "Play it there" }));

    expect(routerPush).toHaveBeenCalledWith("/groups/4?playlist=7");
    expect(createGroupMutate).not.toHaveBeenCalled();
    expect(leaveGroupMutate).not.toHaveBeenCalled();
  });

  it("creates a lobby and opens it with the playlist selected when there is none", async () => {
    membership = undefined;
    createGroupMutate.mockImplementation((_variables, options) => options?.onSuccess?.({ id: 8 }));
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Play" }));

    expect(createGroupMutate).toHaveBeenCalledWith({ data: {} }, expect.objectContaining({ onSuccess: expect.any(Function) }));
    expect(routerPush).toHaveBeenCalledWith("/groups/8?playlist=7");
  });

  it("shows a loading state on the play button while the lobby is created", async () => {
    membership = undefined;
    createGroupPending = true;
    await renderContent();

    expect(screen.getByRole("button", { name: "Opening lobby..." })).toBeDisabled();
  });

  it("leaves the current lobby and creates a new one in one request", async () => {
    createGroupMutate.mockImplementation((_variables, options) => options?.onSuccess?.({ id: 8 }));
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    fireEvent.click(screen.getByRole("button", { name: "Open a new lobby" }));

    expect(createGroupMutate).toHaveBeenCalledWith(
      { data: { replaceCurrentGroup: true } },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    );
    expect(routerPush).toHaveBeenCalledWith("/groups/8?playlist=7");
  });

  it("disables opening a new lobby when the current lobby is mid-game", async () => {
    membership = { id: 4, status: "LOCKED" };
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Play" }));

    expect(screen.getByText("Your lobby is mid-game.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Open a new lobby" })).toBeDisabled();
  });

  it("shows the server message when creating the lobby fails", async () => {
    membership = undefined;
    createGroupMutate.mockImplementation((_variables, options) => options?.onError?.({ response: { data: { message: "You already have a group." } } }));
    const { toast } = await import("sonner");
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Play" }));

    expect(toast.error).toHaveBeenCalledWith("You already have a group.");
    expect(routerPush).not.toHaveBeenCalled();
  });

  it("shows the server message when replacing the lobby fails", async () => {
    createGroupMutate.mockImplementation((_variables, options) => options?.onError?.({ response: { data: { message: "The group has a running game." } } }));
    const { toast } = await import("sonner");
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    fireEvent.click(screen.getByRole("button", { name: "Open a new lobby" }));

    expect(toast.error).toHaveBeenCalledWith("The group has a running game.");
    expect(routerPush).not.toHaveBeenCalled();
  });

  it("shows an overflow count on the avatar stack past three members", async () => {
    playlistMembers = [
      { userId: 11, displayName: "Alex", username: "alex", owner: true },
      { userId: 12, displayName: "Sam", username: "sam", owner: false },
      { userId: 13, displayName: "Mara", username: "mara", owner: false },
      { userId: 14, displayName: "Theo", username: "theo", owner: false },
      { userId: 15, displayName: "Lena", username: "lena", owner: false },
    ];
    await renderContent();

    expect(screen.getByText("+2")).toBeVisible();
  });

  it("opens the full member list from the avatar stack", async () => {
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Members (2)" }));

    expect(screen.getByRole("heading", { name: "Members (2)" })).toBeVisible();
    expect(screen.getByText("Alex")).toBeVisible();
    expect(screen.getByText("Sam")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Kick Alex" })).toBeNull();
  });

  it("updates member permissions from the permissions menu", async () => {
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Members (2)" }));
    fireEvent.click(screen.getByRole("button", { name: "Permissions for Sam" }));
    expect(screen.getByRole("menu", { name: "Permissions for Sam" })).toBeVisible();
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Add songs" }));

    expect(updateGrantsMutate).toHaveBeenCalledWith(
      {
        playlistId: 7,
        userId: 12,
        data: { canRead: true, canWrite: true, canDelete: false },
      },
      expect.anything(),
    );
  });

  it("kicks a member without confirmation", async () => {
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Members (2)" }));
    fireEvent.click(screen.getByRole("button", { name: "Kick Sam" }));

    expect(kickMutate).toHaveBeenCalledWith({ playlistId: 7, userId: 12 }, expect.anything());
    expect(screen.queryByRole("heading", { name: "Kick Sam?" })).toBeNull();
  });

  it("asks for confirmation before banning a member", async () => {
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Members (2)" }));
    fireEvent.click(screen.getByRole("button", { name: "Ban Sam" }));

    expect(screen.getByRole("heading", { name: "Ban Sam?" })).toBeVisible();
    expect(screen.getByText("Sam can't rejoin this playlist.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Ban" }));

    expect(banMutate).toHaveBeenCalledWith({ playlistId: 7, userId: 12 }, expect.anything());
  });

  it("asks for confirmation before leaving and leaves with the new copy", async () => {
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Leave playlist" }));

    expect(screen.getByRole("heading", { name: "Leave this playlist?" })).toBeVisible();
    expect(screen.getByText("You can come back with an invite link.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));

    expect(leaveMutate).toHaveBeenCalledWith({ playlistId: 7 }, expect.anything());
  });

  it("says so when leaving fails", async () => {
    leaveMutate.mockImplementation((_input, options) => options.onError(new Error("refused")));
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Leave playlist" }));
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't leave the playlist. Try again.");
    expect(routerPush).not.toHaveBeenCalled();
  });

  it("says so when removing a song fails", async () => {
    deleteMutate.mockImplementation((_input, options) => options.onError(new Error("refused")));
    playlistSongs = [numberedSong(4, "Teardrop")];
    await renderContent();
    await screen.findByText("Teardrop");

    fireEvent.click(screen.getByRole("button", { name: "Remove from playlist" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't remove the song. Try again.");
  });

  it("shows a visitor only what a visitor may do", async () => {
    playlistMembers = [{ userId: 12, displayName: "Sam", username: "sam", owner: true }];
    playlistSongs = [numberedSong(4, "Teardrop")];
    await renderContent();
    await screen.findByText("Teardrop");

    expect(screen.queryByRole("link", { name: "Edit playlist" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Leave playlist" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Add a song" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Import" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove from playlist" })).toBeNull();
    expect(screen.getByRole("button", { name: "Play" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Export cards" })).toBeVisible();
    expect(screen.getByRole("link", { name: "View song details" })).toBeVisible();
  });

  it("offers a visitor no way to fill an empty playlist", async () => {
    playlistMembers = [{ userId: 12, displayName: "Sam", username: "sam", owner: true }];
    await renderContent();

    expect(screen.getByText("No songs yet")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Add a song" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Import a playlist" })).toBeNull();
  });

  it("gives a member the song actions the owner allowed", async () => {
    playlistMembers = [
      { userId: 12, displayName: "Sam", username: "sam", owner: true },
      { userId: 11, displayName: "Alex", username: "alex", owner: false, canRead: true, canWrite: true, canDelete: false },
    ];
    playlistSongs = [numberedSong(4, "Teardrop")];
    await renderContent();
    await screen.findByText("Teardrop");

    expect(screen.getByRole("link", { name: "Add a song" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Leave playlist" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Edit playlist" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove from playlist" })).toBeNull();
  });

  it("warns the only member that leaving deletes the playlist", async () => {
    const everyMember = playlistMembers;
    playlistMembers = everyMember.slice(0, 1);
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Leave playlist" }));

    expect(screen.getByText("This deletes the playlist for good.")).toBeVisible();
    playlistMembers = everyMember;
  });

  it("asks for confirmation before removing a song with the new copy", async () => {
    playlistSongs = [numberedSong(4, "Teardrop")];
    await renderContent();
    await screen.findByText("Teardrop");

    fireEvent.click(screen.getByRole("button", { name: "Remove from playlist" }));

    expect(screen.getByRole("heading", { name: "Remove this song?" })).toBeVisible();
    expect(screen.getByText("“Teardrop” leaves this playlist.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));

    expect(deleteMutate).toHaveBeenCalledWith({ playlistId: 7, songId: 4 }, expect.anything());
  });

  it("fades a removed song before the list loads again", async () => {
    deleteMutate.mockImplementation((_input, options) => options.onSuccess());
    playlistSongs = [numberedSong(4, "Teardrop"), numberedSong(5, "Angel")];
    await renderContent();
    await screen.findByText("Teardrop");
    const [removeTeardrop] = screen.getAllByRole("button", { name: "Remove from playlist" });
    fireEvent.click(removeTeardrop);
    playlistSongs = [numberedSong(5, "Angel")];
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));

    expect(screen.getByText("Teardrop").closest(".lib-song-row")).toHaveAttribute("inert");
    expect(screen.getByText("Angel").closest(".lib-song-row")).not.toHaveAttribute("inert");
    await waitFor(() => expect(screen.queryByText("Teardrop")).toBeNull());
    expect(screen.getByText("Angel")).toBeVisible();
  });

  it("exports the chosen cards and paper size", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      blob: async () => new Blob(["pdf"], { type: "application/pdf" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const createObjectUrl = vi.fn(() => "blob:export-url");
    Object.defineProperty(URL, "createObjectURL", { value: createObjectUrl, configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    playlistSongs = [
      { id: 1, title: "Song One", artists: [{ name: "Artist One" }], youtubeId: "video-1" },
    ];
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Export cards" }));
    expect(screen.getByRole("heading", { name: "Export cards" })).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: "QR side only" }));
    fireEvent.click(screen.getByRole("radio", { name: "Letter" }));
    fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/api/playlists/7/export/qr?paperSize=LETTER"),
        expect.anything(),
      ),
    );
    vi.unstubAllGlobals();
  });

  it("exports the both sides cards on the new paper sizes", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      blob: async () => new Blob(["pdf"], { type: "application/pdf" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const createObjectUrl = vi.fn(() => "blob:export-url");
    Object.defineProperty(URL, "createObjectURL", { value: createObjectUrl, configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    playlistSongs = [
      { id: 1, title: "Song One", artists: [{ name: "Artist One" }], youtubeId: "video-1" },
    ];
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Export cards" }));
    fireEvent.click(screen.getByRole("radio", { name: "Both sides, two-sided printer" }));
    fireEvent.click(screen.getByRole("radio", { name: "A3" }));
    fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/api/playlists/7/export/duplex?paperSize=A3"),
        expect.anything(),
      ),
    );
    vi.unstubAllGlobals();
  });

  it("refuses to open the export dialog for an empty playlist", async () => {
    const { toast } = await import("sonner");
    await renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Export cards" }));

    expect(toast.error).toHaveBeenCalledWith("Add a song first.");
    expect(screen.queryByRole("button", { name: "Download PDF" })).toBeNull();
  });

  it("shows the new loading copy", async () => {
    getPlaylistResult = { isLoading: true };
    await renderContent();

    expect(screen.getByText("Loading...")).toBeVisible();
  });

  it("shows the new load error copy", async () => {
    getPlaylistResult = { isError: true };
    await renderContent();

    expect(screen.getByText("Couldn't load this playlist.")).toBeVisible();
  });
});
