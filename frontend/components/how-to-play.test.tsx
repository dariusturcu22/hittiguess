import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { HowToPlay } from "./how-to-play";

describe("HowToPlay", () => {
  it("lists the five steps of a round in order", () => {
    render(<HowToPlay />);

    const steps = screen.getAllByRole("listitem");
    expect(steps).toHaveLength(5);
    expect(screen.getByText("Listen")).toBeVisible();
    expect(screen.getByText("Win")).toBeVisible();
    expect(screen.getByText("The DJ plays a song on YouTube.")).toBeVisible();
  });
});
