"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

import { getAwakeState, getServerWakeState, subscribeToServerWake } from "@/lib/server-wake";
import { WaitingScreen } from "./waiting-screen";

const LANDING_PAGE = "/";
const GAME_PAGE_PREFIX = "/sessions/";

// Shows the waiting screen while the server starts, then loads what the page could not load before.
export function ServerWakeGate() {
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const wake = useSyncExternalStore(subscribeToServerWake, getServerWakeState, getAwakeState);
  const [waitLeftThroughLogo, setWaitLeftThroughLogo] = useState<number>();
  const isReady = wake.phase === "ready";

  useEffect(() => {
    if (!isReady) return;
    void queryClient.refetchQueries({
      type: "active",
      predicate: ({ state }) => state.status === "error" || state.fetchFailureCount > 0,
    });
  }, [isReady, queryClient]);

  if (wake.phase === "awake") return null;
  // A running game keeps its board and tells about a lost connection in its own banner.
  if (wake.hadAnswered && pathname.startsWith(GAME_PAGE_PREFIX)) return null;
  // The landing page needs no server, so the logo leads out of the wait.
  if (pathname === LANDING_PAGE && waitLeftThroughLogo === wake.startedAt) return null;
  return <WaitingScreen key={wake.startedAt} startedAt={wake.startedAt} isReady={isReady} onLogoClick={() => setWaitLeftThroughLogo(wake.startedAt)} />;
}
