import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import GuestJoinPage from "./page";

const cookieNames = vi.hoisted(() => new Set<string>());
const guestJoin = vi.hoisted(() => vi.fn(() => null));

vi.mock("next/headers", () => ({ cookies: async () => cookieNames }));
vi.mock("./guest-join", () => ({ GuestJoin: guestJoin }));

describe("GuestJoinPage", () => {
  beforeEach(() => cookieNames.clear());

  it("tells a new guest apart from a visitor with a session", async () => {
    render(await GuestJoinPage());
    expect(guestJoin).toHaveBeenLastCalledWith({ mayBeSignedIn: false }, undefined);

    cookieNames.add("session_hint");
    render(await GuestJoinPage());
    expect(guestJoin).toHaveBeenLastCalledWith({ mayBeSignedIn: true }, undefined);
  });
});
