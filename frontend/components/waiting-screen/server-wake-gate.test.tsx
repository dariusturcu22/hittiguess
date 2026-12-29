import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LOGO_LINK_LABEL } from "@/components/logo";
import type { ServerWakeState } from "@/lib/server-wake";
import { ServerWakeGate } from "./server-wake-gate";

const STARTED_AT = 1_000;
const wake = vi.hoisted(() => ({ state: { phase: "awake" } as ServerWakeState, listener: () => {}, pathname: "/play" }));

vi.mock("next/navigation", () => ({ usePathname: () => wake.pathname }));
vi.mock("@/lib/server-wake", () => ({
  getServerWakeState: () => wake.state,
  getAwakeState: () => wake.state,
  subscribeToServerWake: (listener: () => void) => {
    wake.listener = listener;
    return () => {};
  },
}));

function setWake(state: ServerWakeState) {
  act(() => {
    wake.state = state;
    wake.listener();
  });
}

const waking: ServerWakeState = { phase: "waking", startedAt: STARTED_AT, hadAnswered: false };

function Page({ load }: { load: () => Promise<string> }) {
  const { data } = useQuery({ queryKey: ["page"], queryFn: load });
  return <p>{data ?? "Nothing yet"}</p>;
}

function renderPage(load: () => Promise<string> = () => Promise.resolve("Loaded")) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}><ServerWakeGate /><Page load={load} /></QueryClientProvider>);
}

beforeEach(() => {
  wake.state = { phase: "awake" };
  wake.pathname = "/play";
});

describe("ServerWakeGate", () => {
  it("shows nothing while the server is up", () => {
    renderPage();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("covers the page during a start and loads what failed once the server answers", async () => {
    const load = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error("No answer")).mockResolvedValue("Loaded");
    renderPage(load);
    setWake(waking);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await waitFor(() => expect(load).toHaveBeenCalledOnce());

    setWake({ ...waking, phase: "ready" });
    expect(await screen.findByText("Loaded")).toBeInTheDocument();
    setWake({ phase: "awake" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("leaves a running game alone and covers a game page that never loaded", () => {
    wake.pathname = "/sessions/4";
    renderPage();
    setWake({ ...waking, hadAnswered: true });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    setWake(waking);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("opens the landing page through the logo and keeps waiting everywhere else", () => {
    wake.pathname = "/join";
    renderPage();
    setWake(waking);
    const logo = screen.getByRole("link", { name: LOGO_LINK_LABEL });
    logo.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(logo);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    wake.pathname = "/";
    setWake({ ...waking });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
