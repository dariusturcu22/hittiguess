import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GuestRouteGuard } from "./guest-route-guard";

const mocks = vi.hoisted(() => ({
  pathname: "/playlists",
  provider: "GUEST",
  groupId: undefined as number | undefined,
  replace: vi.fn(),
  endSession: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ replace: mocks.replace }),
}));
vi.mock("@/lib/axios-instance", () => ({ endSession: mocks.endSession }));
vi.mock("@/hooks/generated/user-management/user-management", () => ({
  useGetCurrentUser: () => ({ data: { provider: mocks.provider } }),
}));
vi.mock("@/hooks/generated/group-management/group-management", () => ({
  useGetActiveMembership: () => ({ isSuccess: true, isFetching: false, data: { id: mocks.groupId } }),
}));
vi.mock("@/components/report-dialog", () => ({ GUEST_AUTH_PROVIDER: "GUEST" }));

describe("GuestRouteGuard", () => {
  afterEach(() => {
    mocks.pathname = "/playlists";
    mocks.provider = "GUEST";
    mocks.groupId = undefined;
    vi.clearAllMocks();
  });

  it("sends a guest with no lobby to the landing page", () => {
    render(<GuestRouteGuard />);

    expect(mocks.endSession).toHaveBeenCalledWith("/");
  });

  it("returns a guest who still has a lobby to it", () => {
    mocks.groupId = 4;

    render(<GuestRouteGuard />);

    expect(mocks.replace).toHaveBeenCalledWith("/groups/4");
    expect(mocks.endSession).not.toHaveBeenCalled();
  });

  it.each(["/groups/4", "/sessions/9/results"])("leaves a guest on %s", (pathname) => {
    mocks.pathname = pathname;

    render(<GuestRouteGuard />);

    expect(mocks.endSession).not.toHaveBeenCalled();
  });

  it("does nothing for an account", () => {
    mocks.provider = "LOCAL";

    render(<GuestRouteGuard />);

    expect(mocks.endSession).not.toHaveBeenCalled();
  });
});
