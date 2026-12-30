import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NavUser } from "./nav-user";

const uploadAvatarMutate = vi.fn();
const account = vi.hoisted(() => ({ current: { id: 11, username: "alex" } as Record<string, unknown> }));
const theme = vi.hoisted(() => ({ current: "dark", set: vi.fn() }));
const statistics = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/game-history", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/hooks/game-history")>(),
  useHistoryStatistics: statistics,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/playlists",
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: theme.current, setTheme: theme.set }),
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQueryClient: () => ({ clear: vi.fn(), invalidateQueries: vi.fn() }),
  };
});

const logoutMocks = vi.hoisted(() => ({
  stopSongCapture: vi.fn(),
  onLogoutSuccess: undefined as (() => void) | undefined,
}));

vi.mock("@/lib/song-capture", () => ({
  stopSongCapture: logoutMocks.stopSongCapture,
}));

vi.mock("@/hooks/generated/authentication-management/authentication-management", () => ({
  useLogout: (options?: { mutation?: { onSuccess?: () => void } }) => {
    logoutMocks.onLogoutSuccess = options?.mutation?.onSuccess;
    return { mutate: () => logoutMocks.onLogoutSuccess?.() };
  },
}));

vi.mock("@/hooks/generated/user-management/user-management", () => ({
  getGetCurrentUserQueryKey: () => ["current-user"],
  useGetCurrentUser: () => ({ data: account.current }),
}));

vi.mock("@/hooks/generated/pixel-art-images/pixel-art-images", () => ({
  useChooseOwnPicture: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteOwnAvatar: () => ({ mutate: vi.fn(), isPending: false }),
  useUploadOwnAvatar: () => ({ mutate: uploadAvatarMutate, isPending: false }),
}));

vi.mock("@/lib/profile-picture", () => ({
  prepareProfilePicture: vi.fn(async () => new Blob(["pixels"], { type: "image/png" })),
}));

const GOOGLE_PICTURE = "https://lh3.googleusercontent.com/a/profile";
const UPLOADED_PICTURE = "/api/users/11/avatar?version=1";

beforeEach(() => {
  account.current = { id: 11, username: "alex", email: "alex@example.test" };
  theme.current = "dark";
  theme.set.mockReset();
});

describe("NavUser avatar upload", () => {
  beforeEach(() => {
    uploadAvatarMutate.mockReset();
    logoutMocks.stopSongCapture.mockClear();
    statistics.mockReturnValue({ data: { gamesPlayed: 12, wins: 5 } });
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:preview"),
      revokeObjectURL: vi.fn(),
    });
  });

  function openMenu() {
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
  }

  it("uploads the prepared file as the profile picture", async () => {
    render(<NavUser />);

    openMenu();
    fireEvent.click(screen.getByRole("button", { name: "Change picture" }));
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [new File(["source"], "avatar.jpg", { type: "image/jpeg" })] },
    });

    await waitFor(() =>
      expect(uploadAvatarMutate).toHaveBeenCalledWith(
        { data: { avatar: expect.any(Blob) } },
        expect.anything(),
      ),
    );
  });

  it("shows the account initial while no avatar image loads", () => {
    render(<NavUser />);

    expect(screen.getByRole("button", { name: "Account" })).toHaveTextContent("A");
  });

  it("shows the Google picture in the side menu", () => {
    vi.unstubAllGlobals();
    account.current = { id: 11, username: "alex", imageUrl: GOOGLE_PICTURE };
    render(<NavUser />);

    expect(screen.getByRole("button", { name: "Account" }).querySelector("img")).toHaveAttribute("src", GOOGLE_PICTURE);
  });

  it("shows the account's actual games and wins", async () => {
    render(<NavUser />);
    openMenu();
    expect(await screen.findByText("12")).toBeVisible();
    expect(screen.getByText("42%")).toBeVisible();
    expect(screen.getByText("5")).toBeVisible();
  });

  it("shows a dash while the statistics load or when they fail", () => {
    statistics.mockReturnValue({ isError: true });
    render(<NavUser />);
    openMenu();
    expect(screen.getAllByText("Not available")).toHaveLength(3);
  });

  it("shows zero for a player without games", () => {
    statistics.mockReturnValue({ data: { gamesPlayed: 0, wins: 0 } });
    render(<NavUser />);
    openMenu();
    expect(screen.getAllByText("0")).toHaveLength(2);
    expect(screen.getByText("0%")).toBeVisible();
  });

  it("names the pop-up after the player and links to settings and legal", () => {
    render(<NavUser />);
    openMenu();
    const popup = screen.getByRole("dialog", { name: "alex" });
    expect(popup).toHaveFocus();
    expect(screen.getByText("alex@example.test")).toBeVisible();
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
    expect(screen.getByRole("link", { name: "Legal" })).toHaveAttribute("href", "/legal");
    expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });

  it("closes after a link and with Escape", async () => {
    render(<NavUser />);
    openMenu();
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    openMenu();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows the Admin row between Legal and Log out for an admin", () => {
    account.current = { ...account.current, role: "ADMIN" };
    render(<NavUser />);
    openMenu();
    const popup = screen.getByRole("dialog");
    expect(within(popup).getAllByRole("link").map((link) => link.textContent)).toEqual(["Settings", "Legal", "Admin"]);
  });

  it("falls back to the letter in the pop-up when the picture fails", () => {
    account.current = { ...account.current, imageUrl: GOOGLE_PICTURE };
    vi.unstubAllGlobals();
    render(<NavUser />);
    openMenu();
    const popup = screen.getByRole("dialog");
    fireEvent.error(popup.querySelector("img")!);
    expect(popup.querySelector("img")).toBeNull();
    expect(within(popup).getByText("A")).toBeVisible();
  });

  it("stops screen audio capture on logout", () => {
    render(<NavUser />);
    openMenu();

    fireEvent.click(screen.getByRole("button", { name: "Log out" }));

    expect(logoutMocks.stopSongCapture).toHaveBeenCalledOnce();
  });
});

