import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TvStage } from "./tv-stage";

const GROUP_ID = 4;
const mocks = vi.hoisted(() => ({ push: vi.fn(), endSession: vi.fn(), provider: "LOCAL" }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ removeQueries: vi.fn() }) }));
vi.mock("@/components/report-dialog", () => ({ GUEST_AUTH_PROVIDER: "GUEST" }));
vi.mock("@/hooks/generated/group-management/group-management", () => ({
  getGetActiveMembershipQueryKey: () => ["active-membership"],
  useLeaveGroup: () => ({ isPending: false, mutate: (_request: unknown, options: { onSuccess: () => void }) => options.onSuccess() }),
}));
vi.mock("@/hooks/generated/user-management/user-management", () => ({ useGetCurrentUser: () => ({ data: { provider: mocks.provider } }) }));
vi.mock("@/hooks/use-element-size", () => ({ useElementSize: () => [{ current: null }, null] }));
vi.mock("@/hooks/use-wake-lock", () => ({ useWakeLock: () => {} }));
vi.mock("@/lib/axios-instance", () => ({ endSession: mocks.endSession }));

function leaveFromTheTv() {
  render(<TvStage groupId={GROUP_ID} sceneKey="lobby">Lobby</TvStage>);
  fireEvent.click(screen.getByRole("button", { name: "Leave" }));
  fireEvent.click(screen.getByRole("button", { name: "Leave the lobby" }));
}

describe("leaving from the TV screen", () => {
  beforeEach(() => {
    mocks.push.mockClear();
    mocks.endSession.mockClear();
    mocks.provider = "LOCAL";
  });

  it("opens Play for an account", () => {
    leaveFromTheTv();
    expect(mocks.push).toHaveBeenCalledWith("/play");
  });

  it("ends the session of a guest", () => {
    mocks.provider = "GUEST";
    leaveFromTheTv();
    expect(mocks.endSession).toHaveBeenCalledWith("/");
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
