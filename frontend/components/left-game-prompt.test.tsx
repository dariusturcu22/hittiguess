import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LeftGamePrompt } from "./left-game-prompt";

const routerPush = vi.hoisted(() => vi.fn());
const location = vi.hoisted(() => ({ pathname: "/playlists" }));
const user = vi.hoisted(() => ({ provider: "LOCAL" }));
const membership = vi.hoisted(() => ({ value: undefined as { id: number; status: string } | undefined }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush }),
  usePathname: () => location.pathname,
}));
vi.mock("@/hooks/generated/user-management/user-management", () => ({
  useGetCurrentUser: () => ({ data: { provider: user.provider } }),
}));
vi.mock("@/hooks/generated/group-management/group-management", () => ({
  useGetActiveMembership: () => ({ data: membership.value, isFetchedAfterMount: true, isFetching: false }),
}));
vi.mock("@/components/report-dialog", () => ({ GUEST_AUTH_PROVIDER: "GUEST" }));

const GAME_PROMPT = "You left the game. Rejoin?";

describe("LeftGamePrompt", () => {
  beforeEach(() => {
    routerPush.mockReset();
    location.pathname = "/playlists";
    user.provider = "LOCAL";
    membership.value = { id: 4, status: "LOCKED" };
  });

  it("asks an account that opens the site during its game", () => {
    render(<LeftGamePrompt />);

    fireEvent.click(screen.getByRole("button", { name: "Rejoin" }));

    expect(routerPush).toHaveBeenCalledWith("/groups/4");
  });

  it("asks after Back leaves the game, not after moving with the app's own links", () => {
    location.pathname = "/sessions/9";
    const view = render(<LeftGamePrompt />);
    location.pathname = "/history";
    view.rerender(<LeftGamePrompt />);
    expect(screen.queryByText(GAME_PROMPT)).toBeNull();

    location.pathname = "/sessions/9";
    view.rerender(<LeftGamePrompt />);
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    location.pathname = "/playlists";
    view.rerender(<LeftGamePrompt />);

    expect(screen.getByText(GAME_PROMPT)).toBeVisible();
  });

  it("stays quiet on the Play page, which offers the way back itself", () => {
    location.pathname = "/play";
    render(<LeftGamePrompt />);

    expect(screen.queryByText(GAME_PROMPT)).toBeNull();
  });

  it("leaves a guest to the route guard", () => {
    user.provider = "GUEST";
    render(<LeftGamePrompt />);

    expect(screen.queryByText(GAME_PROMPT)).toBeNull();
  });
});
