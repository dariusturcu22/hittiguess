import { useEffect } from "react";

import { customInstance } from "@/lib/axios-instance";
import { readPlayerId } from "@/lib/player-id";

/** Tells the server once per game which browser this player uses, for the number of players in admin. */
export function useSendPlayerId(sessionId: number, isPlayer: boolean) {
  useEffect(() => {
    if (!isPlayer) return;
    const deviceId = readPlayerId();
    if (deviceId === null) return;
    // The count is an estimate, so a failed request never disturbs the game.
    customInstance<void>({ url: `/api/sessions/${sessionId}/device`, method: "POST", data: { deviceId } }).catch(() => {});
  }, [isPlayer, sessionId]);
}
