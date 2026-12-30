"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { WifiOff } from "lucide-react";

import { useLastingDrop } from "@/hooks/use-lasting-drop";
import { hasDroppedTransport, subscribeToRealtimeStatus } from "@/lib/realtime-transport";

export const RECONNECT_BANNER_TEXT = "Connection lost. Reconnecting.";

// The game shows the message under its own title, where it covers nothing.
const GAME_PATH_PATTERN = /^\/sessions\/[^/]+$/;

function useLastingTransportDrop(): boolean {
  return useLastingDrop(useSyncExternalStore(subscribeToRealtimeStatus, hasDroppedTransport, () => false));
}

export function ReconnectNote() {
  const isLastingDrop = useLastingTransportDrop();

  if (!isLastingDrop) return null;
  return (
    <p role="status" className="mt-[7px] flex items-center gap-1.5 whitespace-nowrap text-xs leading-[14px] font-semibold text-muted-foreground">
      <WifiOff className="size-[13px] shrink-0" aria-hidden="true" />
      {RECONNECT_BANNER_TEXT}
    </p>
  );
}

export function RealtimeReconnectBanner() {
  const isLastingDrop = useLastingTransportDrop();
  const isInGame = GAME_PATH_PATTERN.test(usePathname() ?? "");

  if (!isLastingDrop || isInGame) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-4">
      <p role="status" className="flex items-center gap-2 rounded-full border-2 border-border bg-card px-4 py-2 text-xs font-semibold text-card-foreground shadow-md">
        <WifiOff className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        {RECONNECT_BANNER_TEXT}
      </p>
    </div>
  );
}
