import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AdminPlaylistButton } from "./lobby-playlist-button";

const PICKER_HINT = "Choose your playlist";

describe("AdminPlaylistButton", () => {
  it("points at the picker while nothing is chosen", () => {
    render(<AdminPlaylistButton playlist={{ label: "Choose the music", songCount: null, color: null, isChosen: false }} onOpen={vi.fn()} />);

    expect(screen.getByText(PICKER_HINT)).toBeVisible();
  });

  it("drops the hint after a choice and keeps the action in the button name", () => {
    render(<AdminPlaylistButton playlist={{ label: "Medium", songCount: null, color: null, isChosen: true }} onOpen={vi.fn()} />);

    expect(screen.queryByText(PICKER_HINT)).toBeNull();
    expect(screen.getByRole("button", { name: `Medium. ${PICKER_HINT}` })).toBeVisible();
  });
});
