import type { GroupDetailDTOPlayMode } from "@/hooks/models/groupDetailDTOPlayMode";

export const PLAY_MODE_ROOM: GroupDetailDTOPlayMode = "ROOM";
export const PLAY_MODE_REMOTE: GroupDetailDTOPlayMode = "REMOTE";

export function isRoomPlayMode(playMode: string | undefined): boolean {
  return playMode === PLAY_MODE_ROOM;
}
