import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AXIOS_INSTANCE } from "@/lib/axios-instance";
import { PLAYLIST_COLOR_NAMES, PLAYLIST_COLOR_PRESETS } from "@/lib/playlist-colors";
import EditPlaylistPage from "./page";

const EDIT_PARAMS = Promise.resolve({ playlistId: "7" });
const uploadCoverMutate = vi.fn();
const updatePlaylistMutate = vi.fn();
const publishMutate = vi.fn();
const unpublishMutate = vi.fn();
const routerPush = vi.fn();
const toastMocks = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

const LOADED_PLAYLIST = {
  id: 7,
  name: "Party mix",
  color: "cba6f7",
  description: "Late-night driving songs",
  inviteCode: "ABCD1234",
  isPublic: false,
  songs: [],
  members: [],
};

const LOADED_MEMBERS = [
  { userId: 1, displayName: "Alex", username: "alex", owner: true, canRead: true, canWrite: true, canDelete: true },
  { userId: 2, displayName: "Sam", username: "sam", owner: false, canRead: true, canWrite: false, canDelete: false },
];

const getPlaylistMock = vi.fn<() => { data: typeof LOADED_PLAYLIST | undefined; isLoading: boolean; isError?: boolean }>(
  () => ({ data: LOADED_PLAYLIST, isLoading: false }),
);
const getMembersMock = vi.fn<() => { data: typeof LOADED_MEMBERS }>(() => ({ data: [] }));

vi.mock("@/hooks/generated/pixel-art-images/pixel-art-images", () => ({
  useUploadPlaylistCover: () => ({ mutate: uploadCoverMutate, isPending: false }),
}));

vi.mock("@/lib/pixelate", () => ({
  pixelizeImage: vi.fn(async () => new Blob(["pixels"], { type: "image/png" })),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: ReactNode; href: string; [key: string]: unknown }) => (
    <a href={typeof href === "string" ? href : "#"} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush }),
}));

vi.mock("sonner", () => ({
  toast: toastMocks,
}));

vi.mock("@/components/playlist-cover-mosaic", () => ({
  PlaylistCoverMosaic: () => <div aria-hidden="true" />,
}));

vi.mock("@/hooks/generated/playlist-management/playlist-management", () => ({
  getGetMembersQueryKey: (playlistId: number) => ["members", playlistId],
  getGetPlaylistQueryKey: (playlistId: number) => ["playlist", playlistId],
  useGetPlaylist: () => getPlaylistMock(),
  useGetMembers: () => getMembersMock(),
  useUpdatePlaylist: () => ({ mutate: updatePlaylistMutate, isPending: false }),
  useUpdateMemberGrants: () => ({ mutate: vi.fn(), isPending: false }),
  useKickMember: () => ({ mutate: vi.fn(), isPending: false }),
  useBanMember: () => ({ mutate: vi.fn(), isPending: false }),
  usePublishPlaylist: () => ({ mutate: publishMutate, isPending: false }),
  useUnpublishPlaylist: () => ({ mutate: unpublishMutate, isPending: false }),
}));

vi.mock("@/hooks/generated/user-management/user-management", () => ({
  getGetUserPlaylistsQueryKey: () => ["user-playlists"],
}));

async function renderPage() {
  const queryClient = new QueryClient();
  await act(async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <EditPlaylistPage params={EDIT_PARAMS} />
      </QueryClientProvider>,
    );
  });
}

