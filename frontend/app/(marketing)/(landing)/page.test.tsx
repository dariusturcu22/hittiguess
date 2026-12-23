import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import LandingPage from "./page";

vi.mock("./landing-auth-redirect", () => ({
  LandingAuthRedirect: () => <div data-testid="landing-auth-redirect" />,
}));

vi.mock("./landing-header", () => ({
  LandingHeader: () => <header />,
}));

describe("LandingPage", () => {
  it("renders the signed-in redirect for every visitor", () => {
    render(<LandingPage />);

    expect(screen.getByTestId("landing-auth-redirect")).toBeTruthy();
  });

  it("leads the calls to action to the real register and login routes", () => {
    render(<LandingPage />);

    const registerLinks = screen.getAllByRole("link", { name: "Start a session" });
    expect(registerLinks.length).toBeGreaterThan(0);
    registerLinks.forEach((link) => expect(link.getAttribute("href")).toBe("/register"));
    screen.getAllByRole("link", { name: /sign in/i }).forEach((link) => expect(link.getAttribute("href")).toBe("/login"));
    screen.getAllByRole("link", { name: /join a game with a code/i }).forEach((link) => expect(link.getAttribute("href")).toBe("/join"));
  });

  it("renders both desktop and mobile structure variants for responsive viewports", () => {
    const { container } = render(<LandingPage />);

    expect(container.querySelector(".desktop-path")).toBeTruthy();
    expect(container.querySelector(".mobile-path")).toBeTruthy();

    const mobileOnlyElements = container.querySelectorAll(".mobile-only");
    expect(mobileOnlyElements.length).toBeGreaterThan(0);

    const desktopOnlyElements = container.querySelectorAll(".desktop-only");
    expect(desktopOnlyElements.length).toBeGreaterThan(0);

    expect(screen.getByText("How a round works")).toBeVisible();
    expect(screen.getByText(/YOUR MUSIC/)).toBeVisible();
    expect(screen.getByText(/BET IT/)).toBeVisible();
    expect(screen.getByText(/PLAY TOGETHER/)).toBeVisible();
  });

  it("renders the playlist, betting, and chat showcase cards", () => {
    render(<LandingPage />);

    expect(screen.getByText("Road trip")).toBeInTheDocument();
    expect(screen.getByText("90s night")).toBeInTheDocument();
    expect(screen.getByText("Wedding")).toBeInTheDocument();
    expect(screen.getByText("NIRVANA")).toBeInTheDocument();
    expect(screen.getByText("Voice chat live")).toBeInTheDocument();
  });

  it("shows the three steps with a screenshot per theme", () => {
    render(<LandingPage />);

    expect(screen.getByRole("heading", { name: "Play in three steps" })).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: "A lobby with three players and the code to join" })).toHaveLength(2);
    expect(screen.getByRole("heading", { name: "3. See the year" })).toBeInTheDocument();
  });

  it("answers the launch questions", () => {
    render(<LandingPage />);

    for (const question of ["Is it free?", "Are there ads?", "Do I need an account?", "Which browsers work?", "Where does the music play?"]) {
      expect(screen.getByText(question)).toBeInTheDocument();
    }
  });

  it("uses margin-inline-start on .hero-timeline for RTL support", () => {
    const cssPath = path.join(process.cwd(), "app/(marketing)/(landing)/landing.css");
    const cssContent = readFileSync(cssPath, "utf8");
    const heroTimelineRule = cssContent.match(/\.hero-timeline\s*\{[^}]*\}/)?.[0] ?? "";

    expect(heroTimelineRule).toContain("margin-inline-start: auto;");
    expect(heroTimelineRule).not.toContain("margin-left:");
  });
});
