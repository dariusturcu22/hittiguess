import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AdminLayout from "./layout";

let currentPathname = "/admin";
let isMobileViewport = false;
let currentUserResponse: { data?: { role?: string; twoFactorEnabled?: boolean }; isLoading: boolean } = { isLoading: false };

vi.mock("next/navigation", () => ({
  usePathname: () => currentPathname,
}));

vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: () => isMobileViewport,
}));

vi.mock("@/hooks/generated/user-management/user-management", () => ({
  useGetCurrentUser: () => currentUserResponse,
}));

function renderLayout() {
  return render(
    <AdminLayout>
      <p>Admin page content</p>
    </AdminLayout>,
  );
}

describe("AdminLayout", () => {
  beforeEach(() => {
    currentPathname = "/admin";
    isMobileViewport = false;
    currentUserResponse = { isLoading: false };
  });

  it("shows a loading state while the account is loading", () => {
    currentUserResponse = { isLoading: true };
    renderLayout();

    expect(screen.getByText("Checking admin access...")).toBeInTheDocument();
    expect(screen.queryByText("Admin page content")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Admin sections" })).not.toBeInTheDocument();
  });

  it("shows the denial for a non-admin account", () => {
    currentUserResponse = { data: { role: "USER" }, isLoading: false };
    renderLayout();

    expect(screen.getByRole("heading", { name: "Admins only" })).toBeInTheDocument();
    expect(screen.queryByText("Admin page content")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Admin sections" })).not.toBeInTheDocument();
  });

  it("shows the denial when the account could not be loaded", () => {
    renderLayout();

    expect(screen.getByRole("heading", { name: "Admins only" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Admin sections" })).not.toBeInTheDocument();
  });

  it("asks an admin without two-factor to turn it on", () => {
    currentUserResponse = { data: { role: "ADMIN", twoFactorEnabled: false }, isLoading: false };
    renderLayout();

    expect(screen.getByRole("heading", { name: "Turn on two-factor" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Set it up in settings" })).toHaveAttribute("href", "/settings");
    expect(screen.queryByText("Admin page content")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Admin sections" })).not.toBeInTheDocument();
  });

  it("renders the page and all five section tabs for an admin account", () => {
    currentUserResponse = { data: { role: "ADMIN", twoFactorEnabled: true }, isLoading: false };
    renderLayout();

    expect(screen.getByText("Admin page content")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Admins only" })).not.toBeInTheDocument();

    const tabs = screen.getAllByRole("link", { name: /Dashboard|Backfill queue|Song catalog|Reports|Audit log/ });
    expect(tabs.map((tab) => tab.getAttribute("href"))).toEqual([
      "/admin",
      "/admin/backfill-queue",
      "/admin/songs",
      "/admin/reports",
      "/admin/audit",
    ]);
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
  });

  it("highlights the parent section tab on nested admin routes", () => {
    currentUserResponse = { data: { role: "ADMIN", twoFactorEnabled: true }, isLoading: false };
    currentPathname = "/admin/songs/recheck";
    const { rerender } = renderLayout();
    expect(screen.getByRole("link", { name: "Song catalog" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Dashboard" })).not.toHaveAttribute("aria-current");

    currentPathname = "/admin/backfill-queue/youtube";
    rerender(
      <AdminLayout>
        <p>Admin page content</p>
      </AdminLayout>,
    );
    expect(screen.getByRole("link", { name: "Backfill queue" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Song catalog" })).not.toHaveAttribute("aria-current");
  });

  it("uses short tab labels on phone viewports", () => {
    currentUserResponse = { data: { role: "ADMIN", twoFactorEnabled: true }, isLoading: false };
    isMobileViewport = true;
    renderLayout();

    expect(screen.getByRole("link", { name: "Queue" })).toHaveAttribute("href", "/admin/backfill-queue");
    expect(screen.getByRole("link", { name: "Songs" })).toHaveAttribute("href", "/admin/songs");
    expect(screen.getByRole("link", { name: "Audit" })).toHaveAttribute("href", "/admin/audit");
  });
});
