import type { GroupDetailDTO } from "@/hooks/models/groupDetailDTO";
import type { MemberDTO } from "@/hooks/models/memberDTO";
import { pluralize } from "@/lib/pluralize";
import { PLAY_MODE_REMOTE, isRoomPlayMode } from "@/lib/play-mode";

export const MAXIMUM_ROOM_MEMBERS = 16;
// Remote play connects every member to every other one for voice, which caps it lower.
export const MAXIMUM_REMOTE_MEMBERS = 8;
export const MINIMUM_PLAYERS_TO_START = 2;
export const MINIMUM_WIN_CONDITION = 5;
const SMALL_GROUP_MAX_SIZE = 3;
const MAX_WIN_CONDITION_SMALL_GROUP = 20;
const MAX_WIN_CONDITION_LARGE_GROUP = 15;
const UNNAMED_PLAYER = "Player";

const MEMBER_COLOR_CLASSES = [
  "bg-primary text-primary-foreground",
  "bg-blue text-blue-foreground",
  "bg-warning text-warning-foreground",
  "bg-pink text-pink-foreground",
  "bg-green text-green-foreground",
  "bg-accent text-accent-foreground",
];

export function maximumGroupMembers(playMode: string | undefined): number {
  return playMode === PLAY_MODE_REMOTE ? MAXIMUM_REMOTE_MEMBERS : MAXIMUM_ROOM_MEMBERS;
}

export function maximumWinCondition(memberCount: number): number {
  return memberCount <= SMALL_GROUP_MAX_SIZE ? MAX_WIN_CONDITION_SMALL_GROUP : MAX_WIN_CONDITION_LARGE_GROUP;
}

export function clampWinCondition(value: number, maximum: number): number {
  if (!Number.isFinite(value)) return MINIMUM_WIN_CONDITION;
  return Math.min(maximum, Math.max(MINIMUM_WIN_CONDITION, Math.trunc(value)));
}

export function parseWinConditionDraft(draft: string, maximum: number): number {
  const parsedDraft = Number(draft);
  if (draft.trim() === "" || Number.isNaN(parsedDraft)) return MINIMUM_WIN_CONDITION;
  return clampWinCondition(parsedDraft, maximum);
}

export function memberNumber(member: MemberDTO): number {
  return member.userId ?? member.id ?? 0;
}

export function memberName(member: MemberDTO): string {
  return member.displayName?.trim() || UNNAMED_PLAYER;
}

export function memberInitial(member: MemberDTO): string {
  return member.displayName?.trim().charAt(0).toUpperCase() || "?";
}

export function memberColorClass(member: MemberDTO): string {
  return MEMBER_COLOR_CLASSES[Math.abs(memberNumber(member)) % MEMBER_COLOR_CLASSES.length] ?? "";
}

function compareMembers(firstMember: MemberDTO, secondMember: MemberDTO): number {
  const joinedAtComparison = (firstMember.joinedAt ?? "").localeCompare(secondMember.joinedAt ?? "");
  return joinedAtComparison === 0 ? memberNumber(firstMember) - memberNumber(secondMember) : joinedAtComparison;
}

export interface LobbyPlaylistSummary {
  label: string;
  /** Null when the label stands for no fixed list of songs. */
  songCount: number | null;
  color: string | null;
  isChosen: boolean;
}

function summarizePlaylists(group: GroupDetailDTO | undefined): LobbyPlaylistSummary {
  const playlists = group?.playlists ?? [];
  const [featuredPlaylist] = playlists;
  const color = featuredPlaylist?.color ?? null;
  const savedTier = group?.difficultyTier;
  if (savedTier) {
    return { label: `${savedTier.charAt(0)}${savedTier.slice(1).toLowerCase()}`, songCount: null, color, isChosen: true };
  }
  if (!featuredPlaylist) return { label: "Choose the music", songCount: null, color: null, isChosen: false };
  const songCount = playlists.reduce((total, playlist) => total + (playlist.songCount ?? 0), 0);
  const label = playlists.length === 1 ? (featuredPlaylist.name ?? "Playlist") : pluralize(playlists.length, "playlist");
  return { label, songCount, color, isChosen: true };
}

// Only a room game has a TV. The TV is a member of the group and not a player.
export function tvMemberOf(group: GroupDetailDTO | undefined): MemberDTO | undefined {
  if (group?.tvMemberId === undefined || group.tvMemberId === null) return undefined;
  return group.members?.find((member) => member.id === group.tvMemberId);
}

export function isTvUser(group: GroupDetailDTO | undefined, userId: number | undefined): boolean {
  return userId !== undefined && tvMemberOf(group)?.userId === userId;
}

export interface LobbyModel {
  members: MemberDTO[];
  /** The members who play, so everyone but the TV. */
  players: MemberDTO[];
  tvMember: MemberDTO | undefined;
  capacity: number;
  currentMember: MemberDTO | undefined;
  isCurrentUserAdmin: boolean;
  adminName: string;
  playlist: LobbyPlaylistSummary;
  playModeSummary: string;
  djModeSummary?: string;
  tvSummary?: string;
  maximumWinCards: number;
  winCardCount: number;
}

export function buildLobbyModel(group: GroupDetailDTO | undefined, currentUserId: number | undefined): LobbyModel {
  const members = [...(group?.members ?? [])].sort(compareMembers);
  const currentMember = members.find((member) => member.userId !== undefined && member.userId === currentUserId);
  const admin = members.find((member) => member.isAdmin);
  const fixedDj = members.find((member) => member.id === group?.fixedDjMemberId);
  const isRoomMode = isRoomPlayMode(group?.playMode);
  const tvMember = tvMemberOf(group);
  const players = members.filter((member) => member !== tvMember);
  return {
    members,
    players,
    tvMember,
    capacity: maximumGroupMembers(group?.playMode),
    currentMember,
    isCurrentUserAdmin: Boolean(currentMember?.isAdmin),
    adminName: admin ? memberName(admin) : "The admin",
    playlist: summarizePlaylists(group),
    playModeSummary: isRoomMode ? "Where you play: Room" : "Where you play: Remote",
    djModeSummary: group?.djMode === "ROTATING" ? "DJ: Rotating" : `DJ: Fixed, ${fixedDj?.displayName || "first to join"}`,
    tvSummary: tvMember ? `TV: ${memberName(tvMember)}` : undefined,
    maximumWinCards: maximumWinCondition(players.length),
    winCardCount: group?.winConditionCardCount ?? MINIMUM_WIN_CONDITION,
  };
}
