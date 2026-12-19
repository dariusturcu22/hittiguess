import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import GuestJoinPage from "./page";

const routerPush = vi.hoisted(() => vi.fn());
const guestJoinMutate = vi.hoisted(() => vi.fn());
const saveRestoreToken = vi.hoisted(() => vi.fn());

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush }),
}));

let joinPending = false;

vi.mock("@/hooks/use-guest-join", () => ({
  useGuestJoin: () => ({ mutate: guestJoinMutate, isPending: joinPending }),
  saveGuestRestoreToken: saveRestoreToken,
}));

function enterCodeAndContinue(code: string) {
  fireEvent.change(screen.getByLabelText("Game code"), { target: { value: code } });
  fireEvent.click(screen.getByRole("button", { name: "Join game" }));
}

describe("GuestJoinPage", () => {
  beforeEach(() => {
    routerPush.mockReset();
    guestJoinMutate.mockReset();
    saveRestoreToken.mockReset();
    joinPending = false;
  });

  it("moves to the identity step only after a full code", () => {
    render(<GuestJoinPage />);

    fireEvent.change(screen.getByLabelText("Game code"), { target: { value: "KQ" } });
    fireEvent.click(screen.getByRole("button", { name: "Join game" }));
    expect(screen.queryByText("Who are you?")).toBeNull();

    enterCodeAndContinue("KQXJ");
    expect(screen.getByText("Who are you?")).toBeVisible();
  });

  it("joins with the code, name and picture and opens the lobby", async () => {
    guestJoinMutate.mockImplementation((_input, options) => options.onSuccess({ restoreToken: "r1", groupId: 7 }));
    render(<GuestJoinPage />);

    enterCodeAndContinue("KQXJ");
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Sam" } });
    fireEvent.click(screen.getByRole("radio", { name: "Owl" }));
    fireEvent.click(screen.getByRole("button", { name: "Join game" }));

    expect(guestJoinMutate).toHaveBeenCalledWith(
      { code: "KQXJ", name: "Sam", pictureId: "owl" },
      expect.anything(),
    );
    expect(saveRestoreToken).toHaveBeenCalledWith("r1");
    await waitFor(() => expect(routerPush).toHaveBeenCalledWith("/groups/7"));
  });

  it("shows a clear message for a wrong code", async () => {
    guestJoinMutate.mockImplementation((_input, options) => options.onError({ response: { status: 404 } }));
    render(<GuestJoinPage />);

    enterCodeAndContinue("KQXJ");
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Sam" } });
    fireEvent.click(screen.getByRole("button", { name: "Join game" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("did not match an open game");
  });
});
