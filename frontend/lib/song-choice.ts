import type { GroupDetailDTO } from "@/hooks/models/groupDetailDTO";
import type { UpdateGroupSettingsRequestDifficultyTier } from "@/hooks/models/updateGroupSettingsRequestDifficultyTier";
import { pluralize } from "@/lib/pluralize";

export type DifficultyTier = UpdateGroupSettingsRequestDifficultyTier;

/** A difficulty and playlists exclude each other, so at most one of the two is filled. */
export interface SongChoice {
  difficultyTier: DifficultyTier | null;
  playlistIds: number[];
  /** Leaves out playlist songs whose year nobody confirmed. */
  confirmedYearsOnly: boolean;
}

export interface PlaylistOption {
  id: number;
  name: string;
  songCount: number;
  previewYoutubeIds: string[];
}

export const DIFFICULTIES: { tier: DifficultyTier; name: string; description: string }[] = [
  { tier: "EASY", name: "Easy", description: "The biggest hits" },
  { tier: "MEDIUM", name: "Medium", description: "Songs most people know" },
  { tier: "HARD", name: "Hard", description: "Less known songs" },
];

const COMBINING_MARKS = /\p{M}+/gu;

export function isEmptyChoice(choice: SongChoice): boolean {
  return choice.difficultyTier === null && choice.playlistIds.length === 0;
}

export function savedSongChoice(group: GroupDetailDTO | undefined): SongChoice {
  const confirmedYearsOnly = group?.confirmedYearsOnly ?? false;
  if (group?.difficultyTier) return { difficultyTier: group.difficultyTier, playlistIds: [], confirmedYearsOnly };
  return { difficultyTier: null, playlistIds: (group?.playlists ?? []).map((playlist) => playlist.id), confirmedYearsOnly };
}

export function togglePlaylist(choice: SongChoice, playlistId: number): SongChoice {
  const isChosen = choice.playlistIds.includes(playlistId);
  return {
    ...choice,
    difficultyTier: null,
    playlistIds: isChosen
      ? choice.playlistIds.filter((chosenId) => chosenId !== playlistId)
      : [...choice.playlistIds, playlistId],
  };
}

export function songChoiceLabel(choice: SongChoice, availableSongCount: number | undefined): string {
  const difficulty = DIFFICULTIES.find(({ tier }) => tier === choice.difficultyTier);
  if (difficulty) return `Use ${difficulty.name}`;
  if (choice.playlistIds.length === 0) return "Nothing chosen yet";
  return availableSongCount === undefined
    ? `Use ${pluralize(choice.playlistIds.length, "playlist")}`
    : `Use ${pluralize(availableSongCount, "song")}`;
}

function normalizedForSearch(text: string): string {
  return text.normalize("NFD").replace(COMBINING_MARKS, "").toLowerCase().trim();
}

export function searchPlaylists(playlists: PlaylistOption[], searchText: string): PlaylistOption[] {
  const normalizedSearch = normalizedForSearch(searchText);
  if (normalizedSearch === "") return playlists;
  return playlists.filter((playlist) => normalizedForSearch(playlist.name).includes(normalizedSearch));
}
