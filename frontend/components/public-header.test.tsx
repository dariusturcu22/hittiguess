import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PublicHeader } from "./public-header";

vi.mock("@/components/theme-toggle", () => ({
  ThemeToggle: ({ className }: { className?: string }) => (
    <button type="button" className={className} aria-label="Toggle theme">
      Theme
    </button>
  ),
}));

describe("PublicHeader", () => {
  it("renders the brand link and theme toggle by default", () => {
    render(<PublicHeader />);

    expect(screen.getByRole("link", { name: "hittiguess home" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("navigation", { name: "Page navigation" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Toggle theme" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Home" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Log in" })).toBeNull();
  });

  it("renders Home and Log in links when requested", () => {
    render(<PublicHeader showHomeLink showLoginLink />);

    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
  });

  it("hides the theme toggle when disabled", () => {
    render(<PublicHeader showThemeToggle={false} />);

    expect(screen.queryByRole("button", { name: "Toggle theme" })).toBeNull();
  });
});
