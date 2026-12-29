import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TokenPile } from "./game-pieces";

describe("TokenPile", () => {
  it.each([0, 1, 6, 25])("shows %i tokens as a number on one coin", (tokenCount) => {
    render(<TokenPile tokenCount={tokenCount} label="Your tokens" />);

    const pile = screen.getByRole("img", { name: `Your tokens: ${tokenCount}` });
    expect(pile).toHaveTextContent(new RegExp(`^${tokenCount}$`));
    expect(within(pile).queryByText("$")).not.toBeInTheDocument();
  });
});
