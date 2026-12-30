import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppSidebar } from "./app-sidebar";
import { PLAYLIST_IMPORT_STARTED_EVENT_NAME } from "@/lib/playlist-import-job";

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    className,
    title,
    "aria-label": ariaLabel,
    "aria-current": ariaCurrent,
  }: {
    children: ReactNode;
    href: string;
    className?: string;
    title?: string;
    "aria-label"?: string;
    "aria-current"?: "page";
  }) => (
    <a
      href={typeof href === "string" ? href : "#"}
      className={className}
      title={title}
      aria-label={ariaLabel}
      aria-current={ariaCurrent}
    >
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => currentPathname,
  useRouter: () => ({ push: routerPush }),
}));

const routerPush = vi.hoisted(() => vi.fn());

vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }),
}));

vi.mock("@/hooks/generated/group-management/group-management", () => ({
  useGetActiveMembership: () => ({ data: activeMembership }),
}));

let currentPathname = "/playlists";
let activeMembership: { id: number } | undefined;

let activeImportResponse: { data?: unknown; isError: boolean } = { isError: false, data: undefined };

vi.mock("@/hooks/generated/playlist-import-jobs/playlist-import-jobs", () => ({
  useActiveImport: () => activeImportResponse,
}));

let currentUserRole: string | undefined;

vi.mock("@/hooks/generated/user-management/user-management", () => ({
  useGetCurrentUser: () => ({ data: currentUserRole ? { role: currentUserRole } : undefined }),
}));

vi.mock("@/components/nav-user", () => ({
  NavUser: () => <div data-testid="account-entry" />,
}));

const RUNNING_JOB = {
  id: "job-1",
  playlistId: 7,
  status: "RUNNING",
  items: [
    { youtubeId: "video-1", status: "RESOLVED", songId: 101 },
    { youtubeId: "video-2", status: "ALREADY_KNOWN", songId: 102 },
    { youtubeId: "video-3", status: "PENDING" },
  ],
};

function renderSidebar() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <AppSidebar />
    </QueryClientProvider>,
  );
}

describe("AppSidebar import progress", () => {
  beforeEach(() => {
    window.localStorage.clear();
    routerPush.mockReset();
    activeImportResponse = { isError: false, data: undefined };
    currentPathname = "/playlists";
    activeMembership = undefined;
  });

  it("shows the progress popup with counts for the stored job", () => {
    window.localStorage.setItem(
      "hittiguess-active-playlist-import",
      JSON.stringify({ importJobId: "job-1", playlistId: 7 }),
    );
    activeImportResponse = { data: RUNNING_JOB, isError: false };
    renderSidebar();

    expect(screen.getByTitle("Import in progress")).toBeVisible();
    expect(screen.getByText("2 of 3 songs processed so far.")).toBeVisible();
    expect(screen.getByText("1 added")).toBeVisible();
    expect(screen.getByText("1 known")).toBeVisible();
  });

  it("appears when a new import starts", () => {
    activeImportResponse = { data: RUNNING_JOB, isError: false };
    renderSidebar();

    expect(screen.queryByTitle("Import in progress")).toBeNull();

    act(() => {
      window.dispatchEvent(
        new CustomEvent(PLAYLIST_IMPORT_STARTED_EVENT_NAME, {
          detail: { importJobId: "job-1", playlistId: 7 },
        }),
      );
    });

    expect(screen.getByTitle("Import in progress")).toBeVisible();
  });

  it("opens the import progress page from the indicator", () => {
    window.localStorage.setItem(
      "hittiguess-active-playlist-import",
      JSON.stringify({ importJobId: "job-1", playlistId: 7 }),
    );
    activeImportResponse = { data: RUNNING_JOB, isError: false };
    renderSidebar();

    fireEvent.click(screen.getByTitle("Import in progress"));

    expect(routerPush).toHaveBeenCalledWith("/playlists/7/import/youtube");
  });

  it("clears the indicator once the job is gone", () => {
    window.localStorage.setItem(
      "hittiguess-active-playlist-import",
      JSON.stringify({ importJobId: "job-1", playlistId: 7 }),
    );
    activeImportResponse = { data: RUNNING_JOB, isError: false };
    const view = renderSidebar();

    expect(screen.getByTitle("Import in progress")).toBeVisible();

    activeImportResponse = { isError: false, data: undefined };
    view.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <AppSidebar />
      </QueryClientProvider>,
    );

    expect(screen.queryByTitle("Import in progress")).toBeNull();
    expect(window.localStorage.getItem("hittiguess-active-playlist-import")).toBeNull();
  });
});