describe("NavUser phone account sheet", () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    uploadAvatarMutate.mockReset();
    logoutMocks.stopSongCapture.mockClear();
    statistics.mockReturnValue({ data: { gamesPlayed: 12, wins: 5 } });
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
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  it("opens the account sheet with stats and every action", () => {
    render(<NavUser />);

    fireEvent.click(screen.getByRole("button", { name: "Account" }));

    expect(screen.getByRole("dialog", { name: "alex" })).toBeVisible();
    expect(screen.getByText("12")).toBeVisible();
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
    expect(screen.getByRole("button", { name: /How to play/ })).toBeVisible();
    expect(screen.getByRole("switch", { name: "Dark theme" })).toBeChecked();
    expect(screen.getByRole("link", { name: "Legal" })).toHaveAttribute("href", "/legal");
    expect(screen.getByRole("button", { name: /Log out/ })).toBeVisible();
  });

  it("leaves out the statistics and the settings that a guest does not have", () => {
    account.current = { ...account.current, provider: "GUEST" };
    render(<NavUser />);
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(screen.queryByRole("link", { name: "Settings" })).not.toBeInTheDocument();
    expect(screen.queryByText("Games")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Legal" })).toBeVisible();
    expect(screen.getByRole("button", { name: /Log out/ })).toBeVisible();
  });

  it.each([
    { theme: "dark", isChecked: true, nextTheme: "light" },
    { theme: "light", isChecked: false, nextTheme: "dark" },
  ])("switches the $theme theme to $nextTheme and stays open", ({ theme: currentTheme, isChecked, nextTheme }) => {
    theme.current = currentTheme;
    render(<NavUser />);
    fireEvent.click(screen.getByRole("button", { name: "Account" }));

    const themeSwitch = screen.getByRole("switch", { name: "Dark theme" });
    expect(themeSwitch).toHaveAttribute("aria-checked", String(isChecked));
    fireEvent.click(themeSwitch);

    expect(theme.set).toHaveBeenCalledWith(nextTheme);
    expect(screen.getByRole("dialog", { name: "alex" })).toBeVisible();
  });

  it("closes with its Close button and shows Admin for an admin", async () => {
    account.current = { ...account.current, role: "ADMIN" };
    render(<NavUser />);
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(screen.getByRole("link", { name: "Admin" })).toHaveAttribute("href", "/admin");

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows the picture in the phone bar and keeps the name of the button", () => {
    vi.unstubAllGlobals();
    account.current = { id: 11, username: "alex", imageUrl: GOOGLE_PICTURE, uploadedPictureUrl: UPLOADED_PICTURE };
    render(<NavUser />);

    expect(screen.getByRole("button", { name: "Account" }).querySelector("img")?.getAttribute("src")).toContain(UPLOADED_PICTURE);
  });

  it("opens How to play from the account sheet", async () => {
    render(<NavUser />);

    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    fireEvent.click(screen.getByRole("button", { name: /How to play/ }));

    expect(screen.getByRole("dialog", { name: "How to play" })).toBeVisible();
    expect(await screen.findByText("The DJ plays a song on YouTube.")).toBeVisible();
  });

  it("logs out from the account sheet", () => {
    render(<NavUser />);

    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    fireEvent.click(screen.getByRole("button", { name: /Log out/ }));

    expect(logoutMocks.stopSongCapture).toHaveBeenCalledOnce();
  });
});
