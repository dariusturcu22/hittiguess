import { act, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SongDetailPage from "./page";

const songQuery = vi.hoisted(() => ({ isLoading: false, isError: false }));

vi.mock("@/hooks/generated/playlist-management/playlist-management", () => ({
  useGetSong: () => ({ data: undefined, ...songQuery }),
  useGetPlaylist: () => ({ data: undefined }),
}));
vi.mock("./SongForm", () => ({ SongForm: () => null }));
vi.mock("./SongReadOnlyView", () => ({ SongReadOnlyView: () => null }));

const PARAMS = Promise.resolve({ playlistId: "7", songId: "9" });

async function renderPage() {
  await act(async () => {
    render(<Suspense fallback={null}><SongDetailPage params={PARAMS} /></Suspense>);
  });
}

describe("SongDetailPage", () => {
  beforeEach(() => {
    songQuery.isLoading = false;
    songQuery.isError = false;
  });

  it("shows a loading state", async () => {
    songQuery.isLoading = true;
    await renderPage();

    expect(screen.getByRole("status")).toHaveTextContent("Loading song...");
  });

  it("shows an error with a way back when the song cannot be loaded", async () => {
    songQuery.isError = true;
    await renderPage();

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load this song.");
    expect(screen.getByRole("link", { name: "Back to playlist" })).toHaveAttribute("href", "/playlists/7");
  });
});
