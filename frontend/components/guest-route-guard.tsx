"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

import { GUEST_AUTH_PROVIDER } from "@/components/report-dialog";
import { useGetActiveMembership } from "@/hooks/generated/group-management/group-management";
import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import { endSession } from "@/lib/axios-instance";

const GUEST_PAGE_PREFIXES = ["/groups/", "/sessions/"];
const LANDING_PAGE = "/";

// A guest has nothing outside a lobby and its game. A guest who ends up elsewhere goes back
// to the lobby, or to the landing page when there is no lobby left.
export function GuestRouteGuard() {
  const router = useRouter();
  const pathname = usePathname();
  const currentUserQuery = useGetCurrentUser({ query: { retry: false } });
  const isGuestOutsideTheGame = currentUserQuery.data?.provider === GUEST_AUTH_PROVIDER
    && !GUEST_PAGE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  const membershipQuery = useGetActiveMembership({
    query: { enabled: isGuestOutsideTheGame, retry: false, refetchOnMount: "always" },
  });
  const isMembershipKnown = membershipQuery.isSuccess && !membershipQuery.isFetching;
  const groupId = membershipQuery.data?.id;

  useEffect(() => {
    if (!isGuestOutsideTheGame || !isMembershipKnown) return;
    if (groupId) router.replace(`/groups/${groupId}`);
    else void endSession(LANDING_PAGE);
  }, [isGuestOutsideTheGame, isMembershipKnown, groupId, router]);

  return null;
}
