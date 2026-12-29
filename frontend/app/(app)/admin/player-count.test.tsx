import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PlayerCountCard } from "./player-count";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/axios-instance", () => ({ customInstance: request }));

const COUNT = { estimatedPlayers: 41, accounts: 12, guestDevices: 33, testAccounts: [{ userId: 5, username: "tester" }] };

function renderCard() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={queryClient}><PlayerCountCard /></QueryClientProvider>);
}

describe("PlayerCountCard", () => {
  beforeEach(() => {
    request.mockReset().mockImplementation(({ method }) => Promise.resolve(method === "GET" ? COUNT : undefined));
  });

  it("shows the estimate with the two numbers behind it", async () => {
    renderCard();
    expect(await screen.findByTestId("estimated-players")).toHaveTextContent("41");
    expect(screen.getByText("12 accounts, 33 guest devices. Finished games only.")).toBeVisible();
  });

  it("adds and removes a test account and loads the count again", async () => {
    renderCard();
    fireEvent.change(await screen.findByLabelText("Test accounts, not counted"), { target: { value: " party bot " } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(request).toHaveBeenCalledWith({ url: "/api/admin/players/test-accounts", method: "POST", data: { username: "party bot" } }));
    await waitFor(() => expect(screen.getByLabelText("Test accounts, not counted")).toHaveValue(""));

    fireEvent.click(screen.getByRole("button", { name: "Count tester again" }));
    await waitFor(() => expect(request).toHaveBeenCalledWith({ url: "/api/admin/players/test-accounts/5", method: "DELETE" }));
    await waitFor(() => expect(request.mock.calls.filter(([{ method }]) => method === "GET")).toHaveLength(3));
  });

  it("says when no account has the username", async () => {
    request.mockImplementation(({ method }) => (method === "GET" ? Promise.resolve(COUNT) : Promise.reject(new Error("404"))));
    renderCard();
    fireEvent.change(await screen.findByLabelText("Test accounts, not counted"), { target: { value: "nobody" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No account has this username.");
  });

  it("says when the number does not load", async () => {
    request.mockRejectedValue(new Error("network"));
    renderCard();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load the number of players.");
  });
});