describe("AppSidebar play and lobby entry", () => {
  beforeEach(() => {
    currentPathname = "/playlists";
    activeMembership = undefined;
  });

  it("hides the group button without an active group", () => {
    const { container } = renderSidebar();

    expect(container.querySelector('a[href^="/groups/"]')).toBeNull();
  });

  it("marks the primary navigation and the current page", () => {
    const { container } = renderSidebar();

    const primaryNav = container.querySelector('nav[aria-label="Primary"]');
    expect(primaryNav).not.toBeNull();
    expect(primaryNav?.querySelector('a[href="/playlists"]')?.getAttribute("aria-current")).toBe("page");
    expect(primaryNav?.querySelector('a[href="/explore"]')?.getAttribute("aria-current")).toBeNull();
  });

  it("leads to the Play page until the player is in a lobby", () => {
    renderSidebar();

    expect(screen.getByRole("link", { name: "Play" })).toHaveAttribute("href", "/play");
    expect(screen.getByRole("link", { name: "hittiguess home" })).toHaveAttribute("href", "/");
  });

  it("turns the first entry into the lobby, once, while the player is in one", () => {
    activeMembership = { id: 4 };
    const { container } = renderSidebar();

    expect(screen.getByRole("link", { name: "Lobby" })).toHaveAttribute("href", "/groups/4");
    expect(container.querySelectorAll('a[href="/groups/4"]')).toHaveLength(1);
    expect(screen.queryByRole("link", { name: "Play" })).toBeNull();
  });

  it("marks the lobby entry on the lobby page", () => {
    activeMembership = { id: 4 };
    currentPathname = "/groups/4";
    renderSidebar();

    expect(screen.getByRole("link", { name: "Lobby" })).toHaveAttribute("aria-current", "page");
  });
});

describe("AppSidebar admin group", () => {
  beforeEach(() => {
    currentPathname = "/playlists";
    currentUserRole = undefined;
    activeMembership = undefined;
    activeImportResponse = { isError: false, data: undefined };
  });

  it("hides the admin link for a regular account", () => {
    currentUserRole = "USER";
    renderSidebar();

    expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
  });

  it("hides the admin link while the account is unknown", () => {
    renderSidebar();

    expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
  });

  it("shows one Admin link pointing to the dashboard for an admin account", () => {
    currentUserRole = "ADMIN";
    renderSidebar();

    const adminLink = screen.getByRole("link", { name: "Admin" });
    expect(adminLink).toHaveAttribute("href", "/admin");
    expect(adminLink).toHaveAttribute("title", "Admin");
  });

  it.each([
    "/admin",
    "/admin/reports",
    "/admin/songs",
    "/admin/songs/recheck",
    "/admin/backfill-queue/youtube",
  ])("marks the Admin link active on %s", (adminPath) => {
    currentUserRole = "ADMIN";
    currentPathname = adminPath;
    renderSidebar();

    expect(screen.getByRole("link", { name: "Admin" })).toHaveAttribute("aria-current", "page");
  });

  it("marks the Admin link inactive outside admin routes", () => {
    currentUserRole = "ADMIN";
    currentPathname = "/playlists";
    renderSidebar();

    expect(screen.getByRole("link", { name: "Admin" })).not.toHaveAttribute("aria-current");
  });
});

