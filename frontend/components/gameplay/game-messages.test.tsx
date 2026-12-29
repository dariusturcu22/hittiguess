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
});
