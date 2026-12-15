import type { QueryClient, QueryKey } from "@tanstack/react-query";

// A fetch that started before the snapshot would otherwise finish later and overwrite newer data.
// Cancelling reverts the cache entry synchronously, so the snapshot written next stays.
export function writeSnapshot<Data>(queryClient: QueryClient, queryKey: QueryKey, snapshot: Data): void {
  void queryClient.cancelQueries({ queryKey, exact: true });
  queryClient.setQueryData(queryKey, snapshot);
}

// Refetch that joins a request already in flight instead of restarting it.
export function refetchOnce(queryClient: QueryClient, queryKey: QueryKey): Promise<void> {
  return queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false });
}
