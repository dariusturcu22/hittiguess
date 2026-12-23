import { render, screen, within } from "@testing-library/react";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import proxy from "@/proxy";
import LegalIndexPage from "./page";
import PrivacyPolicyPage from "../privacy/page";
import TermsOfServicePage from "../terms/page";

describe("legal pages", () => {
  it("renders the privacy policy with its last updated date and key sections", () => {
    render(<PrivacyPolicyPage />);

    expect(screen.getByRole("heading", { name: "Privacy Policy" })).toBeInTheDocument();
    expect(screen.getByText(/Last updated: 2026-12-23/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Who is responsible" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "How long data is kept" })).toBeInTheDocument();
    expect(screen.getByText(/ANSPDCP/)).toBeInTheDocument();
  });

  it("renders the terms of service with its last updated date and licence grant", () => {
    render(<TermsOfServicePage />);

    expect(screen.getByRole("heading", { name: "Terms of Service" })).toBeInTheDocument();
    expect(screen.getByText(/Last updated: 2026-12-23/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Content you add" })).toBeInTheDocument();
    expect(screen.getByText(/non-exclusive licence/)).toBeInTheDocument();
  });

  it("renders the legal index linking to all four public documents", () => {
    render(<LegalIndexPage />);

    expect(screen.getByRole("heading", { name: "Legal", level: 1 })).toBeInTheDocument();
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("link", { name: /Privacy Policy/ })).toHaveAttribute("href", "/privacy");
    expect(main.getByRole("link", { name: /Terms of Service/ })).toHaveAttribute("href", "/terms");
    expect(main.getByRole("link", { name: /Copyright/ })).toHaveAttribute("href", "/copyright");
    expect(main.getByRole("link", { name: /Credits & Licences/ })).toHaveAttribute("href", "/credits");
  });

  it.each(["/privacy", "/terms", "/legal"])("allows signed-out access to %s", (routePath) => {
    const request = new NextRequest(`http://localhost:3000${routePath}`);
    const response = proxy(request);

    expect(response.headers.get("location")).toBeNull();
  });
});
