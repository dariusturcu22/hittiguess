"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  Copy,
  Download,
  Eye,
  FileDown,
  Flag,
  HelpCircle,
  LoaderCircle,
  LogOut,
  Pencil,
  Play,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";

import { ModalSurface } from "@/components/modal-surface";
import { PhantomTrio } from "@/components/phantom-empty-state";
import { PlaylistCoverMosaic } from "@/components/playlist-cover-mosaic";
import { PlaylistMembers } from "@/components/playlist-members";
import { ReportDialog } from "@/components/report-dialog";
import type { SongDTO } from "@/hooks/models";
import { SongDTOVerificationStatus } from "@/hooks/models";
import { songYearMark } from "@/lib/song-attention";
import {
  getGetPlaylistQueryKey,
  useDeleteSong,
  useGetMembers,
  useGetPlaylist,
} from "@/hooks/generated/playlist-management/playlist-management";
import {
  getGetUserPlaylistsQueryKey,
  useGetCurrentUser,
  useLeavePlaylist,
} from "@/hooks/generated/user-management/user-management";
import { useGetActiveMembership } from "@/hooks/generated/group-management/group-management";
import { useActiveImport } from "@/hooks/generated/playlist-import-jobs/playlist-import-jobs";
import { useCreateGroupAndOpen } from "@/hooks/use-create-group-and-open";
import { useIsMobile } from "@/hooks/use-mobile";
import { rowLeaveMilliseconds, useRowLeave } from "@/hooks/use-row-leave";
import { usePlaylistSongs } from "@/hooks/use-playlist-songs";
import { copyText } from "@/lib/clipboard";
import { playlistTitleColor } from "@/lib/playlist-colors";
import { countImportItems } from "@/lib/playlist-import-job";
import { formatPlaylistCreation, formatSongDuration } from "@/lib/playlist-metadata";
import { pluralize } from "@/lib/pluralize";
import { formatReleaseYear, hasReleaseYear } from "@/lib/release-year";

const ACTIVE_IMPORT_REFRESH_MILLISECONDS = 5_000;
const GROUP_LOCKED_STATUS = "LOCKED";
const COPY_CONFIRM_MILLISECONDS = 2_000;
const EXPORT_DIALOG_WIDTH = 520;
const CONFIRM_DIALOG_WIDTH = 384;
const UNCONFIRMED_YEAR_LABEL = "Year not confirmed";
const EXPORT_ERROR_MESSAGE = "Couldn't export the cards. Try again.";
const LEAVE_ERROR_MESSAGE = "Couldn't leave the playlist. Try again.";
const REMOVE_ERROR_MESSAGE = "Couldn't remove the song. Try again.";
const COPY_ERROR_MESSAGE = "Couldn't copy the link. Try again.";

type ExportContent = "info" | "qr" | "duplex";
type PaperSize = "A4" | "LETTER" | "LEGAL" | "A3" | "A5" | "TABLOID";

const EXPORT_CONTENT_OPTIONS: Array<{ value: ExportContent; label: string }> = [
  { value: "info", label: "Answer side only" },
  { value: "qr", label: "QR side only" },
  { value: "duplex", label: "Both sides, two-sided printer" },
];

const PAPER_SIZE_OPTIONS: Array<{ value: PaperSize; label: string }> = [
  { value: "A4", label: "A4" },
  { value: "LETTER", label: "Letter" },
  { value: "LEGAL", label: "Legal" },
  { value: "A3", label: "A3" },
  { value: "A5", label: "A5" },
  { value: "TABLOID", label: "Tabloid" },
];

interface PlaylistContentProps {
  playlistId: number;
}

export function buildInviteMessage(playlistName: string, inviteCode: string, inviteLink: string): string {
  return `Hey, join my playlist "${playlistName}" on hittiguess! Invite code: ${inviteCode}. Open ${inviteLink} to join.`;
}

function reviewBannerText(count: number): string {
  return count === 1 ? "1 song needs review" : `${count} songs need review`;
}

