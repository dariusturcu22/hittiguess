"use client";

import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";

import {
  getGetPlaylistQueryKey,
  getPlaylistSongs,
} from "@/hooks/generated/playlist-management/playlist-management";
import { SEARCH_DEBOUNCE_MILLISECONDS, useDebouncedValue } from "@/hooks/use-debounced-value";

const FIRST_PAGE = 0;
export const PLAYLIST_SONG_PAGE_SIZE = 50;

// The key extends the playlist key, so invalidating the playlist also refetches its song pages.
export function usePlaylistSongs(playlistId: number, searchTerm: string) {
  const search = useDebouncedValue(searchTerm.trim(), SEARCH_DEBOUNCE_MILLISECONDS);
  const params = { size: PLAYLIST_SONG_PAGE_SIZE, search };
  return useInfiniteQuery({
    queryKey: [...getGetPlaylistQueryKey(playlistId), "songs", params],
    queryFn: ({ pageParam, signal }) =>
      getPlaylistSongs(playlistId, { ...params, page: pageParam }, undefined, signal),
    initialPageParam: FIRST_PAGE,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
}
