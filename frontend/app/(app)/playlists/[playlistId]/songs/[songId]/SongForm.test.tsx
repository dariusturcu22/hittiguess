import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { CreateSongRequestCountry, SongDTO, SongDTOVerificationStatus } from "@/hooks/models";
import { SongForm } from "./SongForm";

const updateSong = vi.fn();

vi.mock("next/link", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/hooks/generated/playlist-management/playlist-management", () => ({
  getGetPlaylistQueryKey: () => ["playlist"],
  getGetSongQueryKey: () => ["song"],
  useUpdateSong: () => ({ mutate: updateSong, isPending: false }),
}));

const song: SongDTO = {
  id: 1,
  artists: [{ name: "Test Artist" }],
  title: "Test Song",
  releaseYear: 1999,
  youtubeId: "abc12345678",
  verificationStatus: SongDTOVerificationStatus.MANUAL_ENTRY,
  country: CreateSongRequestCountry.NONE,
};

function renderForm() {
  return render(<QueryClientProvider client={new QueryClient()}><SongForm song={song} playlistId={1} backPath="/playlists/1" /></QueryClientProvider>);
}

describe("SongForm validation", () => {
  it("rejects a missing required field", () => {
    renderForm();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByText("Fill in the YouTube ID, title, and artist.")).toBeInTheDocument();
    expect(updateSong).not.toHaveBeenCalled();
  });

  it("rejects malformed YouTube IDs", () => {
    renderForm();
    fireEvent.change(screen.getByLabelText("YouTube ID"), { target: { value: "too-short" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByText("YouTube ID must be 11 characters.")).toBeInTheDocument();
    expect(updateSong).not.toHaveBeenCalled();
  });

  it("places Save changes before Cancel in DOM order", () => {
    renderForm();
    const saveButton = screen.getByRole("button", { name: "Save changes" });
    const cancelButton = screen.getByRole("button", { name: "Cancel" });
    expect(
      saveButton.compareDocumentPosition(cancelButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows why a shared song can't be edited directly", () => {
    const sharedSongMessage = "This song is also in playlists you can't edit. Report a correction instead so it can be reviewed.";
    updateSong.mockImplementationOnce((_variables: unknown, options: { onError: (error: unknown) => void }) => {
      options.onError({ response: { status: 409, data: { message: sharedSongMessage } } });
    });
    render(<QueryClientProvider client={new QueryClient()}><SongForm song={{ ...song, color: "abcdef" }} playlistId={1} backPath="/playlists/1" /></QueryClientProvider>);

    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(screen.getByText(sharedSongMessage)).toBeInTheDocument();
  });

  it("starts with an empty year for a song stored without one", () => {
    render(<QueryClientProvider client={new QueryClient()}><SongForm song={{ ...song, releaseYear: 0 }} playlistId={1} backPath="/playlists/1" /></QueryClientProvider>);

    expect(screen.getByLabelText("Release year")).toHaveValue(null);
  });
});
