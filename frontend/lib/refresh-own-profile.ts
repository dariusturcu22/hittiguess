import type { QueryClient } from "@tanstack/react-query";

import { getGetActiveMembershipQueryKey, getGetGroupQueryKey } from "@/hooks/generated/group-management/group-management";
import { getGetCurrentUserQueryKey } from "@/hooks/generated/user-management/user-management";
import type { GroupDetailDTO } from "@/hooks/models/groupDetailDTO";

// The account page is not connected to the lobby, so the stored lobby is loaded again before the player returns to it.
export async function refreshOwnPicture(queryClient: QueryClient): Promise<void> {
  const membershipKey = getGetActiveMembershipQueryKey();
  const groupId = queryClient.getQueryData<GroupDetailDTO>(membershipKey)?.id;
  const queryKeys = [getGetCurrentUserQueryKey(), membershipKey, ...(groupId === undefined ? [] : [getGetGroupQueryKey(groupId)])];
  await Promise.all(queryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey, refetchType: "all" })));
}
