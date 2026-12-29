import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { GameMessages } from "./game-messages";

const MESSAGES = ["Ana guessed the artist", "Ben guessed the title", "Cleo guessed the artist"].map((text, key) => ({ key, text, isLeaving: false }));

describe("GameMessages", () => {
  it("stacks three guesses and the skip notice and takes no taps", () => {
    const { container } = render(<GameMessages messages={MESSAGES} noticeText="Song skipped" players={[]} layoutKind="wide" />);

    expect(container.querySelectorAll("[data-game-message]")).toHaveLength(MESSAGES.length + 1);
    expect(container.querySelector("[data-game-messages]")).toHaveClass("pointer-events-none", "right-6");
  });

  it("shows only the newest message where there is little room", () => {
    render(<GameMessages messages={MESSAGES} players={[]} layoutKind="compact" />);

    expect(screen.getByText("Cleo guessed the artist")).toBeInTheDocument();
    expect(screen.queryByText("Ana guessed the artist")).toBeNull();
  });

  it("shows one line on a phone, in the free row between the top buttons", () => {
    const guesses = [{ key: 1, playerId: 7, playerName: "Ana", text: "Ana guessed the title", isLeaving: false }, { key: 2, playerId: 8, playerName: "Ben", text: "Ben guessed the artist", isLeaving: false }];
    const { container } = render(<GameMessages messages={guesses} players={[{ id: 7 }, { id: 8 }]} layoutKind="phone" />);

    expect(container.querySelectorAll("[data-game-message]")).toHaveLength(1);
    expect(container.querySelector("[data-game-messages]")).toHaveClass("top-6", "inset-x-[76px]");
    expect(container).toHaveTextContent("Ben guessed the artist");
  });

  it("joins the two guesses of one player where only one line fits", () => {
    const guesses = ["Ana guessed the artist", "Ana guessed the title"].map((text, key) => ({ key, playerId: 7, playerName: "Ana", text, isLeaving: false }));
    const { container } = render(<GameMessages messages={guesses} players={[{ id: 7 }]} layoutKind="compact" hasFreeHeaderRow />);

    expect(container).toHaveTextContent("Ana guessed both");
    expect(container.querySelector("[data-game-messages]")).toHaveClass("top-2");
  });
});
