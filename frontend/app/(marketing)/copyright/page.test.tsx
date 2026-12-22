import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import CopyrightPage, { metadata } from "./page";

describe("CopyrightPage", () => {
  it("exports document metadata", () => {
    expect(metadata.title).toBe("Copyright");
    expect(metadata.alternates.canonical).toBe("/copyright");
  });

  it("gives the project mailbox, the notice contents and the process", () => {
    render(<CopyrightPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Copyright" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "contact@hittiguess.com" })).toHaveAttribute(
      "href",
      "mailto:contact@hittiguess.com",
    );
    expect(screen.getByRole("heading", { name: "What a notice must contain" })).toBeInTheDocument();
    expect(screen.getByText("Your name and an email address for replies.")).toBeInTheDocument();
    expect(screen.getByText(/reviews the notice within 7 days/i)).toBeInTheDocument();
  });

  it("is linked from the shared footer", () => {
    render(<CopyrightPage />);

    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("link", { name: "Copyright" })).toHaveAttribute("href", "/copyright");
  });
});
