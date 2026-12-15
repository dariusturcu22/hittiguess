import { hashKey, type QueryClient, type QueryKey } from "@tanstack/react-query";

import type { GameSessionDTO } from "@/hooks/models/gameSessionDTO";
import { phaseDeadline } from "@/lib/gameplay-round";
import { serverNow } from "@/lib/server-clock";

// The server commits a phase change at its stored deadline and broadcasts it. This grace covers normal broadcast delay.
export const DEADLINE_GRACE_MILLISECONDS = 3_000;
export const DEADLINE_RETRY_MILLISECONDS = 5_000;
export const MAXIMUM_DEADLINE_REFETCHES = 5;

interface RoundDeadlineWatch {
  queryClient: QueryClient;
  sessionKey: QueryKey;
  refetch: () => void;
  now?: () => number;
}

function currentDeadline(session: GameSessionDTO | undefined): { key: string; deadlineMilliseconds: number } | undefined {
  const round = session?.currentRound;
  if (!session || session.pausedAt || !round) return undefined;
  const deadline = phaseDeadline(round);
  const deadlineMilliseconds = deadline ? Date.parse(deadline) : Number.NaN;
  if (!Number.isFinite(deadlineMilliseconds)) return undefined;
  return { key: `${round.id}:${round.status}:${deadline}`, deadlineMilliseconds };
}

// Refetches once when the phase deadline passes and no event moved the session on.
// A new snapshot in the cache re-arms the timer, so a delivered event cancels the refetch.
export function watchRoundDeadline({ queryClient, sessionKey, refetch, now = serverNow }: RoundDeadlineWatch): () => void {
  const sessionHash = hashKey(sessionKey);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let watchedKey: string | undefined;
  let refetchCount = 0;

  function arm() {
    clearTimeout(timer);
    timer = undefined;
    const deadline = currentDeadline(queryClient.getQueryData<GameSessionDTO>(sessionKey));
    if (!deadline) {
      watchedKey = undefined;
      refetchCount = 0;
      return;
    }
    if (deadline.key !== watchedKey) {
      watchedKey = deadline.key;
      refetchCount = 0;
    }
    if (refetchCount >= MAXIMUM_DEADLINE_REFETCHES) return;
    const delayMilliseconds = refetchCount === 0
      ? Math.max(0, deadline.deadlineMilliseconds + DEADLINE_GRACE_MILLISECONDS - now())
      : DEADLINE_RETRY_MILLISECONDS;
    timer = setTimeout(() => {
      refetchCount += 1;
      refetch();
      arm();
    }, delayMilliseconds);
  }

  const unsubscribe = queryClient.getQueryCache().subscribe((cacheEvent) => {
    if (cacheEvent.query.queryHash === sessionHash && cacheEvent.type === "updated") arm();
  });
  arm();

  return () => {
    unsubscribe();
    clearTimeout(timer);
  };
}
