import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ExplorePlaylistsPage from "./page";

const saveMutate = vi.fn();
const unsaveMutate = vi.fn();
const setQueryData = vi.hoisted(() => vi.fn());
const fetchPublicPlaylists = vi.hoisted(() => vi.fn());
const toastMocks = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
let capturedSaveMutationConfig: { onSuccess?: () => void; onError?: () => void } | undefined;
let capturedUnsaveMutationConfig: { onSuccess?: () => void; onError?: () => void } | undefined;

vi.mock("sonner", () => ({
  toast: toastMocks,
}));

const publicPlaylists = [
  {
    id: 11,
    name: "Saved mix",
    color: "cba6f7",
    songCount: 4,
    owner: { username: "someone" },
    previewYoutubeIds: [],
  },
  {
    id: 12,
    name: "Fresh mix",
    color: "fab387",
    songCount: 6,
    owner: { username: "other" },
    previewYoutubeIds: [],
  },
];

const savedPlaylists = [
  {
    id: 11,
    name: "Saved mix",
    color: "cba6f7",
    songCount: 4,
    owner: { username: "someone" },
    previewYoutubeIds: [],
  },
];

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => (
    <a href={typeof href === "string" ? href : "#"} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/phantom-empty-state", () => ({
  PhantomTrio: () => <div aria-hidden="true" />,
  PhantomEmptyState: ({ title }: { title: string }) => <div>{title}</div>,
}));

vi.mock("@/components/playlist-cover-mosaic", () => ({
  PlaylistCoverMosaic: () => <div aria-hidden="true" />,
}));

vi.mock("@/hooks/generated/playlist-management/playlist-management", () => ({
  getPublicPlaylists: fetchPublicPlaylists,
  getGetPublicPlaylistsQueryKey: (params?: object) => ["public-playlists", ...(params ? [params] : [])],
  useSavePlaylist: (config: { mutation?: { onSuccess?: () => void; onError?: () => void } }) => {
    capturedSaveMutationConfig = config?.mutation;
    return { mutate: saveMutate, isPending: false };
  },
  useUnsavePlaylist: (config: { mutation?: { onSuccess?: () => void; onError?: () => void } }) => {
    capturedUnsaveMutationConfig = config?.mutation;
    return { mutate: unsaveMutate, isPending: false };
  },
}));

vi.mock("@/hooks/generated/user-management/user-management", () => ({
  useGetSavedPlaylists: () => ({ data: savedPlaylists, isLoading: false, isError: false }),
  getGetSavedPlaylistsQueryKey: () => ["saved-playlists"],
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQueryClient: () => ({ invalidateQueries: vi.fn(), setQueryData }),
  };
});

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ExplorePlaylistsPage />
    </QueryClientProvider>,
  );
}

