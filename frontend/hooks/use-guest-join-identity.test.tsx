import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { getGetActiveMembershipQueryKey } from "@/hooks/generated/group-management/group-management";
import { getGetCurrentUserQueryKey } from "@/hooks/generated/user-management/user-management";
import { useGuestJoin } from "./use-guest-join";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/axios-instance", () => ({ customInstance: request }));

const JOIN_INPUT = { code: "ABCD", name: "Alex", pictureId: "fox" };
const PREVIOUS_GUEST = { id: 11, provider: "GUEST" };
const PREVIOUS_LOBBY = { id: 4 };

function renderJoin() {
  const queryClient = new QueryClient();
  queryClient.setQueryData(getGetCurrentUserQueryKey(), PREVIOUS_GUEST);
  queryClient.setQueryData(getGetActiveMembershipQueryKey(), PREVIOUS_LOBBY);
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  return { queryClient, join: renderHook(() => useGuestJoin(), { wrapper }).result };
}

it("forgets the previous guest and lobby after a join", async () => {
  request.mockResolvedValue({ groupId: 7 });
  const { queryClient, join } = renderJoin();

  await act(() => join.current.mutateAsync(JOIN_INPUT));

  expect(queryClient.getQueryData(getGetCurrentUserQueryKey())).toBeUndefined();
  expect(queryClient.getQueryData(getGetActiveMembershipQueryKey())).toBeUndefined();
});

it("keeps them when the join is refused", async () => {
  request.mockRejectedValue(new Error("refused"));
  const { queryClient, join } = renderJoin();

  await act(() => join.current.mutateAsync(JOIN_INPUT).catch(() => undefined));

  expect(queryClient.getQueryData(getGetCurrentUserQueryKey())).toEqual(PREVIOUS_GUEST);
});
