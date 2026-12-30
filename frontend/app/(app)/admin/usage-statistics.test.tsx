import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { UsageStatisticsCard } from "./usage-statistics";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/axios-instance", () => ({ customInstance: request }));

const DAYS = [
  { date: "2026-12-30", gamesStarted: 3, gamesFinished: 2, signIns: 8, failedSignIns: 0, playlistsCreated: 1 },
  { date: "2026-12-31", gamesStarted: 5, gamesFinished: 4, signIns: 12, failedSignIns: 0, playlistsCreated: 0 },
];

function renderCard() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={queryClient}><UsageStatisticsCard /></QueryClientProvider>);
}

describe("UsageStatisticsCard", () => {
  beforeEach(() => {
    request.mockReset().mockResolvedValue(DAYS);
  });

  it("adds up each count and asks for the days of the reader's time zone", async () => {
    renderCard();

    expect(await screen.findByRole("button", { name: "8 Games started" })).toBeVisible();
    expect(screen.getByRole("button", { name: "6 Games finished" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "20 Sign-ins" })).toBeVisible();
    expect(request).toHaveBeenCalledWith(expect.objectContaining({ params: { zone: Intl.DateTimeFormat().resolvedOptions().timeZone } }));
  });

  it("shows the days of the chosen count as bars and as a table", async () => {
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "20 Sign-ins" }));

    const table = screen.getByRole("table", { name: "Sign-ins for each day" });
    expect(within(table).getByRole("row", { name: "31 Dec 12" })).toBeInTheDocument();
    const [firstBar, secondBar] = screen.getAllByTestId("usage-bar");
    expect(secondBar).toHaveStyle({ height: "100%" });
    fireEvent.pointerEnter(firstBar.parentElement as HTMLElement);
    expect(screen.getByText("on 30 Dec", { exact: false })).toHaveTextContent("8 on 30 Dec");
  });

  it("draws no bars for a count without events", async () => {
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "0 Failed sign-ins" }));

    expect(screen.getByText("Nothing yet")).toBeVisible();
    for (const bar of screen.getAllByTestId("usage-bar")) expect(bar).toHaveStyle({ height: "0%" });
  });

  it("says when the statistics do not load", async () => {
    request.mockRejectedValue(new Error("network"));
    renderCard();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load the statistics.");
  });
});
