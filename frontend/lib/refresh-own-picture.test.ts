import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";

import { getGetActiveMembershipQueryKey, getGetGroupQueryKey } from "@/hooks/generated/group-management/group-management";
import { getGetCurrentUserQueryKey } from "@/hooks/generated/user-management/user-management";
import { refreshOwnPicture } from "./refresh-own-picture";

const GROUP_ID = 4;

it("loads the account and the stored lobby again", async () => {
  const queryClient = new QueryClient();
  const queryKeys = [getGetCurrentUserQueryKey(), getGetActiveMembershipQueryKey(), getGetGroupQueryKey(GROUP_ID)];
  const loaders = queryKeys.map(() => vi.fn(async () => ({ id: GROUP_ID })));
  await Promise.all(queryKeys.map((queryKey, index) => queryClient.fetchQuery({ queryKey, queryFn: loaders.at(index) })));

  await refreshOwnPicture(queryClient);

  loaders.forEach((loader) => expect(loader).toHaveBeenCalledTimes(2));
});
