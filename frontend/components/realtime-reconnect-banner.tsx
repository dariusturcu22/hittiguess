"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";

import { hasDroppedTransport, subscribeToRealtimeStatus } from "@/lib/realtime-transport";

// A short drop or a page change reconnects before this delay and shows nothing.
export const RECONNECT_BANNER_DELAY_MILLISECONDS = 2_000;
export const RECONNECT_BANNER_TEXT = "Connection lost. Reconnecting.";

export function RealtimeReconnectBanner() {
  const hasDroppedConnection = useSyncExternalStore(subscribeToRealtimeStatus, hasDroppedTransport, () => false);
  const [hasWaited, setHasWaited] = useState(false);

  useEffect(() => {
    if (!hasDroppedConnection) return;
    const delayTimer = setTimeout(() => setHasWaited(true), RECONNECT_BANNER_DELAY_MILLISECONDS);
    return () => {
      clearTimeout(delayTimer);
      setHasWaited(false);
    };
  }, [hasDroppedConnection]);

  if (!hasDroppedConnection || !hasWaited) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-4">
      <p role="status" className="flex items-center gap-2 rounded-full border-2 border-border bg-card px-4 py-2 text-xs font-semibold text-card-foreground shadow-md">
        <WifiOff className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        {RECONNECT_BANNER_TEXT}
      </p>
    </div>
  );
}
