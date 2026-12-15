"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { getGetActiveSessionForGroupQueryKey } from "@/hooks/generated/game-session/game-session";
import {
  getGetActiveMembershipQueryKey,
  getGetGroupQueryKey,
  useCreateGroup,
} from "@/hooks/generated/group-management/group-management";
import type { GroupDetailDTO } from "@/hooks/models/groupDetailDTO";

const API_ERROR_FALLBACK_MESSAGE = "Something went wrong. Try again.";

interface ApiErrorBody {
  message?: string;
}

function apiErrorMessage(error: unknown): string {
  const response = (error as { response?: { data?: ApiErrorBody } }).response;
  return response?.data?.message ?? API_ERROR_FALLBACK_MESSAGE;
}

// Replaces any existing group membership in one transaction via replaceCurrentGroup.
export function useCreateGroupAndOpen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const createGroup = useCreateGroup();

  function openGroup(groupId: number | undefined, playlistId?: number, group?: GroupDetailDTO): void {
    if (groupId === undefined) return;
    // A rejoin must not reuse a cached locked group or an earlier session link.
    queryClient.removeQueries({ queryKey: getGetGroupQueryKey(groupId) });
    queryClient.removeQueries({ queryKey: getGetActiveSessionForGroupQueryKey(groupId) });
    if (group) {
      queryClient.setQueryData(getGetActiveMembershipQueryKey(), group);
    } else {
      void queryClient.invalidateQueries({ queryKey: getGetActiveMembershipQueryKey() });
    }
    router.push(playlistId === undefined ? `/groups/${groupId}` : `/groups/${groupId}?playlist=${playlistId}`);
  }

  function createGroupAndOpen(playlistId?: number): void {
    createGroup.mutate(
      { data: {} },
      {
        onSuccess: (group) => openGroup(group.id, playlistId, group),
        onError: (error) => toast.error(apiErrorMessage(error)),
      },
    );
  }

  function leaveGroupAndCreateGroup(playlistId?: number): void {
    createGroup.mutate(
      { data: { replaceCurrentGroup: true } },
      {
        onSuccess: (group) => openGroup(group.id, playlistId, group),
        onError: (error) => toast.error(apiErrorMessage(error)),
      },
    );
  }

  return {
    openGroup,
    createGroupAndOpen,
    leaveGroupAndCreateGroup,
    isCreatingGroup: createGroup.isPending,
    isLeavingGroup: createGroup.isPending,
  };
}
