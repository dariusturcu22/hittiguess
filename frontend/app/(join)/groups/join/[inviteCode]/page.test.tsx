import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import JoinGroupPage from "./page";

const INVITE_PARAMS = Promise.resolve({ inviteCode: "WXYZ" });
const joinMutate = vi.fn();
const leaveGroupMutate = vi.fn();
let currentUserState: { data?: { id: number; username: string }; isLoading: boolean; isError: boolean } = {
  data: undefined,
  isLoading: false,
  isError: true,
};
let activeMembershipState: { data?: { id: number } } = { data: undefined };

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush }),
}));

const routerPush = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/generated/user-management/user-management", () => ({
  useGetCurrentUser: () => currentUserState,
}));

vi.mock("@/hooks/generated/group-management/group-management", () => ({
  getGetActiveMembershipQueryKey: () => ["active-membership"],
  getGetGroupQueryKey: (groupId: number) => ["group", groupId],
  useGetActiveMembership: () => activeMembershipState,
  useCreateGroup: () => ({ mutate: vi.fn(), isPending: false }),
  useJoinGroup: () => ({ mutate: joinMutate, isPending: false }),
  useLeaveGroup: () => ({ mutate: leaveGroupMutate, isPending: false }),
}));

vi.mock("@/hooks/generated/game-session/game-session", () => ({
  getGetActiveSessionForGroupQueryKey: (groupId: number) => ["active-session", groupId],
}));

vi.mock("@/hooks/use-group-invite-preview", () => ({
  useGroupInvitePreview: () => groupPreviewState,
}));

let groupPreviewState: { data?: { memberCount: number; members: never[]; playMode?: string }; isError: boolean } = {
  data: { memberCount: 3, members: [] },
  isError: false,
};

async function renderPage() {
  const queryClient = new QueryClient();
  await act(async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <JoinGroupPage params={INVITE_PARAMS} />
      </QueryClientProvider>,
    );
  });
  return queryClient;
}

