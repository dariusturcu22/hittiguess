import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { GroupDetailDTO } from "@/hooks/models/groupDetailDTO";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { customInstance } from "@/lib/axios-instance";
import { isEmptyChoice, type SongChoice } from "@/lib/song-choice";

const CHOICE_DEBOUNCE_MILLISECONDS = 250;

export interface GroupSongCheck {
  availableSongCount: number;
  requiredSongCount: number;
  playerCount: number;
  enoughSongs: boolean;
  allSongCount: number;
  confirmedSongCount: number;
}

/** Everything in the group that changes how many songs it has or needs. */
function songCheckInputs(group: GroupDetailDTO | undefined) {
  return {
    difficultyTier: group?.difficultyTier ?? null,
    playlists: (group?.playlists ?? []).map((playlist) => [playlist.id, playlist.songCount]),
    confirmedYearsOnly: group?.confirmedYearsOnly ?? false,
    winConditionCardCount: group?.winConditionCardCount,
    connectedPlayerCount: (group?.members ?? []).filter((member) => member.isConnected && member.id !== group?.tvMemberId).length,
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

/**
 * The same count for a choice that is not saved yet. Quick taps on several playlists lead to one
 * request, and an answer stays on screen until the next one arrives.
 */
export function useSongChoiceCheck(groupId: number, group: GroupDetailDTO | undefined, choice: SongChoice) {
  const settledChoice = useDebouncedValue(choice, CHOICE_DEBOUNCE_MILLISECONDS);
  const { difficultyTier, confirmedYearsOnly } = settledChoice;
  const playlistIds = [...settledChoice.playlistIds].sort((firstId, secondId) => firstId - secondId).join(",");
  const { winConditionCardCount, connectedPlayerCount } = songCheckInputs(group);
  const checkQuery = useQuery({
    queryKey: [`/api/groups/${groupId}/song-check`, "choice", difficultyTier, playlistIds, confirmedYearsOnly, winConditionCardCount, connectedPlayerCount],
    queryFn: ({ signal }) =>
      customInstance<GroupSongCheck>({
        url: `/api/groups/${groupId}/song-check`,
        method: "GET",
        params: difficultyTier ? { difficultyTier } : { playlistIds, confirmedYearsOnly },
        signal,
      }),
    enabled: !isEmptyChoice(settledChoice),
    staleTime: 0,
    placeholderData: (previousAnswer, previousQuery) => {
      const [, , previousDifficultyTier] = previousQuery?.queryKey ?? [];
      return previousDifficultyTier === difficultyTier ? previousAnswer : undefined;
    },
    retry: false,
  });
  const isAnswerForSameKind = difficultyTier === choice.difficultyTier && !isEmptyChoice(settledChoice) && !isEmptyChoice(choice);
  const isSettled = settledChoice === choice && !checkQuery.isPlaceholderData;
  return {
    songCheck: isAnswerForSameKind && !checkQuery.isError ? checkQuery.data : undefined,
    error: isSettled ? checkQuery.error : null,
  };
}
