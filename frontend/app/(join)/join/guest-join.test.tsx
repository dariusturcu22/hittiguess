import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GuestJoin } from "./guest-join";

const getCurrentUser = vi.hoisted(() => vi.fn());
const routerPush = vi.hoisted(() => vi.fn());
const guestJoinMutate = vi.hoisted(() => vi.fn());
const codeCheckMutate = vi.hoisted(() => vi.fn());
const saveRestoreToken = vi.hoisted(() => vi.fn());

vi.mock("next/link", () => ({
  default: ({ children, href, ...linkProps }: { children: React.ReactNode; href: string }) => <a href={href} {...linkProps}>{children}</a>,
}));

const membershipState = vi.hoisted(() => ({ value: undefined as { id: number; status: string; joinCode: string } | undefined }));
const linkedQuery = vi.hoisted(() => ({ value: "" }));
const currentAccount = vi.hoisted(() => ({ value: undefined as { username: string; provider: string } | undefined }));
const accountJoinMutate = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush }),
  useSearchParams: () => new URLSearchParams(linkedQuery.value),
}));
vi.mock("@/hooks/generated/user-management/user-management", () => ({
  useGetCurrentUser: (options: unknown) => {
    getCurrentUser(options);
    return { data: currentAccount.value };
  },
}));
vi.mock("@/hooks/generated/group-management/group-management", () => ({
  useJoinGroup: () => ({ mutate: accountJoinMutate, isPending: false }),
  useGetActiveMembership: () => ({ data: membershipState.value, isFetchedAfterMount: true, isFetching: false }),
}));
vi.mock("@/hooks/use-create-group-and-open", () => ({
  useCreateGroupAndOpen: () => ({ openGroup: vi.fn() }),
}));
vi.mock("@/components/report-dialog", () => ({ GUEST_AUTH_PROVIDER: "GUEST" }));

let joinPending = false;
let codeCheckPending = false;

vi.mock("@/hooks/use-guest-join", () => ({
  useGuestJoin: () => ({ mutate: guestJoinMutate, isPending: joinPending }),
  useGuestCodeCheck: () => ({ mutate: codeCheckMutate, isPending: codeCheckPending }),
  saveGuestRestoreToken: saveRestoreToken,
  readGuestRestoreToken: () => null,
}));

function enterCodeAndContinue(code: string) {
  fireEvent.change(screen.getByLabelText("Game code"), { target: { value: code } });
  fireEvent.click(screen.getByRole("button", { name: "Join game" }));
}

