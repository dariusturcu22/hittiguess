import type { TakedownRequestTargetType as TargetType } from "@/hooks/models/takedownRequestTargetType";

const PLAYLIST_LINK = /\/playlists\/(\d+)/;
const SONG_LINK = /\/songs\/(\d+)/;

// A notice usually carries a page link; the server takes the id inside it.
export function takedownReference(targetType: TargetType, typed: string): string {
  const text = typed.trim();
  const linkPatterns: Partial<Record<TargetType, RegExp>> = {
    PLAYLIST: PLAYLIST_LINK,
    SONG: SONG_LINK,
  };
  const [, linkedId] = linkPatterns[targetType]?.exec(text) ?? [];
  return linkedId ?? text;
}