describe("EditPlaylistPage", () => {
  beforeEach(() => {
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText: vi.fn(() => Promise.resolve()) },
      configurable: true,
    });
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:preview"),
      revokeObjectURL: vi.fn(),
    });
    updatePlaylistMutate.mockReset();
    publishMutate.mockReset();
    unpublishMutate.mockReset();
    getPlaylistMock.mockReset();
    getPlaylistMock.mockReturnValue({ data: LOADED_PLAYLIST, isLoading: false });
    getMembersMock.mockReset();
    getMembersMock.mockReturnValue({ data: [] });
    routerPush.mockReset();
    toastMocks.success.mockReset();
    toastMocks.error.mockReset();
    vi.restoreAllMocks();
  });

  it("shows an error instead of an empty form when the playlist cannot be loaded", async () => {
    getPlaylistMock.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    await renderPage();

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load this playlist.");
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
  });

  it("places Save changes before Cancel in DOM order", async () => {
    await renderPage();

    const saveButton = screen.getByRole("button", { name: "Save changes" });
    const cancelButton = screen.getByRole("button", { name: "Cancel" });
    const position = saveButton.compareDocumentPosition(cancelButton);
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("copies the invite link for the current origin", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Copy invite link" }));

    await waitFor(() =>
      expect(window.navigator.clipboard.writeText).toHaveBeenCalledWith(
        `${window.location.origin}/playlists/join/ABCD1234`,
      ),
    );
    expect(toastMocks.success).toHaveBeenCalledWith("Invite link copied");
  });

  it("saves a changed name with a toast and returns to the detail page", async () => {
    updatePlaylistMutate.mockImplementation((_args, options) => options?.onSuccess?.());
    await renderPage();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Renamed mix" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(updatePlaylistMutate).toHaveBeenCalledWith(
      { playlistId: 7, data: { name: "Renamed mix", description: "Late-night driving songs" } },
      expect.anything(),
    );
    await waitFor(() => expect(toastMocks.success).toHaveBeenCalledWith("Changes saved"));
    expect(routerPush).toHaveBeenCalledWith("/playlists/7");
  });

  it("discards edits and returns to the detail page on cancel", async () => {
    await renderPage();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Renamed mix" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(updatePlaylistMutate).not.toHaveBeenCalled();
    expect(routerPush).toHaveBeenCalledWith("/playlists/7");
  });

  it("hydrates the description field and updates the character counter", async () => {
    await renderPage();

    expect(screen.getByLabelText("Description")).toHaveValue("Late-night driving songs");
    expect(screen.getByText("24 / 300")).toBeVisible();

    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Short note" } });
    expect(screen.getByText("10 / 300")).toBeVisible();
  });

  it("saves a description-only change with the unchanged name", async () => {
    updatePlaylistMutate.mockImplementation((_args, options) => options?.onSuccess?.());
    await renderPage();

    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Songs for the drive home" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(updatePlaylistMutate).toHaveBeenCalledWith(
      { playlistId: 7, data: { name: "Party mix", description: "Songs for the drive home" } },
      expect.anything(),
    );
    await waitFor(() => expect(toastMocks.success).toHaveBeenCalledWith("Changes saved"));
  });

  it("renders all eight color swatches with accessible names and updates the selected color", async () => {
    updatePlaylistMutate.mockImplementation((_args, options) => options?.onSuccess?.());
    await renderPage();

    const colorGroup = screen.getByRole("group", { name: "Title color" });
    for (const color of PLAYLIST_COLOR_PRESETS) {
      const button = within(colorGroup).getByRole("button", { name: PLAYLIST_COLOR_NAMES[color] });
      expect(button).toHaveAttribute("aria-pressed", color === "cba6f7" ? "true" : "false");
    }

    fireEvent.click(within(colorGroup).getByRole("button", { name: "Teal" }));

    expect(updatePlaylistMutate).toHaveBeenCalledWith(
      { playlistId: 7, data: { color: "94e2d5" } },
      expect.anything(),
    );
    await waitFor(() => expect(toastMocks.success).toHaveBeenCalledWith("Title color updated"));
  });

  it("shows an error when saving fails", async () => {
    updatePlaylistMutate.mockImplementation((_args, options) => options?.onError?.());
    await renderPage();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Renamed mix" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Couldn't save the changes"));
    expect(routerPush).not.toHaveBeenCalled();
  });

  it("opens the member stack popover from the header", async () => {
    getMembersMock.mockReturnValue({ data: LOADED_MEMBERS });
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Members (2)" }));

    expect(await screen.findByText("Sam")).toBeVisible();
    expect(screen.getByRole("button", { name: "Permissions for Sam" })).toBeVisible();
  });

  it("confirms playlist deletion and shows an error when deletion fails", async () => {
    const deleteSpy = vi.spyOn(AXIOS_INSTANCE, "delete").mockRejectedValueOnce(new Error("Network error"));
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Delete playlist" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete this playlist?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete playlist" }));

    await waitFor(() => expect(within(dialog).getByRole("alert")).toHaveTextContent("Couldn't delete this playlist"));
    expect(deleteSpy).toHaveBeenCalledWith("/api/playlists/7");
    expect(routerPush).not.toHaveBeenCalled();

    deleteSpy.mockResolvedValueOnce({ data: {} });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete playlist" }));

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith("/playlists"));
  });

  it("uploads the pixelized file as the playlist cover", async () => {
    uploadCoverMutate.mockReset();
    await renderPage();

    const coverPicker = screen.getByRole("button", { name: "Change playlist cover" });
    const fileInput = coverPicker.parentElement?.querySelector('input[type="file"]');
    expect(fileInput).not.toBeNull();
    fireEvent.change(fileInput!, {
      target: { files: [new File(["source"], "cover.jpg", { type: "image/jpeg" })] },
    });

    await waitFor(() =>
      expect(uploadCoverMutate).toHaveBeenCalledWith(
        { playlistId: 7, data: { cover: expect.any(Blob) } },
        expect.anything(),
      ),
    );
  });

  it("shows a loading skeleton before the playlist loads", async () => {
    getPlaylistMock.mockReturnValue({ data: undefined, isLoading: true });
    await renderPage();

    expect(screen.getByTestId("edit-playlist-skeleton")).toBeInTheDocument();
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
  });

  it("toasts on a successful publish toggle with an accessible label", async () => {
    publishMutate.mockImplementation((_args, options) => options?.onSuccess?.());
    await renderPage();

    fireEvent.click(screen.getByRole("switch", { name: "Public playlist" }));

    expect(publishMutate).toHaveBeenCalledWith({ playlistId: 7 }, expect.anything());
    await waitFor(() => expect(toastMocks.success).toHaveBeenCalledWith("Playlist published"));
  });

  it("toasts an error when the publish toggle fails", async () => {
    publishMutate.mockImplementation((_args, options) => options?.onError?.());
    await renderPage();

    fireEvent.click(screen.getByRole("switch", { name: "Public playlist" }));

    await waitFor(() =>
      expect(toastMocks.error).toHaveBeenCalledWith("Couldn't change the playlist's public status. Try again."),
    );
  });
});
