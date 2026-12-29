import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TurnStatus } from "./turn-status";

const DEADLINE = new Date(Date.now() + 90_500).toISOString();

describe("TurnStatus", () => {
  it("shows the title, the clock and one instruction", () => {
    render(<TurnStatus title="Your turn" titleClassName="text-primary" deadline={DEADLINE} instruction="Drag the card to its place." />);

    expect(screen.getByText("Your turn")).toBeVisible();
    expect(screen.getByRole("timer")).toHaveTextContent(/^1:3\d$/);
    expect(screen.getByText("Drag the card to its place.")).toBeVisible();
  });

  it("leaves the instruction to the page when compact and shows no clock without a deadline", () => {
    render(<TurnStatus title="Your turn" titleClassName="text-primary" deadline={undefined} instruction="Drag the card to its place." isCompact />);

    expect(screen.queryByText("Drag the card to its place.")).toBeNull();
    expect(screen.queryByRole("timer")).toBeNull();
  });
});
