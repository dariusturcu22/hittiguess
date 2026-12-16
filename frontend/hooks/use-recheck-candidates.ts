"use client";

import { useInfiniteQuery } from "@tanstack/react-query";

import {
  getRecheckCandidatesQueryKey,
  recheckCandidates,
} from "@/hooks/generated/admin-song-catalog/admin-song-catalog";

const FIRST_PAGE = 0;
export const RECHECK_CANDIDATE_PAGE_SIZE = 50;

export function useRecheckCandidatePages(month: string) {
  const params = { month, size: RECHECK_CANDIDATE_PAGE_SIZE };
  return useInfiniteQuery({
    queryKey: [...getRecheckCandidatesQueryKey(params), "infinite"],
    queryFn: ({ pageParam, signal }) =>
      recheckCandidates({ ...params, page: pageParam }, undefined, signal),
    initialPageParam: FIRST_PAGE,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
  });
}
