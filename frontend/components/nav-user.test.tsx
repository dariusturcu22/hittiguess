import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NavUser } from "./nav-user";

const uploadAvatarMutate = vi.fn();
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
  useTheme: () => ({ resolvedTheme: "dark", setTheme: vi.fn() }),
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
  useGetCurrentUser: () => ({ data: { id: 11, username: "alex" } }),
}));

vi.mock("@/hooks/generated/pixel-art-images/pixel-art-images", () => ({
  useUploadOwnAvatar: () => ({ mutate: uploadAvatarMutate, isPending: false }),
}));

vi.mock("@/lib/pixelate", () => ({
  pixelizeImage: vi.fn(async () => new Blob(["pixels"], { type: "image/png" })),
}));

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
    const trigger = screen.getByRole("button", { name: "A" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
  }

  it("uploads the pixelized file as the profile picture", async () => {
    render(<NavUser />);

    openMenu();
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

    expect(screen.getByRole("button", { name: "A" })).toBeVisible();
  });

  it("shows the account's actual games and wins", async () => {
    render(<NavUser />);
    openMenu();
    expect(await screen.findByText("12")).toBeVisible();
    expect(screen.getByText("42%")).toBeVisible();
    expect(screen.getByText("5")).toBeVisible();
  });

  it("does not show zero statistics when their request fails", async () => {
    statistics.mockReturnValue({ isError: true });
    render(<NavUser />);
    openMenu();
    expect(await screen.findAllByText("Unavailable")).toHaveLength(3);
  });

  it("renders a link to the account settings route", () => {
    render(<NavUser />);
    openMenu();
    const settingsLink = screen.getByRole("link", { name: "Profile settings" });
    expect(settingsLink).toBeVisible();
    expect(settingsLink).toHaveAttribute("href", "/settings");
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

  it("opens the account sheet with stats, profile settings, help, theme and log out", () => {
    render(<NavUser />);

    fireEvent.click(screen.getByRole("button", { name: "Account" }));

    expect(screen.getByRole("dialog", { name: "alex" })).toBeVisible();
    expect(screen.getByText("12")).toBeVisible();
    expect(screen.getByRole("link", { name: "Profile settings" })).toHaveAttribute("href", "/settings");
    expect(screen.getByRole("button", { name: /How to play/ })).toBeVisible();
    expect(screen.getByRole("button", { name: /Light theme/ })).toBeVisible();
    expect(screen.getByRole("button", { name: /Log out/ })).toBeVisible();
  });

  it("opens How to play from the account sheet", () => {
    render(<NavUser />);

    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    fireEvent.click(screen.getByRole("button", { name: /How to play/ }));

    expect(screen.getByRole("dialog", { name: "How to play" })).toBeVisible();
    expect(screen.getByText("The DJ plays a song on YouTube.")).toBeVisible();
  });

  it("logs out from the account sheet", () => {
    render(<NavUser />);

    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    fireEvent.click(screen.getByRole("button", { name: /Log out/ }));

    expect(logoutMocks.stopSongCapture).toHaveBeenCalledOnce();
  });
});
