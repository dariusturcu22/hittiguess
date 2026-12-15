import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import { refetchOnce, writeSnapshot } from "./query-snapshot";

const QUERY_KEY = ["group", 1] as const;
const STALE_RESPONSE = { version: "stale" };
const SNAPSHOT = { version: "snapshot" };

function deferred<Value>() {
  let resolve!: (value: Value) => void;
  const promise = new Promise<Value>((resolvePromise) => { resolve = resolvePromise; });
  return { promise, resolve };
}

describe("writeSnapshot", () => {
  it("keeps the snapshot when a fetch that started earlier finishes afterwards", async () => {
    const queryClient = new QueryClient();
    const pendingResponse = deferred<typeof STALE_RESPONSE>();
    const fetching = queryClient.fetchQuery({ queryKey: QUERY_KEY, queryFn: () => pendingResponse.promise }).catch(() => undefined);

    writeSnapshot(queryClient, QUERY_KEY, SNAPSHOT);
    pendingResponse.resolve(STALE_RESPONSE);
    await fetching;

    expect(queryClient.getQueryData(QUERY_KEY)).toEqual(SNAPSHOT);
  });

  it("stores the snapshot when nothing is cached", () => {
    const queryClient = new QueryClient();

    writeSnapshot(queryClient, QUERY_KEY, SNAPSHOT);

    expect(queryClient.getQueryData(QUERY_KEY)).toEqual(SNAPSHOT);
  });
});

describe("refetchOnce", () => {
  it("does not restart a request that is already in flight", async () => {
    const queryClient = new QueryClient();
    const pendingResponse = deferred<typeof SNAPSHOT>();
    const queryFn = vi.fn(() => pendingResponse.promise);
    const observer = new QueryObserver(queryClient, { queryKey: QUERY_KEY, queryFn });
    const unsubscribe = observer.subscribe(() => undefined);

    refetchOnce(queryClient, QUERY_KEY);
    pendingResponse.resolve(SNAPSHOT);
    await vi.waitFor(() => expect(observer.getCurrentResult().data).toEqual(SNAPSHOT));
    unsubscribe();

    expect(queryFn).toHaveBeenCalledTimes(1);
  });

  it("refetches an observed query that is idle", async () => {
    const queryClient = new QueryClient();
    const queryFn = vi.fn(() => Promise.resolve(SNAPSHOT));
    const observer = new QueryObserver(queryClient, { queryKey: QUERY_KEY, queryFn });
    const unsubscribe = observer.subscribe(() => undefined);
    await vi.waitFor(() => expect(observer.getCurrentResult().data).toEqual(SNAPSHOT));

    refetchOnce(queryClient, QUERY_KEY);
    await vi.waitFor(() => expect(queryFn).toHaveBeenCalledTimes(2));
    unsubscribe();
  });
});
