import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PlayPage from "./page";

const joinGroupMutate = vi.hoisted(() => vi.fn());
const openGroup = vi.hoisted(() => vi.fn());
const createGroupAndOpen = vi.hoisted(() => vi.fn());
const invalidateQueries = vi.hoisted(() => vi.fn());
const membership = vi.hoisted(() => ({ value: undefined as { id: number; joinCode: string } | undefined, isLoading: false }));

vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries }) }));
vi.mock("@/hooks/generated/group-management/group-management", () => ({
  getGetActiveMembershipQueryKey: () => ["active-membership"],
  useGetActiveMembership: () => ({ data: membership.value, isLoading: membership.isLoading }),
  useJoinGroup: () => ({ mutate: joinGroupMutate, isPending: false }),
}));
vi.mock("@/hooks/use-create-group-and-open", () => ({
  useCreateGroupAndOpen: () => ({ openGroup, createGroupAndOpen, isCreatingGroup: false }),
}));

function joinWithCode(code: string) {
  fireEvent.change(screen.getByRole("textbox", { name: "Game code" }), { target: { value: code } });
  fireEvent.click(screen.getByRole("button", { name: "Join game" }));
}

describe("PlayPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    membership.value = undefined;
    membership.isLoading = false;
  });

  it("joins a lobby with a lower case code and opens it", () => {
    const joinedGroup = { id: 12, status: "OPEN" };
    joinGroupMutate.mockImplementation((_variables, options) => options.onSuccess(joinedGroup));
    render(<PlayPage />);

    joinWithCode("abcd");

    expect(joinGroupMutate).toHaveBeenCalledWith({ data: { joinCode: "ABCD" } }, expect.anything());
    expect(openGroup).toHaveBeenCalledWith(12, undefined, joinedGroup);
  });

  it.each([
    { reason: "an unknown code", response: { status: 404 }, message: "Wrong code. Check it and try again." },
    { reason: "a full lobby", response: { status: 409, data: { message: "Group is full" } }, message: "This game is full or already started." },
    { reason: "too many tries", response: { status: 429 }, message: "Too many tries. Wait a few minutes and try again." },
  ])("explains $reason and clears the message on the next letter", ({ response, message }) => {
    joinGroupMutate.mockImplementation((_variables, options) => options.onError({ response }));
    render(<PlayPage />);

    joinWithCode("WXYZ");
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(openGroup).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole("textbox", { name: "Game code" }), { target: { value: "WXY" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("starts a new lobby", () => {
    render(<PlayPage />);

    fireEvent.click(screen.getByRole("button", { name: "Start lobby" }));

    expect(createGroupAndOpen).toHaveBeenCalledOnce();
  });

  it("offers the way back while the player is in a lobby", () => {
    membership.value = { id: 4, joinCode: "KQXZ" };
    render(<PlayPage />);

    expect(screen.getByRole("heading", { name: "Your lobby" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to lobby" })).toHaveAttribute("href", "/groups/4");
    expect(screen.queryByRole("textbox", { name: "Game code" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Start lobby" })).toBeNull();
  });

  it("waits for the lobby check before it shows a form", () => {
    membership.isLoading = true;
    render(<PlayPage />);

    expect(screen.getByLabelText("Loading")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Game code" })).toBeNull();
  });
});
