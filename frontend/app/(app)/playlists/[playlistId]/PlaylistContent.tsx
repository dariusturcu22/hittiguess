"use client";

import * as React from "react";
import Link from "next/link";
import {
  Play,
  Pencil,
  UserPlus,
  FileDown,
  LogOut,
  ListMusic,
  Plus,
  Search,
  Eye,
  Trash2,
  AlertTriangle,
  HelpCircle,
  Check,
  Link2,
  Hash,
  Crown,
  ChevronDown,
  LoaderCircle,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/shadcn/button";
import { Input } from "@/components/shadcn/input";
import { Badge } from "@/components/shadcn/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/shadcn/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/shadcn/alert-dialog";
import { SongDTO, SongDTOVerificationStatus } from "@/hooks/models";
import { needsUserAttention } from "@/lib/song-attention";
import {
  getGetPlaylistQueryKey,
  useDeleteSong,
  useGetPlaylist,
} from "@/hooks/generated/playlist-management/playlist-management";
import { useLeavePlaylist } from "@/hooks/generated/user-management/user-management";
import { getGetUserPlaylistsQueryKey } from "@/hooks/generated/user-management/user-management";
import { useGetActiveMembership } from "@/hooks/generated/group-management/group-management";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { PlaylistCoverMosaic } from "@/components/playlist-cover-mosaic";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shadcn/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shadcn/select";
import { useActiveImport } from "@/hooks/generated/playlist-import-jobs/playlist-import-jobs";
import { useCreateGroupAndOpen } from "@/hooks/use-create-group-and-open";
import { playlistTitleColor } from "@/lib/playlist-colors";
import { copyText } from "@/lib/clipboard";
import { countImportItems } from "@/lib/playlist-import-job";
import { formatPlaylistCreation, formatSongDuration } from "@/lib/playlist-metadata";
import { PhantomEmptyState } from "@/components/phantom-empty-state";
import { pluralize } from "@/lib/pluralize";
import { usePlaylistSongs } from "@/hooks/use-playlist-songs";

const ACTIVE_IMPORT_REFRESH_MILLISECONDS = 5_000;
const GROUP_LOCKED_STATUS = "LOCKED";

const MEMBER_STACK_VISIBLE_COUNT = 3;
const MEMBER_STACK_TRIGGER_AVATAR_SIZE = 34;
const MEMBER_AVATAR_COLORS = [
  "var(--primary)",
  "#89b4fa",
  "#f9e2af",
  "#f5c2e7",
  "#a6e3a1",
  "#cba6f7",
];

interface PlaylistContentProps {
  playlistId: number;
}

export function buildInviteMessage(playlistName: string, inviteCode: string, inviteLink: string): string {
  return `Hey, join my playlist "${playlistName}" on hittiguess! Invite code: ${inviteCode}. Open ${inviteLink} to join.`;
}

function MemberAvatar({
  initial,
  color,
  size = 34,
  isOwner = false,
}: {
  initial: string;
  color: string;
  size?: number;
  isOwner?: boolean;
}) {
  return (
    <div
      className="avatar-initial flex shrink-0 items-center justify-center rounded-full border-[3px] border-card font-display text-accent-foreground"
      style={{
        width: size,
        height: size,
        backgroundColor: color,
        fontSize: size * 0.35,
      }}
    >
      {isOwner ? <Crown className="size-3.5" /> : initial}
    </div>
  );
}

export default function PlaylistContent({
  playlistId,
}: PlaylistContentProps) {
  const queryClient = useQueryClient();
  const router = useRouter();

  const { data: playlist, isLoading } = useGetPlaylist(playlistId, { includeSongs: false });
  const activeMembershipQuery = useGetActiveMembership({ query: { retry: false } });
  const activeImportQuery = useActiveImport(playlistId, {
    query: { retry: false, refetchInterval: ACTIVE_IMPORT_REFRESH_MILLISECONDS },
  });
  const activeImportItems = activeImportQuery.data && !activeImportQuery.isError
    ? activeImportQuery.data.items ?? []
    : [];
  const pendingImportItems = activeImportItems.filter(
    (item) => item.status !== "RESOLVED" && item.status !== "ALREADY_KNOWN",
  );
  // Each settled song is already in the playlist, so the playlist refetches as they land.
  const finishedImportCount = countImportItems(activeImportItems).settled;
  const hadRunningImport = React.useRef(false);
  const lastFinishedImportCount = React.useRef(0);
  React.useEffect(() => {
    if (activeImportQuery.data && !activeImportQuery.isError) {
      hadRunningImport.current = true;
      if (finishedImportCount > lastFinishedImportCount.current) {
        lastFinishedImportCount.current = finishedImportCount;
        void queryClient.invalidateQueries({ queryKey: getGetPlaylistQueryKey(playlistId) });
      }
    } else if (hadRunningImport.current && (activeImportQuery.isError || !activeImportQuery.data)) {
      hadRunningImport.current = false;
      lastFinishedImportCount.current = 0;
      void queryClient.invalidateQueries({ queryKey: getGetPlaylistQueryKey(playlistId) });
    }
  }, [activeImportQuery.data, activeImportQuery.isError, finishedImportCount, playlistId, queryClient]);

  const { mutate: removeSong } = useDeleteSong();
  const { mutate: leavePlaylist } = useLeavePlaylist();
  const { openGroup, createGroupAndOpen, leaveGroupAndCreateGroup, isCreatingGroup, isLeavingGroup } = useCreateGroupAndOpen();
  const [isGroupChoiceOpen, setIsGroupChoiceOpen] = React.useState(false);
  const currentGroup = activeMembershipQuery.data;
  const isCurrentGroupInGame = currentGroup?.status === GROUP_LOCKED_STATUS;

  const [searchQuery, setSearchQuery] = React.useState("");
  const songsQuery = usePlaylistSongs(playlistId, searchQuery);
  const songs = songsQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const [linkCopied, setLinkCopied] = React.useState(false);
  const [codeCopied, setCodeCopied] = React.useState(false);
  const [isExportOpen, setIsExportOpen] = React.useState(false);
  const [exportContent, setExportContent] = React.useState<"info" | "qr" | "duplex">("info");
  const [exportPaperSize, setExportPaperSize] = React.useState<"A4" | "LETTER" | "LEGAL" | "A3" | "A5" | "TABLOID">("A4");
  const [isExporting, setIsExporting] = React.useState(false);
  const [exportError, setExportError] = React.useState("");
  const exportContentLabel = exportContent === "info"
    ? "Info cards"
    : exportContent === "qr"
      ? "QR cards (manual duplex)"
      : "Single file (auto duplex)";

  function openExportDialog() {
    if ((playlist?.songCount ?? 0) === 0) {
      toast.error("Can't export an empty playlist");
      return;
    }
    setExportError("");
    setIsExportOpen(true);
  }

  const handleDeleteSong = (songId: number) => {
    removeSong(
      { playlistId, songId },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({
            queryKey: getGetPlaylistQueryKey(playlistId),
          });
        },
      },
    );
  };

  const handleLeavePlaylist = () => {
    leavePlaylist(
      { playlistId },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({
            queryKey: getGetUserPlaylistsQueryKey(),
          });
          router.push("/playlists");
        },
      },
    );
  };

  async function exportPdf(print: boolean) {
    setExportError("");
    setIsExporting(true);
    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/api/playlists/${playlistId}/export/${exportContent}?paperSize=${exportPaperSize}`,
        { credentials: "include" },
      );
      if (!response.ok) {
        setExportError("Couldn't export the cards. Try again.");
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      if (print) {
        window.open(url, "_blank");
      } else {
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `playlist-${playlistId}-${exportContent}-${exportPaperSize}.pdf`;
        anchor.click();
        URL.revokeObjectURL(url);
      }
      setIsExportOpen(false);
    } catch {
      setExportError("Couldn't export the cards. Try again.");
    } finally {
      setIsExporting(false);
    }
  }

  const handleCopyLink = async () => {
    if (!playlist?.inviteCode) return;
    const inviteLink = `${window.location.origin}/playlists/join/${playlist.inviteCode}`;
    const copied = await copyText(inviteLink);
    if (!copied) {
      toast.error("Couldn't copy the link. Try again.");
      return;
    }
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  };

  const handleCopyCode = async () => {
    if (!playlist?.inviteCode) return;
    const copied = await copyText(playlist.inviteCode);
    if (!copied) {
      toast.error("Couldn't copy the code. Try again.");
      return;
    }
    setCodeCopied(true);
    setTimeout(() => setCodeCopied(false), 2000);
  };

  const handleStartSession = () => {
    if (currentGroup?.id === undefined) {
      createGroupAndOpen(playlistId);
      return;
    }
    setIsGroupChoiceOpen(true);
  };

  if (isLoading || !playlist) {
    return (
      <div className="flex min-h-full flex-col p-3 sm:p-6 md:p-11">
        <p className="text-sm text-muted-foreground">Loading playlist...</p>
      </div>
    );
  }

  const owner = playlist.members.find((member) => member.owner);
  const hasSongs = playlist.songCount > 0;
  const needsReviewCount = playlist.needsReviewCount ?? 0;

  return (
    <div className="flex min-h-full flex-col p-3 sm:p-6 md:p-11">
      <div className="mb-5 sm:mb-9 flex flex-col gap-3 sm:gap-7 md:flex-row md:items-start md:justify-between">
        <div className="flex flex-col gap-3 sm:gap-7 md:flex-row">
          <PlaylistCoverMosaic
            previewYoutubeIds={playlist.previewYoutubeIds ?? []}
            className="w-[120px] sm:w-[180px] shrink-0"
          />

          <div className="flex flex-col justify-center gap-2.5">
            <h1
              className="font-display text-[26px] sm:text-[32px]"
              style={{
                color: playlistTitleColor(playlist.color),
                textShadow: "3px 3px 0 var(--text-shadow-on-page)",
              }}
            >
              {playlist.name}
            </h1>

            <div className="text-[13px] text-muted-foreground">
              {pluralize(playlist.songCount ?? 0, "song")}
              <span className="ml-3">{formatPlaylistCreation(playlist.createdAt)}</span>
              {owner && (
                <>
                  {" "}
                  &nbsp;•&nbsp; owned by{" "}
                  {owner.displayName ?? owner.username}
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                className="gap-2"
                onClick={handleStartSession}
                disabled={isCreatingGroup}
              >
                {isCreatingGroup ? <LoaderCircle className="size-3.5 animate-spin" /> : <Play className="size-3.5 fill-current" />}
                {isCreatingGroup ? "Creating group..." : "Start session"}
              </Button>

              <Button
                variant="outline"
                size="icon"
                className="size-[46px] rounded-[13px]"
                title="Edit playlist"
                asChild
              >
                <Link href={`/playlists/${playlistId}/edit`}>
                  <Pencil className="size-4" />
                </Link>
              </Button>

              {playlist.inviteCode && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon"
                      className="size-[46px] rounded-[13px]"
                      title="Invite"
                    >
                      <UserPlus className="size-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" collisionPadding={8}>
                    <DropdownMenuLabel>Invite people</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={handleCopyLink}>
                      {linkCopied ? (
                        <Check className="size-4 text-primary" />
                      ) : (
                        <Link2 className="size-4" />
                      )}
                      {linkCopied ? "Link copied" : "Copy invite link"}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={handleCopyCode}>
                      {codeCopied ? (
                        <Check className="size-4 text-primary" />
                      ) : (
                        <Hash className="size-4" />
                      )}
                      {codeCopied ? "Code copied" : "Copy invite code"}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              <AlertDialog open={isExportOpen} onOpenChange={setIsExportOpen}>
                <Button
                  variant="outline"
                  size="icon"
                  className="size-[46px] rounded-[13px]"
                  title="Export cards"
                  onClick={openExportDialog}
                >
                  <FileDown className="size-4" />
                </Button>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Export cards</AlertDialogTitle>
                    <AlertDialogDescription>
                      {pluralize(playlist.songCount, "song")} · {exportContentLabel} · {exportPaperSize}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex w-full min-w-0 flex-col gap-1.5 text-[13px] text-muted-foreground sm:w-auto sm:flex-row sm:items-center sm:gap-2">
                      <span id="export-cards-label">Cards</span>
                      <Select value={exportContent} onValueChange={(value) => setExportContent(value as "info" | "qr" | "duplex")}>
                        <SelectTrigger aria-labelledby="export-cards-label" className="w-full min-w-0 rounded-full border-2 border-border bg-background sm:w-[240px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="info">Info cards</SelectItem>
                          <SelectItem value="qr">QR cards (manual duplex)</SelectItem>
                          <SelectItem value="duplex">Single file (auto duplex)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex w-full min-w-0 flex-col gap-1.5 text-[13px] text-muted-foreground sm:w-auto sm:flex-row sm:items-center sm:gap-2">
                      <span id="export-paper-label">Paper</span>
                      <Select value={exportPaperSize} onValueChange={(value) => setExportPaperSize(value as "A4" | "LETTER" | "LEGAL" | "A3" | "A5" | "TABLOID")}>
                        <SelectTrigger aria-labelledby="export-paper-label" className="w-full min-w-0 rounded-full border-2 border-border bg-background sm:w-[140px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="A4">A4</SelectItem>
                          <SelectItem value="LETTER">Letter</SelectItem>
                          <SelectItem value="LEGAL">Legal</SelectItem>
                          <SelectItem value="A3">A3</SelectItem>
                          <SelectItem value="A5">A5</SelectItem>
                          <SelectItem value="TABLOID">Tabloid</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  {exportError ? <p role="alert" className="text-sm text-destructive">{exportError}</p> : null}
                  <AlertDialogFooter>
                    <AlertDialogCancel>Close</AlertDialogCancel>
                    <button type="button" onClick={() => exportPdf(true)} disabled={isExporting} className="rounded-full border-2 border-border px-4 py-2 text-xs font-semibold text-card-foreground disabled:opacity-60">
                      Print
                    </button>
                    <button type="button" onClick={() => exportPdf(false)} disabled={isExporting} className="rounded-full bg-primary px-4 py-2 font-display text-xs text-primary-foreground disabled:opacity-60">
                      {isExporting ? "Exporting..." : "Download PDF"}
                    </button>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>

              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-[46px] rounded-[13px] text-destructive hover:text-destructive"
                    title="Leave playlist"
                  >
                    <LogOut className="size-4" />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Leave playlist?</AlertDialogTitle>
                    <AlertDialogDescription>
                      You&apos;ll lose access to this playlist. You can rejoin
                      later with an invite link.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      onClick={handleLeavePlaylist}
                    >
                      Leave
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>

              <AlertDialog open={isGroupChoiceOpen} onOpenChange={setIsGroupChoiceOpen}>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>You&apos;re already in a group</AlertDialogTitle>
                    <AlertDialogDescription>
                      Start this playlist in your current group, or leave it and
                      create a new one.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  {isCurrentGroupInGame ? (
                    <p role="status" className="text-sm text-muted-foreground">
                      Your group is in a game right now.
                    </p>
                  ) : null}
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={() => openGroup(currentGroup?.id, playlistId)}>
                      Use it in my group
                    </AlertDialogAction>
                    <button
                      type="button"
                      disabled={isCurrentGroupInGame || isLeavingGroup}
                      onClick={() => {
                        setIsGroupChoiceOpen(false);
                        leaveGroupAndCreateGroup(playlistId);
                      }}
                      className="rounded-full border-2 border-border px-4 py-2 text-xs font-semibold text-card-foreground disabled:opacity-50"
                    >
                      {isLeavingGroup ? "Leaving..." : "Leave and create a new group"}
                    </button>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>
        </div>

        <aside className="shrink-0">
          <Popover>
            <PopoverTrigger
              aria-label={`Members (${playlist.members.length})`}
              className="flex cursor-pointer items-center outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex -space-x-2">
                {playlist.members.slice(0, MEMBER_STACK_VISIBLE_COUNT).map((member, index) => (
                  <MemberAvatar
                    key={member.userId ?? index}
                    initial={(member.displayName ?? member.username ?? "?").charAt(0).toUpperCase()}
                    color={MEMBER_AVATAR_COLORS[index % MEMBER_AVATAR_COLORS.length]}
                    size={MEMBER_STACK_TRIGGER_AVATAR_SIZE}
                  />
                ))}
                {playlist.members.length > MEMBER_STACK_VISIBLE_COUNT ? (
                  <span
                    className="avatar-initial flex shrink-0 items-center justify-center rounded-full border-[3px] border-card bg-muted font-display text-[10px] text-muted-foreground"
                    style={{ width: MEMBER_STACK_TRIGGER_AVATAR_SIZE, height: MEMBER_STACK_TRIGGER_AVATAR_SIZE }}
                  >
                    +{playlist.members.length - MEMBER_STACK_VISIBLE_COUNT}
                  </span>
                ) : null}
              </span>
            </PopoverTrigger>
            <PopoverContent align="end" collisionPadding={8} className="w-[min(20rem,calc(100vw-96px))] max-h-[360px] overflow-y-auto p-0">
              <div className="border-b-2 border-background px-4 py-3 font-display text-[11px] text-muted-foreground">Members ({playlist.members.length})</div>
              <div>
            {playlist.members.map((member, index) => (
              <div
                key={member.userId ?? index}
                className="flex items-center gap-2.5 border-b border-background px-4 py-2.5 last:border-b-0"
              >
                <MemberAvatar
                  initial={(member.displayName ?? member.username ?? "?")
                    .charAt(0)
                    .toUpperCase()}
                  color={MEMBER_AVATAR_COLORS[index % MEMBER_AVATAR_COLORS.length]}
                  size={26}
                />
                <span className="flex-1 truncate text-sm">
                  {member.displayName ?? member.username}
                </span>
                {member.owner && (
                  <Crown className="size-3.5 shrink-0 text-primary" />
                )}
              </div>
            ))}
              </div>
            </PopoverContent>
          </Popover>
        </aside>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="font-display text-base">Songs</div>
        <div className="flex flex-wrap items-center gap-2.5">
          {hasSongs ? (
            <div className="relative w-full sm:w-auto">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search songs..."
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                className="h-9 w-full rounded-full pl-9 sm:w-[340px]"
              />
            </div>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" className="cursor-pointer gap-1.5">
                <Plus className="size-3" />
                Add song
                <ChevronDown className="size-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link href={`/playlists/${playlistId}/songs/add`}><Plus className="size-3.5" />Add a new song</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href={`/playlists/${playlistId}/import`}><ListMusic className="size-3.5" />Import playlist</Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {needsReviewCount > 0 && (
        <div className="mb-3.5 flex items-center justify-between gap-3 rounded-[13px] border-2 border-warning bg-warning/8 px-4.5 py-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="size-4 shrink-0 text-warning" />
            <div className="text-[13px]">
              <strong>
                {needsReviewCount} song{needsReviewCount === 1 ? "" : "s"} need
                {needsReviewCount === 1 ? "s" : ""} review.
              </strong>{" "}
              Their details weren&apos;t fully confirmed when they were added.
            </div>
          </div>
          <Link
            href={`/playlists/${playlistId}/songs/${playlist.firstNeedsReviewSongId ?? ""}`}
            className="flex shrink-0 items-center gap-1 font-semibold text-[12px] text-warning whitespace-nowrap"
          >
            Review now
            <ChevronDown className="size-3.5 -rotate-90" />
          </Link>
        </div>
      )}

      {pendingImportItems.length > 0 ? (
        <Link
          href={`/playlists/${playlistId}/import/youtube`}
          className="mb-3.5 flex items-center gap-2.5 rounded-[13px] border-2 border-dashed border-border bg-card px-4 py-3"
          title={`${finishedImportCount} of ${pluralize(activeImportItems.length, "song")} imported so far.`}
        >
          <LoaderCircle className="size-4 shrink-0 animate-spin text-primary" />
          <span className="text-[13px] text-card-foreground">
            <strong>
              Importing {pluralize(pendingImportItems.length, "song")} in the background...
            </strong>{" "}
            <span className="text-muted-foreground underline underline-offset-4">Follow progress</span>
          </span>
        </Link>
      ) : null}

      <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border-[3px] border-border-strong bg-card shadow-lg">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
          {!hasSongs ? (
            <div className="flex flex-1 items-center justify-center p-8">
              <PhantomEmptyState
                title="No songs yet"
                message="Add songs to start building this playlist."
              />
            </div>
          ) : songsQuery.isPending ? (
            <p role="status" className="p-8 text-center text-sm text-muted-foreground">
              Loading songs...
            </p>
          ) : songsQuery.isError && !songsQuery.data ? (
            <div role="alert" className="flex flex-col items-center gap-3 p-8 text-center">
              <p className="text-sm text-muted-foreground">Couldn&apos;t load the songs.</p>
              <Button size="sm" variant="outline" onClick={() => void songsQuery.refetch()}>
                Try again
              </Button>
            </div>
          ) : songs.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">
              No songs match your search.
            </p>
          ) : (
            <>
              {songs.map((song, index) => (
                <SongRow
                  key={song.id}
                  song={song}
                  index={index + 1}
                  playlistId={playlistId}
                  onDelete={handleDeleteSong}
                />
              ))}
              {songsQuery.hasNextPage ? (
                <div className="flex justify-center border-t-2 border-background p-3">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={songsQuery.isFetchingNextPage}
                    onClick={() => void songsQuery.fetchNextPage()}
                  >
                    {songsQuery.isFetchingNextPage ? "Loading..." : "Load more songs"}
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function SongRow({
  song,
  index,
  playlistId,
  onDelete,
}: {
  song: SongDTO;
  index: number;
  playlistId: number;
  onDelete: (songId: number) => void;
}) {
  const isManualEntry =
    song.verificationStatus === SongDTOVerificationStatus.MANUAL_ENTRY;
  const isNeedsReview = needsUserAttention(song);

  return (
    <div
      className={`flex w-full min-w-0 items-center gap-1.5 border-b-2 border-background px-2.5 py-3.5 last:border-b-0 sm:gap-4.5 sm:px-5.5 ${
        isNeedsReview
          ? "bg-warning/6"
          : isManualEntry
            ? "bg-destructive/6"
            : ""
      }`}
    >
      <div className="hidden w-5.5 shrink-0 text-center text-[13px] text-muted-foreground sm:block">
        {index}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <div className="truncate text-sm">{song.title}</div>
          {isNeedsReview && (
            <Badge variant="warning" className="hidden gap-1 sm:inline-flex">
              <AlertTriangle className="size-2.5" />
              Needs review
            </Badge>
          )}
          {isManualEntry && (
            <Badge
              variant="destructive"
              className="hidden gap-1 sm:inline-flex"
            >
              <HelpCircle className="size-2.5" />
              Manual entry
            </Badge>
          )}
        </div>
        <div className="truncate text-xs text-muted-foreground">
          {song.artists.map((artist) => artist.name).join(", ")}
        </div>
      </div>
      <div className="w-8 shrink-0 text-right text-xs text-muted-foreground sm:w-[50px] sm:text-[13px]">
        {song.releaseYear}
      </div>
      <span className="hidden shrink-0 text-right text-xs tabular-nums text-muted-foreground sm:block sm:w-20" aria-label={`Duration: ${formatSongDuration(song.durationSeconds)}`}>
        {formatSongDuration(song.durationSeconds)}
      </span>
      <Link
        href={`/playlists/${playlistId}/songs/${song.id}`}
        title={isManualEntry ? "Edit song details" : "View song details"}
        className={`flex size-7 shrink-0 items-center justify-center rounded-md sm:size-8 ${
          isManualEntry ? "text-destructive" : "text-muted-foreground"
        } hover:bg-secondary`}
      >
        {isManualEntry ? (
          <Pencil className="size-4" />
        ) : (
          <Eye className="size-4" />
        )}
      </Link>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <button
            type="button"
            title="Remove from playlist"
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-destructive hover:bg-destructive/10 sm:size-8"
          >
            <Trash2 className="size-4" />
          </button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete song?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove &quot;{song.title}&quot; from the
              playlist.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => onDelete(song.id)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