function metaLineParts(
  songCount: number,
  ownerName: string | undefined,
  createdAt: string | undefined,
): string {
  const parts = [pluralize(songCount, "song")];
  if (ownerName) {
    parts.push(`by ${ownerName}`);
  }
  const creationDate = formatPlaylistCreation(createdAt);
  if (creationDate) {
    parts.push(creationDate);
  }
  return parts.join(" · ");
}

export default function PlaylistContent({ playlistId }: PlaylistContentProps) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const isMobile = useIsMobile();

  const { data: playlist, isLoading, isError } = useGetPlaylist(playlistId, { includeSongs: false });
  const membersQuery = useGetMembers(playlistId);
  const [isReportOpen, setIsReportOpen] = React.useState(false);
  const currentUserQuery = useGetCurrentUser();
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
  const [isExportOpen, setIsExportOpen] = React.useState(false);
  const [exportContent, setExportContent] = React.useState<ExportContent>("info");
  const [exportPaperSize, setExportPaperSize] = React.useState<PaperSize>("A4");
  const [isExporting, setIsExporting] = React.useState(false);
  const [exportError, setExportError] = React.useState("");
  const [isLeaveOpen, setIsLeaveOpen] = React.useState(false);
  const [leaveError, setLeaveError] = React.useState("");
  const [songToRemove, setSongToRemove] = React.useState<SongDTO | null>(null);
  const [removeError, setRemoveError] = React.useState("");
  const [leavingSongIds, setLeavingSongIds] = React.useState<ReadonlySet<number>>(new Set());

  function openExportDialog() {
    if ((playlist?.songCount ?? 0) === 0) {
      toast.error("Add a song first.");
      return;
    }
    setExportError("");
    setIsExportOpen(true);
  }

  const handleDeleteSong = (songId: number) => {
    setRemoveError("");
    removeSong(
      { playlistId, songId },
      {
        onSuccess: () => {
          setSongToRemove(null);
          setLeavingSongIds((current) => new Set(current).add(songId));
          window.setTimeout(() => {
            void queryClient.invalidateQueries({
              queryKey: getGetPlaylistQueryKey(playlistId),
            });
          }, rowLeaveMilliseconds());
        },
        onError: () => setRemoveError(REMOVE_ERROR_MESSAGE),
      },
    );
  };

  const handleLeavePlaylist = () => {
    setLeaveError("");
    leavePlaylist(
      { playlistId },
      {
        onSuccess: () => {
          setIsLeaveOpen(false);
          void queryClient.invalidateQueries({
            queryKey: getGetUserPlaylistsQueryKey(),
          });
          router.push("/playlists");
        },
        onError: () => setLeaveError(LEAVE_ERROR_MESSAGE),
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
        setExportError(EXPORT_ERROR_MESSAGE);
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
      setExportError(EXPORT_ERROR_MESSAGE);
    } finally {
      setIsExporting(false);
    }
  }

  const handleCopyLink = async () => {
    if (!playlist?.inviteCode) return;
    const inviteLink = `${window.location.origin}/playlists/join/${playlist.inviteCode}`;
    const copied = await copyText(inviteLink);
    if (!copied) {
      toast.error(COPY_ERROR_MESSAGE);
      return;
    }
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), COPY_CONFIRM_MILLISECONDS);
  };

  const handleStartSession = () => {
    if (currentGroup?.id === undefined) {
      createGroupAndOpen(playlistId);
      return;
    }
    setIsGroupChoiceOpen(true);
  };

  if (isLoading) {
    return (
      <div className={`lib-page lib-page-wide ${isMobile ? "lib-page-phone" : ""}`}>
        <p className="lib-muted">Loading...</p>
      </div>
    );
  }

  if (isError || !playlist) {
    return (
      <div className={`lib-page lib-page-wide ${isMobile ? "lib-page-phone" : ""}`}>
        <p className="lib-error" role="alert">Couldn&apos;t load this playlist.</p>
      </div>
    );
  }

  const members = membersQuery.data && membersQuery.data.length > 0 ? membersQuery.data : playlist.members ?? [];
  const isOnlyMember = members.length === 1;
  const owner = members.find((member) => member.owner);
  const ownerName = owner ? owner.displayName || owner.username : undefined;
  const currentUserId = currentUserQuery.data?.id;
  const isOwnerViewer =
    currentUserId !== undefined &&
    (playlist.ownerId === currentUserId || members.some((member) => member.owner && member.userId === currentUserId));
  // The same rules as the server: a visitor of a public playlist can only look, play and export.
  const viewerMembership = members.find((member) => currentUserId !== undefined && member.userId === currentUserId);
  const canLeave = isOwnerViewer || viewerMembership !== undefined;
  const canAddSongs = isOwnerViewer || Boolean(viewerMembership?.canWrite);
  const canRemoveSongs = isOwnerViewer || Boolean(viewerMembership?.canDelete);
  const hasSongs = playlist.songCount > 0;
  const needsReviewCount = playlist.needsReviewCount ?? 0;
  const description = playlist.description?.trim();

  return (
    <div className={`lib-page lib-page-wide ${isMobile ? "lib-page-phone" : ""}`}>
      <div className="lib-detail-head">
        <Link
          href="/playlists"
          className="lib-breadcrumb lib-detail-crumb"
          aria-label={isMobile ? "Back to playlists" : undefined}
        >
          <span className="lib-breadcrumb-icon">
            <ChevronLeft className="size-4" aria-hidden="true" />
          </span>
          <span className="lib-breadcrumb-text">Playlists</span>
        </Link>

        <PlaylistCoverMosaic
          previewYoutubeIds={playlist.previewYoutubeIds ?? []}
          className="lib-detail-mosaic"
        />

        <div className="lib-detail-title-block">
          <h1 className="lib-playlist-title" style={{ color: playlistTitleColor(playlist.color) }}>
            {playlist.name}
          </h1>
          {playlist.inviteCode ? (
            <button
              type="button"
              className={`lib-invite-code ${linkCopied ? "is-copied" : ""}`}
              aria-label={`Copy invite link, code ${playlist.inviteCode}`}
              onClick={handleCopyLink}
            >
              <span className="lib-invite-code-text">{playlist.inviteCode}</span>
              {linkCopied ? (
                <Check className="size-4" aria-hidden="true" />
              ) : (
                <Copy className="size-4" aria-hidden="true" />
              )}
              <span className="lib-hint" aria-hidden="true">
                {linkCopied ? "Link copied" : "Copy link"}
              </span>
            </button>
          ) : null}
        </div>

        <div className="lib-detail-copy">
          <p className="lib-muted">
            {metaLineParts(playlist.songCount ?? 0, ownerName, playlist.createdAt)}
          </p>
          {description ? <p className="lib-detail-description">{description}</p> : null}
        </div>

        <div className="lib-detail-actions">
          <button
            type="button"
            className="lib-btn lib-btn-primary lib-btn-large"
            onClick={handleStartSession}
            disabled={isCreatingGroup}
          >
            {isCreatingGroup ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="size-4 fill-current" aria-hidden="true" />
            )}
            {isCreatingGroup ? "Opening lobby..." : "Play"}
          </button>

          {isOwnerViewer ? (
            <Link href={`/playlists/${playlistId}/edit`} className="lib-btn lib-btn-secondary">
              <Pencil className="size-4" aria-hidden="true" />
              {isMobile ? "Edit" : "Edit playlist"}
            </Link>
          ) : null}

          <button type="button" className="lib-btn lib-btn-secondary" onClick={openExportDialog}>
            <FileDown className="size-4" aria-hidden="true" />
            {isMobile ? "Export" : "Export cards"}
          </button>

          {currentUserId !== undefined && !isOwnerViewer ? (
            <button type="button" className="lib-btn lib-btn-secondary" onClick={() => setIsReportOpen(true)}>
              <Flag className="size-4" aria-hidden="true" />
              Report
            </button>
          ) : null}

          {canLeave ? (
            <button
              type="button"
              className="lib-btn lib-btn-danger"
              onClick={() => { setLeaveError(""); setIsLeaveOpen(true); }}
            >
              <LogOut className="size-4" aria-hidden="true" />
              {isMobile ? "Leave" : "Leave playlist"}
            </button>
          ) : null}
        </div>

        {members.length > 0 ? (
          <PlaylistMembers playlistId={playlistId} members={members} isOwnerViewer={isOwnerViewer} currentUserId={currentUserId} />
        ) : null}
      </div>

      {hasSongs ? (
        <>
          <div className="lib-songs-toolbar">
            <h2>Songs</h2>
            <label className="lib-field lib-songs-search">
              <Search className="size-4 shrink-0" aria-hidden="true" />
              <input
                type="search"
                aria-label="Search songs"
                placeholder="Search songs"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
            </label>
            {canAddSongs ? (
              <>
                <Link href={`/playlists/${playlistId}/songs/add`} className="lib-btn lib-btn-secondary">
                  <Plus className="size-4" aria-hidden="true" />
                  Add a song
                </Link>
                <Link href={`/playlists/${playlistId}/import`} className="lib-btn lib-btn-secondary">
                  <Upload className="size-4" aria-hidden="true" />
                  Import
                </Link>
              </>
            ) : null}
          </div>

          {needsReviewCount > 0 ? (
            <div className="lib-banner">
              <AlertTriangle className="size-4 shrink-0" style={{ color: "var(--warning)" }} aria-hidden="true" />
              <strong>{reviewBannerText(needsReviewCount)}</strong>
              <Link
                href={`/playlists/${playlistId}/songs/${playlist.firstNeedsReviewSongId ?? ""}`}
                className="lib-btn lib-btn-secondary lib-btn-small"
              >
                Review
              </Link>
            </div>
          ) : null}

          {pendingImportItems.length > 0 ? (
            <Link
              href={`/playlists/${playlistId}/import/youtube`}
              className="lib-banner lib-banner-busy"
              title={`${finishedImportCount} of ${pluralize(activeImportItems.length, "song")} imported so far.`}
            >
              <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />
              <strong>Importing {pluralize(pendingImportItems.length, "song")}</strong>
              <span className="lib-btn lib-btn-secondary lib-btn-small">View</span>
            </Link>
          ) : null}
        </>
      ) : (
        <h2 className="lib-songs-heading">Songs</h2>
      )}

      {!hasSongs ? (
        <div className="lib-panel lib-empty-panel">
          <div className="lib-center">
            <PhantomTrio />
            <h2 className="lib-center-title">No songs yet</h2>
            {canAddSongs ? <div className={`lib-center-actions ${isMobile ? "lib-center-actions-phone" : ""}`}>
              <Link
                href={`/playlists/${playlistId}/songs/add`}
                className="lib-btn lib-btn-primary lib-btn-large"
              >
                <Plus className="size-4" aria-hidden="true" />
                Add a song
              </Link>
              <Link
                href={`/playlists/${playlistId}/import`}
                className="lib-btn lib-btn-secondary lib-btn-large"
              >
                <Upload className="size-4" aria-hidden="true" />
                Import a playlist
              </Link>
            </div> : null}
          </div>
        </div>
      ) : songsQuery.isPending ? (
        <p role="status" className="lib-muted">Loading songs...</p>
      ) : songsQuery.isError && !songsQuery.data ? (
        <div role="alert" className="lib-panel lib-list-state">
          <p className="lib-muted">Couldn&apos;t load the songs.</p>
          <button type="button" className="lib-btn lib-btn-secondary lib-btn-small" onClick={() => void songsQuery.refetch()}>
            Try again
          </button>
        </div>
      ) : songs.length === 0 ? (
        <div className="lib-panel lib-list-state">
          <p className="lib-muted">No matches</p>
        </div>
      ) : (
        <>
          <div className="lib-list">
            {songs.map((song, index) => (
              <SongRow
                key={song.id}
                song={song}
                index={index + 1}
                playlistId={playlistId}
                canEdit={canAddSongs}
                isLeaving={leavingSongIds.has(song.id)}
                onRemoveRequest={canRemoveSongs ? () => { setRemoveError(""); setSongToRemove(song); } : undefined}
              />
            ))}
          </div>
          {songsQuery.hasNextPage ? (
            <button
              type="button"
              className="lib-btn lib-btn-secondary lib-load-more"
              disabled={songsQuery.isFetchingNextPage}
              onClick={() => void songsQuery.fetchNextPage()}
            >
              {songsQuery.isFetchingNextPage ? "Loading..." : "Load more"}
            </button>
          ) : null}
        </>
      )}

      {isReportOpen ? (
        <ReportDialog target={{ type: "playlist", playlistId, name: playlist.name }} onClose={() => setIsReportOpen(false)} />
      ) : null}

      <ModalSurface
        open={isExportOpen}
        onOpenChange={(open) => setIsExportOpen(open)}
        title="Export cards"
        width={EXPORT_DIALOG_WIDTH}
        showCloseOnPhone
        footer={
          <>
            {!isMobile ? (
              <button type="button" className="lib-btn lib-btn-secondary" onClick={() => setIsExportOpen(false)}>
                Close
              </button>
            ) : null}
            <button
              type="button"
              className="lib-btn lib-btn-secondary"
              onClick={() => exportPdf(true)}
              disabled={isExporting}
            >
              <Printer className="size-4" aria-hidden="true" />
              Print
            </button>
            <button
              type="button"
              className="lib-btn lib-btn-primary"
              onClick={() => exportPdf(false)}
              disabled={isExporting}
            >
              <Download className="size-4" aria-hidden="true" />
              {isExporting ? "Exporting..." : "Download PDF"}
            </button>
          </>
        }
      >
        <p className="lib-muted lib-export-count">
          {pluralize(playlist.songCount ?? 0, "song")}. Songs with no year are not printed.
        </p>
        <div className="lib-label" role="radiogroup" aria-label="Cards">
          Cards
          {EXPORT_CONTENT_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={exportContent === option.value}
              className="lib-choice"
              onClick={() => setExportContent(option.value)}
            >
              <span className="lib-choice-dot" aria-hidden="true" />
              <span>{option.label}</span>
            </button>
          ))}
        </div>
        <div className="lib-label" role="radiogroup" aria-label="Paper">
          Paper
          <div className="lib-chips">
            {PAPER_SIZE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={exportPaperSize === option.value}
                className="lib-choice"
                onClick={() => setExportPaperSize(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        {exportError ? (
          <p role="alert" className="lib-error">
            {exportError}
          </p>
        ) : null}
      </ModalSurface>

      <ModalSurface
        open={isLeaveOpen}
        onOpenChange={setIsLeaveOpen}
        title="Leave this playlist?"
        width={CONFIRM_DIALOG_WIDTH}
        footer={
          <>
            <button type="button" className="lib-btn lib-btn-secondary" onClick={() => setIsLeaveOpen(false)}>
              Cancel
            </button>
            <button type="button" className="lib-btn lib-btn-danger-solid" onClick={handleLeavePlaylist}>
              Leave
            </button>
          </>
        }
      >
        <p className="lib-dialog-text">
          {isOnlyMember ? "This deletes the playlist for good." : "You can come back with an invite link."}
        </p>
        {leaveError ? <p role="alert" className="lib-error">{leaveError}</p> : null}
      </ModalSurface>

      <ModalSurface
        open={songToRemove !== null}
        onOpenChange={(open) => {
          if (!open) setSongToRemove(null);
        }}
        title="Remove this song?"
        width={CONFIRM_DIALOG_WIDTH}
        footer={
          <>
            <button type="button" className="lib-btn lib-btn-secondary" onClick={() => setSongToRemove(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="lib-btn lib-btn-danger-solid"
              onClick={() => {
                if (songToRemove) {
                  handleDeleteSong(songToRemove.id);
                }
              }}
            >
              Remove
            </button>
          </>
        }
      >
        <p className="lib-dialog-text">
          {songToRemove ? `“${songToRemove.title}” leaves this playlist.` : ""}
        </p>
        {removeError ? <p role="alert" className="lib-error">{removeError}</p> : null}
      </ModalSurface>

      <ModalSurface
        open={isGroupChoiceOpen}
        onOpenChange={setIsGroupChoiceOpen}
        title="You're in a lobby"
        width={CONFIRM_DIALOG_WIDTH}
      >
        {isCurrentGroupInGame ? (
          <p role="status" className="lib-dialog-text">
            Your lobby is mid-game.
          </p>
        ) : null}
        <div className="lib-stack-actions">
          <button
            type="button"
            className="lib-btn lib-btn-primary"
            onClick={() => {
              setIsGroupChoiceOpen(false);
              openGroup(currentGroup?.id, playlistId);
            }}
          >
            Play it there
          </button>
          <button
            type="button"
            className="lib-btn lib-btn-secondary"
            disabled={isCurrentGroupInGame || isLeavingGroup}
            onClick={() => {
              setIsGroupChoiceOpen(false);
              leaveGroupAndCreateGroup(playlistId);
            }}
          >
            {isLeavingGroup ? "Opening lobby..." : "Open a new lobby"}
          </button>
          <button
            type="button"
            className="lib-btn lib-btn-quiet"
            onClick={() => setIsGroupChoiceOpen(false)}
          >
            Cancel
          </button>
        </div>
      </ModalSurface>
    </div>
  );
}

function SongRow({
  song,
  index,
  playlistId,
  canEdit,
  isLeaving,
  onRemoveRequest,
}: {
  song: SongDTO;
  index: number;
  playlistId: number;
  canEdit: boolean;
  isLeaving: boolean;
  /** Left out when the viewer may not remove songs. */
  onRemoveRequest?: () => void;
}) {
  const rowRef = useRowLeave<HTMLDivElement>(isLeaving);
  const isManualEntry = song.verificationStatus === SongDTOVerificationStatus.MANUAL_ENTRY;
  const yearMark = songYearMark(song);
  const isNeedsReview = yearMark === "needs-review";
  const isUnconfirmed = yearMark === "unconfirmed";
  const artistNames = song.artists.map((artist) => artist.name).join(", ");
  const duration = formatSongDuration(song.durationSeconds);

  return (
    <div ref={rowRef} inert={isLeaving} className={`lib-song-row ${isNeedsReview ? "is-needs-review" : ""}`}>
      <span className="lib-song-index lib-num" aria-hidden="true">
        {index}
      </span>
      <div className="lib-song-main">
        <strong className="lib-song-title lib-one-line">{song.title}</strong>
        <span className="lib-song-artist lib-one-line">{artistNames}</span>
        <span className="lib-song-mobile-meta lib-one-line">
          {formatReleaseYear(song.releaseYear)} ·{" "}
          {isNeedsReview ? (
            <b className="lib-song-tag-inline lib-tag-warn">Needs review</b>
          ) : isManualEntry ? (
            <b className="lib-song-tag-inline lib-tag-typed">Manual entry</b>
          ) : isUnconfirmed ? (
            <b className="lib-song-tag-inline">{UNCONFIRMED_YEAR_LABEL}</b>
          ) : (
            artistNames
          )}
        </span>
      </div>
      {isNeedsReview ? (
        <span className="lib-tag lib-tag-warn lib-song-tag-desktop">
          <AlertTriangle className="size-3" aria-hidden="true" />
          Needs review
        </span>
      ) : isManualEntry ? (
        <span className="lib-tag lib-tag-typed lib-song-tag-desktop">
          <HelpCircle className="size-3" aria-hidden="true" />
          Manual entry
        </span>
      ) : isUnconfirmed ? (
        <span className="lib-tag lib-song-tag-desktop">{UNCONFIRMED_YEAR_LABEL}</span>
      ) : (
        <span className="lib-song-tag-desktop" aria-hidden="true" />
      )}
      <span className={`lib-song-year lib-num ${hasReleaseYear(song.releaseYear) ? "" : "is-missing"}`}>
        {formatReleaseYear(song.releaseYear)}
      </span>
      <span className="lib-song-length lib-num">{duration}</span>
      <div className="lib-song-actions">
        <Link
          href={`/playlists/${playlistId}/songs/${song.id}`}
          aria-label={isManualEntry && canEdit ? "Edit song details" : "View song details"}
          className="lib-row-btn"
        >
          {isManualEntry && canEdit ? (
            <Pencil className="size-4" aria-hidden="true" />
          ) : (
            <Eye className="size-4" aria-hidden="true" />
          )}
        </Link>
        {onRemoveRequest ? (
          <button
            type="button"
            className="lib-row-btn lib-row-btn-danger"
            aria-label="Remove from playlist"
            onClick={onRemoveRequest}
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