describe("GuestJoin", () => {
  beforeEach(() => {
    routerPush.mockReset();
    guestJoinMutate.mockReset();
    saveRestoreToken.mockReset();
    codeCheckMutate.mockReset();
    codeCheckMutate.mockImplementation((_input, options) => options.onSuccess());
    codeCheckPending = false;
    joinPending = false;
    linkedQuery.value = "";
    currentAccount.value = undefined;
    accountJoinMutate.mockReset();
    membershipState.value = undefined;
  });

  it.each([true, false])("checks the login only when there may be one: %s", (mayBeSignedIn) => {
    render(<GuestJoin mayBeSignedIn={mayBeSignedIn} />);

    expect(getCurrentUser).toHaveBeenLastCalledWith(expect.objectContaining({ query: expect.objectContaining({ enabled: mayBeSignedIn }) }));
  });

  it("asks a guest who came back to rejoin their own seat", () => {
    currentAccount.value = { username: "Sam", provider: "GUEST" };
    membershipState.value = { id: 4, status: "LOCKED", joinCode: "KQXJ" };
    render(<GuestJoin mayBeSignedIn />);

    expect(screen.getByText("You left the game. Rejoin?")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Rejoin" }));

    expect(routerPush).toHaveBeenCalledWith("/groups/4");
    expect(guestJoinMutate).not.toHaveBeenCalled();
  });

  it("lets a guest decline the old seat and enter another code", () => {
    currentAccount.value = { username: "Sam", provider: "GUEST" };
    membershipState.value = { id: 4, status: "LOCKED", joinCode: "KQXJ" };
    render(<GuestJoin mayBeSignedIn />);

    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.queryByText("You left the game. Rejoin?")).toBeNull();

    enterCodeAndContinue("ABCD");
    expect(screen.getByRole("heading", { name: "Your name" })).toBeVisible();
    expect(routerPush).not.toHaveBeenCalled();
  });

  it("offers a visitor without an account to log in", () => {
    render(<GuestJoin mayBeSignedIn={false} />);
    expect(screen.getByRole("link", { name: "Log in" })).toBeVisible();
  });

  it("reports a wrong code before it asks for a name", async () => {
    codeCheckMutate.mockImplementation((_input, options) => options.onError({ response: { status: 404 } }));
    render(<GuestJoin mayBeSignedIn />);

    enterCodeAndContinue("KQXJ");

    expect(codeCheckMutate).toHaveBeenCalledWith({ code: "KQXJ" }, expect.anything());
    expect(await screen.findByRole("alert")).toHaveTextContent("Wrong code. Check it and try again.");
    expect(screen.getByLabelText("Game code")).toBeInvalid();
    expect(screen.queryByRole("heading", { name: "Your name" })).toBeNull();
  });

  it("reports a full or started game before it asks for a name", async () => {
    codeCheckMutate.mockImplementation((_input, options) => options.onError({ response: { status: 409, data: { message: "This game is full" } } }));
    render(<GuestJoin mayBeSignedIn />);

    enterCodeAndContinue("KQXJ");

    expect(await screen.findByRole("alert")).toHaveTextContent("This game is full or already started.");
    expect(screen.queryByRole("heading", { name: "Your name" })).toBeNull();
  });

  it("does not send the code twice while it is being checked", () => {
    codeCheckPending = true;
    render(<GuestJoin mayBeSignedIn />);

    fireEvent.change(screen.getByLabelText("Game code"), { target: { value: "KQXJ" } });

    expect(screen.getByRole("button", { name: "Join game" })).toBeDisabled();
  });

  it("skips the guest check for an account", () => {
    currentAccount.value = { username: "Sam", provider: "LOCAL" };
    render(<GuestJoin mayBeSignedIn />);

    enterCodeAndContinue("KQXJ");

    expect(codeCheckMutate).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Join as Sam" })).toBeVisible();
  });

  it("asks an account about its lobby and lets it decline", () => {
    currentAccount.value = { username: "sam", provider: "LOCAL" };
    membershipState.value = { id: 4, status: "OPEN", joinCode: "KQXJ" };
    render(<GuestJoin mayBeSignedIn />);

    expect(screen.getByText("You left the lobby. Rejoin?")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));

    expect(screen.queryByText("You left the lobby. Rejoin?")).toBeNull();
  });

  it("does not ask an account that follows the link of another open lobby", () => {
    linkedQuery.value = "code=ABCD";
    currentAccount.value = { username: "sam", provider: "LOCAL" };
    membershipState.value = { id: 4, status: "OPEN", joinCode: "KQXJ" };
    render(<GuestJoin mayBeSignedIn />);

    expect(screen.queryByRole("button", { name: "Rejoin" })).toBeNull();
  });

  it("opens an invite link on the name and picture step", () => {
    linkedQuery.value = "code=kqxj";
    render(<GuestJoin mayBeSignedIn />);

    expect(screen.getByRole("heading", { name: "Your name" })).toBeVisible();
  });

  it("lets a signed-in account join an invite link as itself", () => {
    linkedQuery.value = "code=KQXJ";
    currentAccount.value = { username: "Sam", provider: "LOCAL" };
    render(<GuestJoin mayBeSignedIn />);

    expect(screen.queryByRole("link", { name: "Log in" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Join as Sam" }));

    expect(accountJoinMutate).toHaveBeenCalledWith({ data: { joinCode: "KQXJ" } }, expect.anything());
  });

  it("moves to the identity step only after a full code", () => {
    render(<GuestJoin mayBeSignedIn />);

    fireEvent.change(screen.getByLabelText("Game code"), { target: { value: "KQ" } });
    fireEvent.click(screen.getByRole("button", { name: "Join game" }));
    expect(screen.queryByRole("heading", { name: "Your name" })).toBeNull();

    enterCodeAndContinue("KQXJ");
    expect(screen.getByRole("heading", { name: "Your name" })).toBeVisible();
  });

  it("joins with the code, name and picture and opens the lobby", async () => {
    guestJoinMutate.mockImplementation((_input, options) => options.onSuccess({ restoreToken: "r1", groupId: 7 }));
    render(<GuestJoin mayBeSignedIn />);

    enterCodeAndContinue("KQXJ");
    fireEvent.change(screen.getByRole("textbox", { name: "Your name" }), { target: { value: "Sam" } });
    fireEvent.click(screen.getByRole("button", { name: "Owl" }));
    fireEvent.click(screen.getByRole("button", { name: "Join game" }));

    expect(guestJoinMutate).toHaveBeenCalledWith(
      { code: "KQXJ", name: "Sam", pictureId: "owl" },
      expect.anything(),
    );
    expect(saveRestoreToken).toHaveBeenCalledWith("r1");
    await waitFor(() => expect(routerPush).toHaveBeenCalledWith("/groups/7"));
  });

  it("goes back to the code when the lobby closed in the meantime", async () => {
    guestJoinMutate.mockImplementation((_input, options) => options.onError({ response: { status: 404 } }));
    render(<GuestJoin mayBeSignedIn />);

    enterCodeAndContinue("KQXJ");
    fireEvent.change(screen.getByRole("textbox", { name: "Your name" }), { target: { value: "Sam" } });
    fireEvent.click(screen.getByRole("button", { name: "Join game" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Wrong code. Check it and try again.");
    expect(screen.getByRole("heading", { name: "Enter code" })).toBeVisible();
    expect(screen.getByLabelText("Game code")).toBeInvalid();
  });

  it("keeps the name and picture step when the game is full", async () => {
    guestJoinMutate.mockImplementation((_input, options) => options.onError({ response: { status: 409, data: { message: "Group is full" } } }));
    render(<GuestJoin mayBeSignedIn />);

    enterCodeAndContinue("KQXJ");
    fireEvent.change(screen.getByRole("textbox", { name: "Your name" }), { target: { value: "Sam" } });
    fireEvent.click(screen.getByRole("button", { name: "Join game" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("This game is full or already started.");
  });
});
