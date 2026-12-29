import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PlaylistsPage from "./page";

const createPlaylistMutate = vi.fn();
const updatePlaylistMutate = vi.fn();

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={typeof href === "string" ? href : "#"} {...rest}>
      {children}
    </a>
  ),
}));

const routerPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush }),
}));

vi.mock("@/components/playlist-cover-mosaic", () => ({
  PlaylistCoverMosaic: () => <div aria-hidden="true" />,
}));

let playlistData: Array<Record<string, unknown>> = [];
let savedData: Array<Record<string, unknown>> = [];
let isLoading = false;
let isError = false;

const ownedPlaylist = {
  id: 1,
  name: "Owned mix",
  color: "cba6f7",
  songCount: 4,
  previewYoutubeIds: [],
  ownedByCurrentUser: true,
};

const joinedPlaylist = {
  id: 2,
  name: "Joined mix",
  color: "fab387",
  songCount: 6,
  previewYoutubeIds: [],
  ownedByCurrentUser: false,
};

const savedPlaylist = {
  id: 3,
  name: "Saved mix",
  color: "a6e3a1",
  songCount: 8,
  owner: { username: "someone" },
  previewYoutubeIds: [],
};

vi.mock("@/hooks/generated/user-management/user-management", () => ({
  useCreatePlaylist: () => ({
    mutate: (variables: unknown, options?: { onSuccess?: (playlist: { id: number }) => void }) => {
      createPlaylistMutate(variables, options);
      options?.onSuccess?.({ id: 9 });
    },
    isPending: false,
  }),
  getGetUserPlaylistsQueryKey: () => ["user-playlists"],
  useGetUserPlaylists: () => ({
    data: playlistData,
    isLoading,
    isError,
  }),
  useGetSavedPlaylists: () => ({
    data: savedData,
    isLoading: false,
    isError: false,
  }),
}));

vi.mock("@/hooks/generated/playlist-management/playlist-management", () => ({
  useUpdatePlaylist: () => ({
    mutate: (
      variables: { playlistId: number; data: { name?: string; color?: string } },
      options?: { onSuccess?: (playlist: { id: number }) => void },
    ) => {
      updatePlaylistMutate(variables, options);
      options?.onSuccess?.({ id: variables.playlistId });
    },
    isPending: false,
  }),
}));

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <PlaylistsPage />
    </QueryClientProvider>,
  );
}

describe("PlaylistsPage library tabs", () => {
  beforeEach(() => {
    routerPush.mockReset();
    createPlaylistMutate.mockReset();
    updatePlaylistMutate.mockReset();
    playlistData = [ownedPlaylist, joinedPlaylist];
    savedData = [savedPlaylist];
    isLoading = false;
    isError = false;
  });

  it("shows everything by default on the All tab with counts", () => {
    renderPage();

    expect(screen.getByRole("heading", { name: "Your playlists" })).toBeVisible();
    expect(screen.getByText("Owned mix")).toBeVisible();
    expect(screen.getByText("Joined mix")).toBeVisible();
    expect(screen.getByText("Saved mix")).toBeVisible();
    expect(screen.getByRole("tab", { name: /All/ })).toHaveAttribute("aria-selected", "true");
  });

  it("lists only owned playlists on the Owned tab", () => {
    renderPage();

    fireEvent.click(screen.getByRole("tab", { name: /Owned/ }));

    expect(screen.getByText("Owned mix")).toBeVisible();
    expect(screen.queryByText("Joined mix")).toBeNull();
    expect(screen.queryByText("Saved mix")).toBeNull();
  });

  it("lists joined playlists on the Joined tab", () => {
    renderPage();

    fireEvent.click(screen.getByRole("tab", { name: /Joined/ }));

    expect(screen.getByText("Joined mix")).toBeVisible();
    expect(screen.queryByText("Owned mix")).toBeNull();
  });

  it("lists saved playlists on the Saved tab", () => {
    renderPage();

    fireEvent.click(screen.getByRole("tab", { name: /Saved/ }));

    expect(screen.getByText("Saved mix")).toBeVisible();
    expect(screen.queryByText("Owned mix")).toBeNull();
    expect(screen.queryByText("Joined mix")).toBeNull();
  });

  it("shows the empty library state with its three actions", () => {
    playlistData = [];
    savedData = [];
    renderPage();

    expect(screen.getByText("No playlists yet")).toBeVisible();
    expect(screen.getByRole("button", { name: "New playlist" })).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Join a playlist" })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Explore" })).toHaveAttribute("href", "/explore");
  });

  it("shows a per-tab empty message", () => {
    playlistData = [ownedPlaylist];
    savedData = [];
    renderPage();

    fireEvent.click(screen.getByRole("tab", { name: /Joined/ }));

    expect(screen.getByText("Nothing joined yet")).toBeVisible();
  });

  it("shows the load error copy", () => {
    isError = true;
    renderPage();

    expect(screen.getByText("Couldn't load your playlists.")).toBeVisible();
  });

  it("joins from the join dialog by extracting the code", () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Join a playlist" }));
    expect(screen.getByRole("heading", { name: "Join a playlist" })).toBeVisible();
    fireEvent.change(screen.getByLabelText("Code or link"), {
      target: { value: "http://localhost:3000/playlists/join/abc123?x=1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));

    expect(routerPush).toHaveBeenCalledWith("/playlists/join/abc123");
  });

  it("creates a playlist with the chosen name and color", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "New playlist" }));
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText("Name"), { target: { value: "Road trip" } });
    fireEvent.click(screen.getByRole("button", { name: "Red color" }));
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() =>
      expect(updatePlaylistMutate).toHaveBeenCalledWith(
        { playlistId: 9, data: { name: "Road trip", color: "e78284" } },
        expect.anything(),
      ),
    );
    expect(createPlaylistMutate).toHaveBeenCalled();
    expect(routerPush).toHaveBeenCalledWith("/playlists/9");
  });

  it("shows search empty state when no playlists match the search query", () => {
    renderPage();

    fireEvent.change(screen.getByPlaceholderText("Search"), {
      target: { value: "nonexistent query" },
    });

    expect(screen.getByText("No matches")).toBeVisible();
  });
});
