"use client";

import { useLastingDrop } from "@/hooks/use-lasting-drop";
import type { ConnectionState } from "@/lib/realtime-transport";

export function SessionConnectionLabel({ connectionState }: { connectionState: ConnectionState }) {
  const isLastingDrop = useLastingDrop(connectionState !== "connected");
  if (!isLastingDrop) return null;
  return (
    <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground" role="img" aria-label={`Session connection ${connectionState}`}>
      <span className="size-2 rounded-full bg-muted-foreground" />
      Reconnecting
    </div>
  );
}
