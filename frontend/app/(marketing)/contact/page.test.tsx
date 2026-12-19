import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ContactPage, { metadata } from "./page";
import { GITHUB_ISSUES_URL } from "@/components/public-footer";

describe("ContactPage", () => {
  it("exports document metadata", () => {
    expect(metadata.title).toBe("Contact");
    expect(metadata.alternates.canonical).toBe("/contact");
    expect(metadata.description).toContain("reach hittiguess");
  });

  it("renders the project mailbox link", () => {
    render(<ContactPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Contact" })).toBeInTheDocument();
    const mailLinks = screen.getAllByRole("link", { name: "contact@hittiguess.com" });
    expect(mailLinks.length).toBeGreaterThanOrEqual(1);
    for (const link of mailLinks) {
      expect(link).toHaveAttribute("href", "mailto:contact@hittiguess.com");
    }
  });

  it("renders the GitHub issues link", () => {
    render(<ContactPage />);

    const issuesLink = screen.getByRole("link", { name: "Open an issue on GitHub" });
    expect(issuesLink).toHaveAttribute("href", GITHUB_ISSUES_URL);
  });

  it("explains how to report abuse and a wrong song year", () => {
    render(<ContactPage />);

    expect(screen.getByRole("heading", { name: "Report abuse" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Report a wrong song year" })).toBeInTheDocument();
    expect(screen.getByText(/abusive content is removed/i)).toBeInTheDocument();
    expect(screen.getByText(/Report button on the song page/i)).toBeInTheDocument();
  });

  it("renders the shared public header and footer", () => {
    render(<ContactPage />);

    expect(screen.getByRole("navigation", { name: "Page navigation" })).toBeInTheDocument();
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("link", { name: "Contact" })).toHaveAttribute("href", "/contact");
  });
});
