import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import LandingPage from "./page";

vi.mock("./landing-header", () => ({
  LandingHeader: () => <header />,
}));

describe("LandingPage", () => {
  it("leads the calls to action to the real register and login routes", () => {
    render(<LandingPage />);

    const registerLinks = screen.getAllByRole("link", { name: "Start a game" });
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
    expect(screen.getByText("Got a playlist?")).toBeVisible();
    expect(screen.getByText(/Don’t trust/)).toBeVisible();
    expect(screen.getByText(/Bring/)).toBeVisible();
  });

  it("renders the playlist and betting showcase cards", () => {
    render(<LandingPage />);

    expect(screen.getByText("Road trip")).toBeInTheDocument();
    expect(screen.getByText("90s night")).toBeInTheDocument();
    expect(screen.getByText("House party")).toBeInTheDocument();
    expect(screen.getByText("Nirvana")).toBeInTheDocument();
  });

  it("shows the three steps with a screenshot per theme", () => {
    render(<LandingPage />);

    expect(screen.getByRole("heading", { name: "Start in a minute" })).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: "A lobby with three players and the code to join" })).toHaveLength(2);
    expect(screen.getByRole("heading", { name: "2. Share the code" })).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: "The page where a friend enters the four letters of the code" })).toHaveLength(2);
    expect(screen.getByRole("heading", { name: "3. Press start" })).toBeInTheDocument();
  });

  it("opens and closes with the same dare", () => {
    render(<LandingPage />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/Think you\s*know music\?\s*Prove it\./);
    expect(screen.getByRole("heading", { name: "Ready to prove it?" })).toBeInTheDocument();
  });

  it("shows four different covers on every playlist", () => {
    const { container } = render(<LandingPage />);

    const covers = [...container.querySelectorAll(".showcase-covers img")].map((cover) => cover.getAttribute("src"));
    expect(covers).toHaveLength(12);
    expect(new Set(covers).size).toBe(covers.length);
  });

  it("bets with the coin of the game", () => {
    const { container } = render(<LandingPage />);

    expect(container.querySelector(".bet-token-badge")).toHaveTextContent("$");
  });

  it("shows as many different players as a room holds", () => {
    const { container } = render(<LandingPage />);

    const pictures = [...container.querySelectorAll(".crowd-player img")].map((picture) => picture.getAttribute("src"));
    expect(new Set(pictures).size).toBe(16);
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
