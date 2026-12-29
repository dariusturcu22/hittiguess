import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FAQ_ENTRIES, LandingFaq } from "./landing-faq";

describe("LandingFaq", () => {
  it("keeps every answer in the page while it is closed", () => {
    render(<LandingFaq />);

    for (const entry of FAQ_ENTRIES) {
      expect(screen.getByRole("button", { name: entry.question })).toHaveAttribute("aria-expanded", "false");
      expect(screen.getByText(entry.answer)).toBeInTheDocument();
    }
  });

  it("opens and closes one question without touching the others", () => {
    render(<LandingFaq />);
    const [firstQuestion, secondQuestion] = screen.getAllByRole("button");

    fireEvent.click(firstQuestion);
    expect(firstQuestion).toHaveAttribute("aria-expanded", "true");
    expect(secondQuestion).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(firstQuestion);
    expect(firstQuestion).toHaveAttribute("aria-expanded", "false");
  });

  it("uses real buttons that the keyboard reaches, tied to their answers", () => {
    render(<LandingFaq />);

    for (const question of screen.getAllByRole("button")) {
      question.focus();
      expect(question).toHaveFocus();
      expect(document.getElementById(question.getAttribute("aria-controls") ?? "")).toHaveAttribute("aria-labelledby", question.id);
    }
  });
});
