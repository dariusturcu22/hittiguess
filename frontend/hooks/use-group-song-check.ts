import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { GroupDetailDTO } from "@/hooks/models/groupDetailDTO";
import { customInstance } from "@/lib/axios-instance";

export interface GroupSongCheck {
  availableSongCount: number;
  requiredSongCount: number;
  playerCount: number;
  enoughSongs: boolean;
}

/** Everything in the group that changes how many songs it has or needs. */
function songCheckInputs(group: GroupDetailDTO | undefined) {
  return {
    difficultyTier: group?.difficultyTier ?? null,
    playlists: (group?.playlists ?? []).map((playlist) => [playlist.id, playlist.songCount]),
    winConditionCardCount: group?.winConditionCardCount,
    connectedMemberCount: (group?.members ?? []).filter((member) => member.isConnected).length,
  };
}

/** The server's own count, so the lobby and Start game never disagree. Only the admin may ask. */
export function useGroupSongCheck(groupId: number, group: GroupDetailDTO | undefined, isEnabled: boolean) {
  return useQuery({
    queryKey: [`/api/groups/${groupId}/song-check`, songCheckInputs(group)],
    queryFn: ({ signal }) =>
      customInstance<GroupSongCheck>({ url: `/api/groups/${groupId}/song-check`, method: "GET", signal }),
    enabled: isEnabled && group !== undefined,
    // Songs can be added in another tab or page while the lobby stays the same.
    staleTime: 0,
    refetchOnWindowFocus: true,
    placeholderData: keepPreviousData,
    retry: false,
  });
}
