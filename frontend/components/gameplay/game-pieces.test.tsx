import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TokenPile } from "./game-pieces";

const MAXIMUM_VISIBLE_COINS = 4;
const TOKEN_COUNTS_WITH_VISIBLE_COINS = [[1, 1], [3, 3], [6, MAXIMUM_VISIBLE_COINS]];

describe("TokenPile", () => {
  it.each(TOKEN_COUNTS_WITH_VISIBLE_COINS)("draws %i tokens as %i coins", (tokenCount, coinCount) => {
    render(<TokenPile tokenCount={tokenCount} label="Your tokens" />);

    expect(screen.getByLabelText(`Your tokens: ${tokenCount}`).textContent?.match(/\$/g)).toHaveLength(coinCount);
  });

  it("shows the number on one coin when it is counted", () => {
    render(<TokenPile tokenCount={6} label="Your tokens" countedSize="medium" />);

    expect(screen.getByRole("img", { name: "Your tokens: 6" })).toHaveTextContent("6");
  });
});
