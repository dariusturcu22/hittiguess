"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

import { RejoinDialog } from "@/components/rejoin-dialog";
import { GUEST_AUTH_PROVIDER } from "@/components/report-dialog";
import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import { useHeldSeat } from "@/hooks/use-held-seat";
import { PLAY_ROUTE } from "@/lib/app-routes";

const SEAT_PAGE_PREFIXES = ["/groups/", "/sessions/"];

// The Play page offers the way back itself.
function isSeatPage(pathname: string): boolean {
  return pathname === PLAY_ROUTE || SEAT_PAGE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

// Asks an account that ended up outside its lobby or game by accident: by opening the site again
// or with Back and Forward. Moving around with the app's own links does not ask. A guest is taken
// back by the guest route guard.
export function LeftGamePrompt() {
  const router = useRouter();
  const pathname = usePathname();
  const [isArmed, setIsArmed] = useState(true);
  const [trackedPathname, setTrackedPathname] = useState<string | null>(null);
  if (trackedPathname !== pathname) {
    setTrackedPathname(pathname);
    if (isSeatPage(pathname)) setIsArmed(false);
  }
  const currentUserQuery = useGetCurrentUser({ query: { retry: false } });
  const currentUser = currentUserQuery.data;
  const isAccount = Boolean(currentUser) && currentUser?.provider !== GUEST_AUTH_PROVIDER;
  const { seat, isKnown, hasGroup } = useHeldSeat({
    currentUser,
    isEnabled: isAccount && isArmed && !isSeatPage(pathname),
  });
  // Without a seat there is nothing to ask about, also after one is created on this page.
  if (isArmed && isKnown && !hasGroup) setIsArmed(false);

  useEffect(() => {
    const armOnHistoryMove = () => setIsArmed(true);
    window.addEventListener("popstate", armOnHistoryMove);
    return () => window.removeEventListener("popstate", armOnHistoryMove);
  }, []);

  if (!isAccount || !isArmed || isSeatPage(pathname)) return null;
  return <RejoinDialog seat={seat} onRejoin={(groupId) => router.push(`/groups/${groupId}`)} onDismiss={() => setIsArmed(false)} />;
}
