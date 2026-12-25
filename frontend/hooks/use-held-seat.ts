"use client";

import { useState } from "react";

import { GUEST_AUTH_PROVIDER } from "@/components/report-dialog";
import { useGetActiveMembership } from "@/hooks/generated/group-management/group-management";
import type { GroupDetailDTO } from "@/hooks/models/groupDetailDTO";

const LOCKED_GROUP_STATUS = "LOCKED";

export interface HeldSeat {
  groupId: number;
  isInGame: boolean;
}

interface HeldSeatOptions {
  currentUser?: { provider?: string } | null;
  isEnabled?: boolean;
  isSuppressed?: boolean;
  isAskedFor?: (group: GroupDetailDTO) => boolean;
}

// The seat this visitor still holds, read fresh from the server. A guest has one place only. An
// account is asked about a running game, or about the group that the opened link belongs to.
export function useHeldSeat({ currentUser, isEnabled = true, isSuppressed = false, isAskedFor = () => true }: HeldSeatOptions) {
  const [isDismissed, setIsDismissed] = useState(false);
  const membershipQuery = useGetActiveMembership({
    query: { enabled: Boolean(currentUser) && isEnabled, retry: false, refetchOnMount: "always" },
    request: { skipAuthRedirect: true },
  });
  const isKnown = Boolean(currentUser) && membershipQuery.isFetchedAfterMount === true && !membershipQuery.isFetching;
  const group = isKnown ? membershipQuery.data : undefined;
  const isInGame = group?.status === LOCKED_GROUP_STATUS;
  const isOffered = group?.id !== undefined && (currentUser?.provider === GUEST_AUTH_PROVIDER || isInGame || isAskedFor(group));
  const seat: HeldSeat | null = isOffered && !isDismissed && !isSuppressed ? { groupId: group.id!, isInGame } : null;

  return { seat, isKnown, hasGroup: group?.id !== undefined, dismissSeat: () => setIsDismissed(true) };
}