describe("JoinGroupPage", () => {
  beforeEach(() => {
    joinMutate.mockReset();
    leaveGroupMutate.mockReset();
    routerPush.mockReset();
    currentUserState = { data: undefined, isLoading: false, isError: true };
    activeMembershipState = { data: undefined };
    groupPreviewState = { data: { memberCount: 3, members: [] }, isError: false };
  });

  it("points logged-out users at login with a return to the invite", async () => {
    await renderPage();

    const loginLink = screen.getByRole("link", { name: "Log in to join" });
    expect(loginLink).toHaveAttribute("href", "/login?returnTo=%2Fgroups%2Fjoin%2FWXYZ");
    expect(screen.queryByRole("button", { name: "Join game" })).toBeNull();
  });

  it("joins directly for logged-in users", async () => {
    currentUserState = {
      data: { id: 11, username: "player" },
      isLoading: false,
      isError: false,
    };
    joinMutate.mockImplementation((_args, options) => options?.onSuccess?.({}));
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Join game" }));

    await waitFor(() => expect(joinMutate).toHaveBeenCalled());
  });

  it("leaves the picture field empty and sends only an address that was typed", async () => {
    currentUserState = { data: { id: 11, username: "player", imageUrl: "https://lh3.googleusercontent.com/a/old", pictureUrl: "guest-picture:fox" }, isLoading: false, isError: false } as typeof currentUserState;
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Change picture" }));
    const pictureField = screen.getByLabelText("Avatar URL (optional)");
    expect(pictureField).toHaveValue("");

    fireEvent.click(screen.getByRole("button", { name: "Join game" }));
    expect(joinMutate.mock.lastCall?.[0].data.avatarUrl).toBeUndefined();

    fireEvent.change(pictureField, { target: { value: " https://lh3.googleusercontent.com/a/new " } });
    fireEvent.click(screen.getByRole("button", { name: "Join game" }));
    expect(joinMutate.mock.lastCall?.[0].data.avatarUrl).toBe("https://lh3.googleusercontent.com/a/new");
  });

  it("shows the server's reason when the chosen identity is refused", async () => {
    const avatarUrlMessage = "Avatar URL must be an https Google profile image";
    currentUserState = { data: { id: 11, username: "player" }, isLoading: false, isError: false };
    joinMutate.mockImplementation((_args, options) => options?.onError?.({ response: { status: 400, data: { avatarUrl: avatarUrlMessage } } }));
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Join game" }));

    expect(await screen.findByText(avatarUrlMessage)).toBeVisible();
  });

  it("shows the server's conflict message and retries the join with replaceCurrentGroup", async () => {
    const conflictMessage = "You are already in a lobby. Leave it first, then join this one.";
    const currentGroupId = 42;
    currentUserState = { data: { id: 11, username: "player" }, isLoading: false, isError: false };
    activeMembershipState = { data: { id: currentGroupId } };
    joinMutate.mockImplementation((_args, options) =>
      options?.onError?.({ response: { status: 409, data: { message: conflictMessage } } }),
    );
    await renderPage();

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Star" } });
    fireEvent.click(screen.getByRole("button", { name: "Join game" }));

    expect(await screen.findByText(conflictMessage)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Leave your lobby and join this one" }));

    expect(joinMutate).toHaveBeenCalledTimes(2);
    const [retryPayload] = joinMutate.mock.lastCall ?? [];
    expect(retryPayload.data).toMatchObject({ inviteCode: "WXYZ", displayName: "Star", replaceCurrentGroup: true });
  });

  it("keeps the invalid-link wording for a missing invite code and offers no leave action", async () => {
    currentUserState = { data: { id: 11, username: "player" }, isLoading: false, isError: false };
    activeMembershipState = { data: { id: 42 } };
    joinMutate.mockImplementation((_args, options) =>
      options?.onError?.({ response: { status: 404, data: { message: "No group matches that invite code" } } }),
    );
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Join game" }));

    expect(await screen.findByText("That invite link isn’t valid.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Leave your lobby and join this one" })).toBeNull();
  });

  it("follows the success path when reopening an invite for a group you already belong to", async () => {
    currentUserState = { data: { id: 11, username: "player" }, isLoading: false, isError: false };
    activeMembershipState = { data: { id: 7 } };
    joinMutate.mockImplementation((_args, options) => options?.onSuccess?.({ id: 7 }));
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Join game" }));

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith("/groups/7"));
    expect(screen.queryByRole("button", { name: "Leave your lobby and join this one" })).toBeNull();
  });

  it("stores the joined group as the active membership and clears stale group and session state", async () => {
    const joinedGroup = { id: 7, status: "OPEN", members: [{ id: 1, userId: 11 }] };
    currentUserState = { data: { id: 11, username: "player" }, isLoading: false, isError: false };
    joinMutate.mockImplementation((_args, options) => options?.onSuccess?.(joinedGroup));
    const queryClient = await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Join game" }));

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith("/groups/7"));
    expect(queryClient.getQueryData(["active-membership"])).toEqual(joinedGroup);
    expect(queryClient.getQueryState(["group", 7])?.data).toBeUndefined();
    expect(queryClient.getQueryState(["active-session", 7])?.data).toBeUndefined();
  });

  it("shows an invalid screen for a dead invite instead of the join form", async () => {
    groupPreviewState = { data: undefined, isError: true };
    await renderPage();

    expect(screen.getByText("This invite link is no longer valid")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Join game" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Log in to join" })).toBeNull();

    const backLink = screen.getByRole("link", { name: "Back to home" });
    expect(backLink).toHaveAttribute("href", "/");
  });

  it("shows the live member count from the invite preview", async () => {
    await renderPage();

    expect(screen.getByText("3 members")).toBeVisible();
    expect(screen.getByText("Join the game")).toBeVisible();
  });

  it("uses a singular member for a one-member preview", async () => {
    groupPreviewState = { data: { memberCount: 1, members: [] }, isError: false };
    await renderPage();

    expect(screen.getByText("1 member")).toBeVisible();
    expect(screen.getByText("Join the game")).toBeVisible();
  });

  it.each([["ROOM", 16], ["REMOTE", 8]])("shows the member slots of a %s invite", async (playMode, slotCount) => {
    groupPreviewState = { data: { memberCount: 3, members: [], playMode }, isError: false };
    await renderPage();

    expect(screen.getByTestId("lobby-slots").children).toHaveLength(slotCount);
  });

  it("hides the desktop-only notice for a room invite", async () => {
    groupPreviewState = { data: { memberCount: 3, members: [], playMode: "ROOM" }, isError: false };
    await renderPage();

    expect(screen.queryByTestId("phone-remote-notice")).toBeNull();
  });

  it("shows the desktop-only notice for a remote invite", async () => {
    groupPreviewState = { data: { memberCount: 3, members: [], playMode: "REMOTE" }, isError: false };
    await renderPage();

    expect(screen.getByTestId("phone-remote-notice")).toBeVisible();
  });
});
