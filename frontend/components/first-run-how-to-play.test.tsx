import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FirstRunHowToPlay } from "./first-run-how-to-play";

const state = vi.hoisted(() => ({
  pathname: "/playlists",
  user: { id: 1, howToPlayPromptPending: true },
  markSeen: vi.fn(),
}));

vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/hooks/generated/user-management/user-management", () => ({
  getGetCurrentUserQueryKey: () => ["/api/users/me"],
  useGetCurrentUser: () => ({ data: state.user }),
  useMarkHowToPlaySeen: () => ({ mutate: state.markSeen }),
}));

function renderPrompt() {
  const queryClient = new QueryClient();
  return render(<QueryClientProvider client={queryClient}><FirstRunHowToPlay /></QueryClientProvider>);
}

describe("FirstRunHowToPlay", () => {
  beforeEach(() => {
    state.pathname = "/playlists";
    state.user = { id: 1, howToPlayPromptPending: true };
    state.markSeen.mockReset();
  });

  it("opens for a new account and records that it was seen on dismissal", () => {
    renderPrompt();
    expect(screen.getByRole("dialog", { name: "How to play" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close how to play" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(state.markSeen).toHaveBeenCalledTimes(1);
  });

  it("stays closed for an account that has seen it", () => {
    state.user = { id: 1, howToPlayPromptPending: false };
    renderPrompt();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("never covers a game screen", () => {
    state.pathname = "/sessions/4/tv";
    renderPrompt();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
