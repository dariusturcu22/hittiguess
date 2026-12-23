import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { LobbyCustomPicker } from "./lobby-custom-picker";

function renderPicker(state: { isLoading?: boolean; isLoadFailed?: boolean }) {
  render(<LobbyCustomPicker playlists={[]} selectedPlaylistIds={[]} isSaving={false} error="" onToggle={vi.fn()} onConfirm={vi.fn()} onBack={vi.fn()} onClose={vi.fn()} {...state} />);
}

describe("LobbyCustomPicker states", () => {
  it("shows a loading message", () => {
    renderPicker({ isLoading: true });
    expect(screen.getByRole("status")).toHaveTextContent("Loading playlists...");
  });

  it("shows an error message", () => {
    renderPicker({ isLoadFailed: true });
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load your playlists.");
  });

  it("says when there is nothing to pick", () => {
    renderPicker({});
    expect(screen.getByText("No playlists yet. Make one in Playlists.")).toBeVisible();
  });
});
