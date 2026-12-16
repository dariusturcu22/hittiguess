"use client";

import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";

import {
  getGetPublicPlaylistsQueryKey,
  getPublicPlaylists,
} from "@/hooks/generated/playlist-management/playlist-management";
import type { GetPublicPlaylistsFilter } from "@/hooks/models/getPublicPlaylistsFilter";
import { SEARCH_DEBOUNCE_MILLISECONDS, useDebouncedValue } from "@/hooks/use-debounced-value";

const FIRST_PAGE = 0;
export const PUBLIC_PLAYLIST_PAGE_SIZE = 24;

// The generated client emits single-page queries only, so fetch-more
// accumulation lives in this thin infinite wrapper over its fetcher.
export function usePublicPlaylists(searchTerm: string, filter: GetPublicPlaylistsFilter = "ALL") {
  const search = useDebouncedValue(searchTerm.trim(), SEARCH_DEBOUNCE_MILLISECONDS);
  const params = { size: PUBLIC_PLAYLIST_PAGE_SIZE, search, filter };
  return useInfiniteQuery({
    queryKey: [...getGetPublicPlaylistsQueryKey(params), "infinite"],
    queryFn: ({ pageParam, signal }) =>
      getPublicPlaylists({ ...params, page: pageParam }, undefined, signal),
    initialPageParam: FIRST_PAGE,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
}