describe("AppSidebar on short screens", () => {
  const MINIMUM_TOUCH_TARGET_PX = 36;
  const TAILWIND_SPACING_PX = 4;

  function smallestSizePx(className: string) {
    const arbitrarySizes = [...className.matchAll(/(?:size|h|w)-\[\d+px\]/g)].map(
      ([matchedClass]) => Number(matchedClass.replace(/\D/g, "")),
    );
    const scaleSizes = [...className.matchAll(/(?:size|h|w)-\d+(?![\w[])/g)].map(
      ([matchedClass]) => Number(matchedClass.replace(/\D/g, "")) * TAILWIND_SPACING_PX,
    );
    return Math.min(...arbitrarySizes, ...scaleSizes);
  }

  beforeEach(() => {
    currentPathname = "/admin";
    currentUserRole = "ADMIN";
    activeMembership = { id: 4 };
    activeImportResponse = { isError: false, data: undefined };
  });

  it("scrolls only the middle section and keeps the play button and theme toggle outside it", () => {
    renderSidebar();
    const scrollArea = screen.getByTestId("rail-scroll-area");

    expect(scrollArea.className).toContain("overflow-y-auto");
    expect(scrollArea.className).toContain("min-h-0");
    expect(scrollArea.className).toContain("rail-scroll-area");
    expect(scrollArea.className).not.toContain("scrollbar-hidden");
    expect(scrollArea).toContainElement(screen.getByTitle("Your playlists"));
    expect(scrollArea).toContainElement(screen.getByRole("link", { name: "Admin" }));
    expect(scrollArea).not.toContainElement(screen.getByTitle("Go to your lobby"));
    expect(scrollArea).not.toContainElement(screen.getByTitle("Toggle theme"));
  });

  it("keeps every rail target at least 36 px at every height step", () => {
    renderSidebar();
    const targets = [
      screen.getByTitle("Go to your lobby"),
      screen.getByTitle("Your playlists"),
      screen.getByTitle("Game history"),
      screen.getByRole("link", { name: "Admin" }),
      screen.getByTitle("Toggle theme"),
    ];

    for (const target of targets) {
      expect(target.className).toMatch(/very-short:/);
      expect(smallestSizePx(target.className)).toBeGreaterThanOrEqual(MINIMUM_TOUCH_TARGET_PX);
    }
  });

  it("keeps the admin link visually distinct", () => {
    renderSidebar();

    const adminLink = screen.getByRole("link", { name: "Admin" });
    expect(adminLink.className).toContain("text-destructive");
    expect(adminLink.className).toContain("ring-destructive");
  });
});

describe("AppSidebar on session pages", () => {
  beforeEach(() => {
    currentPathname = "/sessions/1";
    currentUserRole = undefined;
    activeMembership = { id: 4 };
    activeImportResponse = { isError: false, data: undefined };
  });

  it("collapses the rail behind a 48px menu button and opens the drawer", () => {
    const { container } = renderSidebar();
    const rail = container.querySelector("aside");

    const menuButton = screen.getByRole("button", { name: "Open navigation" });
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
    expect(menuButton.className).toContain("size-12");
    expect(menuButton.className).toContain("left-4");
    expect(menuButton.className).toContain("top-6");
    expect(menuButton.className).toContain("xl:hidden");
    expect(rail?.className).toContain("max-xl:fixed");
    expect(rail?.className).toContain("max-xl:-translate-x-full");
    expect(rail?.className).toContain("max-xl:invisible");

    fireEvent.click(menuButton);
    expect(screen.getByRole("button", { name: "Close navigation" })).toHaveAttribute("aria-expanded", "true");
    expect(rail?.className).toContain("max-xl:translate-x-0");
    expect(rail?.className).toContain("max-xl:visible");
    expect(screen.getByRole("button", { name: "Close navigation overlay" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Close navigation overlay" }));
    expect(screen.getByRole("button", { name: "Open navigation" })).toHaveAttribute("aria-expanded", "false");
    expect(rail?.className).toContain("max-xl:-translate-x-full");
  });

  it("closes the drawer on Escape", () => {
    renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    expect(screen.getByRole("button", { name: "Close navigation overlay" })).toBeVisible();

    fireEvent.keyDown(window, { key: "Escape" });

    expect(screen.getByRole("button", { name: "Open navigation" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Close navigation overlay" })).toBeNull();
  });

  it("keeps the rail in the flow on other routes", () => {
    currentPathname = "/playlists";
    const { container } = renderSidebar();

    expect(screen.queryByRole("button", { name: "Open navigation" })).toBeNull();
    expect(container.querySelector("aside")?.className).not.toContain("max-xl:fixed");
  });
});

function stubPhoneViewport() {
  const originalMatchMedia = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query.includes("767"),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return () => {
    window.matchMedia = originalMatchMedia;
  };
}

describe("AppSidebar phone bottom bar", () => {
  let restoreMatchMedia: (() => void) | undefined;

  beforeEach(() => {
    restoreMatchMedia = stubPhoneViewport();
    currentPathname = "/playlists";
    activeMembership = undefined;
    currentUserRole = undefined;
    activeImportResponse = { isError: false, data: undefined };
  });

  afterEach(() => {
    restoreMatchMedia?.();
  });

  it.each([
    { pathname: "/play", currentEntry: "Play" },
    { pathname: "/playlists", currentEntry: "Playlists" },
    { pathname: "/playlists/7/songs/add", currentEntry: "Playlists" },
    { pathname: "/explore", currentEntry: "Explore" },
    { pathname: "/history", currentEntry: "History" },
    { pathname: "/history/3", currentEntry: "History" },
    { pathname: "/settings", currentEntry: null },
    { pathname: "/admin", currentEntry: null },
  ])("shows the bottom bar instead of the side rail on $pathname", ({ pathname, currentEntry }) => {
    currentPathname = pathname;
    const { container } = renderSidebar();

    expect(container.querySelector("aside")).toBeNull();
    const navigation = screen.getByRole("navigation", { name: "Primary" });
    expect(within(navigation).getAllByRole("link").map((link) => link.getAttribute("aria-label"))).toEqual(["Play", "Playlists", "Explore", "History"]);
    expect(within(navigation).getByTestId("account-entry")).toBeInTheDocument();
    expect(navigation).not.toHaveAttribute("inert");
    const currentLinks = within(navigation).getAllByRole("link").filter((link) => link.getAttribute("aria-current") === "page");
    expect(currentLinks.map((link) => link.getAttribute("aria-label"))).toEqual(currentEntry ? [currentEntry] : []);
  });

  it("stays visible in the lobby and names it", () => {
    activeMembership = { id: 4 };
    currentPathname = "/groups/4";
    renderSidebar();

    expect(screen.queryByRole("button", { name: "Open navigation" })).toBeNull();
    const lobbyLink = screen.getByRole("link", { name: "Lobby" });
    expect(lobbyLink).toHaveAttribute("href", "/groups/4");
    expect(lobbyLink).toHaveAttribute("aria-current", "page");
  });

  it.each(["/sessions/1", "/sessions/1/results"])("opens the same bar from the menu button on %s", (pathname) => {
    activeMembership = { id: 4 };
    currentPathname = pathname;
    const { container } = renderSidebar();

    expect(container.querySelector("aside")).toBeNull();
    const navigation = container.querySelector('nav[aria-label="Primary"]');
    expect(navigation).toHaveAttribute("inert");
    expect(navigation).toHaveAttribute("data-open", "false");

    fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    expect(navigation).not.toHaveAttribute("inert");
    expect(navigation).toHaveAttribute("data-open", "true");

    fireEvent.click(screen.getByRole("button", { name: "Close navigation overlay" }));
    expect(navigation).toHaveAttribute("inert");
  });
});

describe("AppSidebar help entry", () => {
  beforeEach(() => {
    currentPathname = "/playlists";
    activeMembership = undefined;
    currentUserRole = undefined;
    activeImportResponse = { isError: false, data: undefined };
  });

  it("opens the How to play panel from the rail", async () => {
    renderSidebar();

    fireEvent.click(screen.getByTitle("How to play"));

    expect(screen.getByRole("dialog", { name: "How to play" })).toBeVisible();
    expect(await screen.findByText("The DJ plays a song on YouTube.")).toBeVisible();
  });
});