describe("ExplorePlaylistsPage filters", () => {
  beforeEach(() => {
    fetchPublicPlaylists.mockReset();
    fetchPublicPlaylists.mockImplementation(async ({ filter }: { filter: string }) => {
      const savedIds = savedPlaylists.map((playlist) => playlist.id);
      const items = publicPlaylists.filter((playlist) => {
        if (filter === "SAVED") return savedIds.includes(playlist.id);
        if (filter === "NOT_SAVED") return !savedIds.includes(playlist.id);
        return true;
      });
      return { items, page: 0, size: 24, totalElements: items.length, hasMore: false };
    });
    saveMutate.mockReset();
    unsaveMutate.mockReset();
    setQueryData.mockReset();
    toastMocks.success.mockReset();
    toastMocks.error.mockReset();
    capturedSaveMutationConfig = undefined;
    capturedUnsaveMutationConfig = undefined;
  });

  function clickTab(name: string) {
    fireEvent.click(screen.getByRole("tab", { name }));
  }

  it("asks the server for the saved and unsaved tabs", async () => {
    renderPage();

    expect(await screen.findByText("Saved mix")).toBeVisible();
    expect(screen.getByText("Fresh mix")).toBeVisible();

    clickTab("Saved");

    await waitFor(() => expect(screen.queryByText("Fresh mix")).toBeNull());
    expect(screen.getByText("Saved mix")).toBeVisible();

    clickTab("Not saved");

    expect(await screen.findByText("Fresh mix")).toBeVisible();
    await waitFor(() => expect(screen.queryByText("Saved mix")).toBeNull());
  });

  it("appends the next page on request", async () => {
    const [savedMix, freshMix] = publicPlaylists;
    fetchPublicPlaylists.mockImplementation(async ({ page }: { page: number }) => ({
      items: page === 0 ? [savedMix] : [freshMix],
      page,
      size: 1,
      totalElements: 2,
      hasMore: page === 0,
    }));
    renderPage();
    expect(await screen.findByText("Saved mix")).toBeVisible();
    expect(screen.queryByText("Fresh mix")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));

    expect(await screen.findByText("Fresh mix")).toBeVisible();
    expect(screen.getByText("Saved mix")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
    expect(fetchPublicPlaylists).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, size: 24 }),
      undefined,
      expect.anything(),
    );
  });

  it("sends the search term to the server", async () => {
    renderPage();
    await screen.findByText("Saved mix");

    fireEvent.change(screen.getByPlaceholderText("Search by name or owner"), {
      target: { value: "  fresh " },
    });

    await waitFor(() =>
      expect(fetchPublicPlaylists).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: "fresh", page: 0 }),
        undefined,
        expect.anything(),
      ),
    );
  });

  it("removes a saved playlist with its Saved button", async () => {
    fetchPublicPlaylists.mockResolvedValue({ items: savedPlaylists, page: 0, size: 24, totalElements: 1, hasMore: false });
    renderPage();
    await screen.findByText("Saved mix");

    fireEvent.click(screen.getByRole("button", { name: "Saved" }));

    expect(unsaveMutate).toHaveBeenCalledWith({ playlistId: 11 });
    expect(saveMutate).not.toHaveBeenCalled();

    capturedUnsaveMutationConfig?.onSuccess?.();
    const [, updateSaved] = setQueryData.mock.lastCall as [unknown, (playlists: typeof publicPlaylists) => typeof publicPlaylists];
    expect(updateSaved(publicPlaylists).map((playlist) => playlist.id)).toEqual([12]);
  });

  it("toasts an error when removing fails", async () => {
    renderPage();
    await screen.findByText("Saved mix");

    capturedUnsaveMutationConfig?.onError?.();

    expect(toastMocks.error).toHaveBeenCalledWith("Couldn't remove that playlist. Try again.");
  });

  it("links each card to its playlist detail", async () => {
    renderPage();
    await screen.findByText("Saved mix");

    expect(screen.getByRole("link", { name: "Open Saved mix" })).toHaveAttribute(
      "href",
      "/playlists/11",
    );
  });

  it("saves an unsaved playlist", async () => {
    renderPage();
    await screen.findByText("Fresh mix");

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(saveMutate).toHaveBeenCalledWith({ playlistId: 12 });
  });

  it("toasts on a successful save", async () => {
    renderPage();
    await screen.findByText("Fresh mix");

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    capturedSaveMutationConfig?.onSuccess?.();

    await waitFor(() => expect(toastMocks.success).toHaveBeenCalledWith("Saved"));
  });

  it("toasts an error when saving fails", async () => {
    renderPage();
    await screen.findByText("Fresh mix");

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    capturedSaveMutationConfig?.onError?.();

    await waitFor(() =>
      expect(toastMocks.error).toHaveBeenCalledWith("Couldn't save that playlist. Try again."),
    );
  });
});

describe("ExplorePlaylistsPage empty and error states", () => {
  beforeEach(() => {
    fetchPublicPlaylists.mockReset();
  });

  it("says when there are no public playlists", async () => {
    fetchPublicPlaylists.mockResolvedValue({ items: [], page: 0, size: 24, totalElements: 0, hasMore: false });
    renderPage();

    expect(await screen.findByText("No public playlists yet")).toBeVisible();
  });

  it("says when the playlists cannot be loaded", async () => {
    fetchPublicPlaylists.mockRejectedValue(new Error("Network error"));
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load playlists.");
  });
});
