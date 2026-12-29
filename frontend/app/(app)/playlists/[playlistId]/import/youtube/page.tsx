"use client";

import React, { use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AxiosError } from "axios";
import { toast } from "sonner";
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  Clock3,
  LoaderCircle,
  Music,
  Search,
  Video,
} from "lucide-react";

import { useExpandPlaylist } from "@/hooks/generated/bulk-import/bulk-import";
import {
  useActiveImport,
  useImportJob,
  useStartImport,
} from "@/hooks/generated/playlist-import-jobs/playlist-import-jobs";
import { useGetPlaylist } from "@/hooks/generated/playlist-management/playlist-management";
import type { PlaylistImportJobItemDTO } from "@/hooks/models/playlistImportJobItemDTO";
import { useBulkImportRealtime } from "@/hooks/use-bulk-import-realtime";
import {
  countImportItems,
  loadActiveImportJob,
  saveActiveImportJob,
} from "@/lib/playlist-import-job";
import { playlistColorHex, playlistTitleColor } from "@/lib/playlist-colors";
import { pluralize } from "@/lib/pluralize";
import { formatReleaseYear } from "@/lib/release-year";

interface PageProps {
  params: Promise<{ playlistId: string }>;
}

const YOUTUBE_INPUT_PLACEHOLDER = "https://youtube.com/playlist?list=...";
const ACTIVE_IMPORT_REFRESH_MILLISECONDS = 5_000;
const WORKING_STAGE_LABELS: Record<string, string> = {
  IDENTIFYING: "Identifying the song...",
  DATING: "Finding the year...",
};
const NOT_FOUND_STATUS = 404;
const BAD_REQUEST_STATUS = 400;
const TOO_MANY_REQUESTS_STATUS = 429;
const IMPORT_START_FAILED_MESSAGE = "Import failed to start. Check the link and try again.";

function isJobGoneError(error: unknown): boolean {
  if (typeof error === "object" && error !== null && "response" in error) {
    const response = (error as { response?: { status?: number } }).response;
    return response?.status === NOT_FOUND_STATUS;
  }
  return false;
}

function importStartErrorMessage(error: unknown): string {
  const response = (error as AxiosError<{ message?: string }>).response;
  const isExplainedRefusal =
    response?.status === BAD_REQUEST_STATUS || response?.status === TOO_MANY_REQUESTS_STATUS;
  return isExplainedRefusal && response?.data?.message
    ? response.data.message
    : IMPORT_START_FAILED_MESSAGE;
}

function ImportItemRow({ item }: { item: PlaylistImportJobItemDTO }) {
  const isResolved = item.status === "RESOLVED" || item.status === "ALREADY_KNOWN";
  const isUnmatched = item.status === "UNRESOLVED";

  if (isResolved) {
    return (
      <div className="import-row">
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-[10px]"
          style={{ backgroundColor: playlistColorHex(item.resolvedColor) }}
        >
          <Music className="size-[18px]" stroke="rgba(17,17,27,0.5)" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-card-foreground">
            {item.resolvedTitle}
          </span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            {item.resolvedArtists}
          </span>
        </span>
        <span
          className="w-[50px] shrink-0 text-right font-display text-[15px] tabular-nums"
          style={{ color: playlistTitleColor(item.resolvedColor) }}
        >
          {formatReleaseYear(item.resolvedReleaseYear)}
        </span>
        <Check className="size-[17px] shrink-0 text-green" strokeWidth={2.5} aria-hidden="true" />
      </div>
    );
  }

  if (isUnmatched) {
    return (
      <div className="import-row">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] border-2 border-dashed border-secondary bg-background">
          <AlertTriangle className="size-[18px] text-destructive" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm italic text-muted-foreground">
            {item.rawTitle ?? item.youtubeId}
          </span>
          {item.rawChannelTitle ? (
            <span className="mt-0.5 block truncate text-xs text-muted-foreground/70">
              Uploaded by {item.rawChannelTitle}
            </span>
          ) : null}
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-destructive">
          No match found
        </span>
      </div>
    );
  }

  const workingStageLabel = item.status ? WORKING_STAGE_LABELS[item.status] : undefined;
  const isWorking = workingStageLabel !== undefined;

  return (
    <div className={`import-row ${isWorking ? "is-working" : ""}`}>
      <span
        className={`flex size-10 shrink-0 items-center justify-center rounded-[10px] border-2 border-dashed bg-background ${
          isWorking ? "border-primary" : "border-secondary"
        }`}
      >
        {isWorking ? (
          <LoaderCircle className="size-[18px] animate-spin text-primary" aria-hidden="true" />
        ) : (
          <Clock3 className="size-[18px] text-muted-foreground/60" aria-hidden="true" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={`block truncate text-sm italic ${
            isWorking ? "text-card-foreground" : "text-muted-foreground/70"
          }`}
        >
          {item.rawTitle ?? item.youtubeId}
        </span>
        {item.rawChannelTitle ? (
          <span className="mt-0.5 block truncate text-xs text-muted-foreground/70">
            Uploaded by {item.rawChannelTitle}
          </span>
        ) : null}
      </span>
      <span
        className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs ${
          isWorking ? "font-semibold text-primary" : "text-muted-foreground/70"
        }`}
      >
        {workingStageLabel ?? "Waiting"}
      </span>
    </div>
  );
}

function CountChip({ label, count, className }: { label: string; count: number; className: string }) {
  return (
    <span className={`import-chip ${className}`}>
      {count} {label}
    </span>
  );
}

export default function ImportYoutubePage({ params }: PageProps) {
  const { playlistId: rawId } = use(params);
  const playlistId = parseInt(rawId, 10);
  const router = useRouter();
  const playlistQuery = useGetPlaylist(playlistId, { includeSongs: false });
  const expandMutation = useExpandPlaylist();
  const startImportMutation = useStartImport();
  const { reset } = useBulkImportRealtime({ subscribeToProgress: false });

  const [playlistLink, setPlaylistLink] = React.useState("");
  const [expandedVideoIds, setExpandedVideoIds] = React.useState<string[] | null>(null);
  const [importStartError, setImportStartError] = React.useState("");
  const [importJobId, setImportJobId] = React.useState<string | undefined>(() => {
    const storedJob = loadActiveImportJob();
    return storedJob !== null && storedJob.playlistId === playlistId
      ? storedJob.importJobId
      : undefined;
  });
  const [isImportStarted, setIsImportStarted] = React.useState(() => importJobId !== undefined);
  const activeImportQuery = useActiveImport(playlistId, {
    query: {
      retry: false,
      refetchInterval: ACTIVE_IMPORT_REFRESH_MILLISECONDS,
      enabled: isImportStarted,
    },
  });
  const isJobGone =
    (!activeImportQuery.isLoading && !activeImportQuery.isError && !activeImportQuery.data) ||
    (activeImportQuery.isError && isJobGoneError(activeImportQuery.error));
  const finishedImportQuery = useImportJob(playlistId, importJobId ?? "", {
    query: { enabled: isJobGone && importJobId !== undefined, retry: false },
  });
  const importItems =
    isJobGone && finishedImportQuery.data
      ? finishedImportQuery.data.items ?? []
      : activeImportQuery.data
        ? activeImportQuery.data.items ?? []
        : [];
  const importCounts = countImportItems(importItems);
  const processedImportCount = importCounts.settled;
  const addedImportCount = importCounts.added;
  const isConnectionStale = activeImportQuery.isError && !isJobGone;
  const isImportFinished =
    isImportStarted &&
    (isJobGone || (importItems.length > 0 && processedImportCount === importItems.length));
  const backPath = isImportStarted
    ? `/playlists/${playlistId}`
    : `/playlists/${playlistId}/import`;

  function handleExpand() {
    const trimmedLink = playlistLink.trim();
    if (!trimmedLink) {
      return;
    }
    setExpandedVideoIds(null);
    expandMutation.mutate(
      { data: { playlistLink: trimmedLink } },
      { onSuccess: (videoIds) => setExpandedVideoIds(videoIds) },
    );
  }

  function handleImport() {
    if (!expandedVideoIds || expandedVideoIds.length === 0) {
      return;
    }
    reset();
    setImportStartError("");
    startImportMutation.mutate(
      { playlistId, data: { videoIdsOrLinks: expandedVideoIds } },
      {
        onSuccess: (response) => {
          const startedJobId = response.importJobId;
          if (startedJobId) {
            saveActiveImportJob({ importJobId: startedJobId, playlistId });
            setImportJobId(startedJobId);
          }
          setIsImportStarted(true);
        },
        onError: (error) => {
          const message = importStartErrorMessage(error);
          setImportStartError(message);
          toast.error(message);
        },
      },
    );
  }

  const progressPercentage =
    importItems.length === 0 ? 0 : (processedImportCount / importItems.length) * 100;

  return (
    <main className="import-page import-page-narrow">
      <Link href={backPath} className="edit-back-link">
        <span className="edit-back-icon" aria-hidden="true">
          <ChevronLeft className="size-[18px]" />
        </span>
        <span className="sr-only sm:not-sr-only">
          {isImportStarted ? "Back to playlist" : "Import playlist"}
        </span>
      </Link>

      {isImportStarted ? (
        <>
          <div className="import-head">
            <h1 className="import-title">Importing playlist</h1>
            <p className="import-sub">
              {playlistQuery.data?.name ?? "This playlist"}
              {playlistLink ? <>&nbsp;&bull;&nbsp;{playlistLink}</> : null}
            </p>
          </div>

          <div className="import-panel">
            <div className="import-panel-pad">
              <div className="import-bar-row">
                <div
                  className="import-bar"
                  role="progressbar"
                  aria-label="Import progress"
                  aria-valuemin={0}
                  aria-valuemax={importItems.length}
                  aria-valuenow={processedImportCount}
                >
                  <div
                    className="import-bar-fill"
                    style={{ width: `${progressPercentage}%` }}
                  />
                </div>
                <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-muted-foreground tabular-nums">
                  {isImportFinished
                    ? `${addedImportCount} of ${importItems.length} added`
                    : importItems.length === 0
                      ? "Starting..."
                      : `${processedImportCount} of ${importItems.length} processed`}
                </span>
              </div>

              {importItems.length > 0 ? (
                <div className="import-chips" aria-label="Import progress by stage">
                  <CountChip
                    label="working"
                    count={importCounts.working}
                    className="bg-primary/15 text-primary"
                  />
                  <CountChip
                    label="waiting"
                    count={importCounts.waiting}
                    className="bg-secondary text-muted-foreground"
                  />
                  <CountChip
                    label="added"
                    count={importCounts.added}
                    className="bg-green/15 text-green"
                  />
                  {importCounts.unmatched > 0 ? (
                    <CountChip
                      label="no match"
                      count={importCounts.unmatched}
                      className="bg-destructive/15 text-destructive-ink"
                    />
                  ) : null}
                </div>
              ) : null}

              {isConnectionStale && !isImportFinished ? (
                <p className="text-xs text-warning-ink">Connection lost. Trying again...</p>
              ) : null}

              {isImportFinished ? (
                <button
                  type="button"
                  onClick={() => router.push(`/playlists/${playlistId}`)}
                  className="lib-btn lib-btn-primary lib-btn-large w-full"
                >
                  View playlist
                </button>
              ) : (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  You can close this page. The import keeps running in the background.
                </p>
              )}
            </div>

            {importItems.length > 0 ? (
              <div>
                {importItems.map((item) => (
                  <ImportItemRow key={item.youtubeId ?? ""} item={item} />
                ))}
              </div>
            ) : null}
          </div>
        </>
      ) : (
        <>
          <div className="import-head">
            <div className="import-option-icon">
              <Video className="size-7" aria-hidden="true" />
            </div>
            <h1 className="import-title">Import from YouTube</h1>
            <p className="import-sub">
              Paste a playlist link. Every song is looked up at once, and each one lands in the playlist when it is ready.
            </p>
          </div>

          <div className="import-panel">
            <div className="import-panel-pad">
              <div className="song-field">
                <label htmlFor="youtube-input" className="song-label">
                  YouTube playlist link
                </label>
                <input
                  id="youtube-input"
                  type="url"
                  value={playlistLink}
                  onChange={(event) => setPlaylistLink(event.target.value)}
                  placeholder={YOUTUBE_INPUT_PLACEHOLDER}
                  className="song-input"
                />
              </div>

              <button
                type="button"
                onClick={handleExpand}
                disabled={expandMutation.isPending || playlistLink.trim().length === 0}
                className="lib-btn lib-btn-primary lib-btn-large w-full"
              >
                <Search className="size-4" aria-hidden="true" />
                {expandMutation.isPending ? "Fetching..." : "Fetch playlist"}
              </button>

              {expandMutation.isPending ? (
                <div className="flex items-center gap-3 text-sm font-semibold text-card-foreground">
                  <LoaderCircle className="size-4 animate-spin text-primary" aria-hidden="true" />
                  Reading playlist data
                </div>
              ) : expandMutation.isError ? (
                <p role="alert" className="edit-error">
                  Couldn&apos;t read that link. Check it and try again.
                </p>
              ) : expandedVideoIds ? (
                <div className="flex flex-col gap-4 pt-2">
                  <p className="text-sm font-semibold text-card-foreground">
                    {pluralize(expandedVideoIds.length, "song")} found. Import them?
                  </p>
                  <div className="import-thumbs">
                    {expandedVideoIds.map((videoId) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={videoId}
                        src={`https://i.ytimg.com/vi/${videoId}/default.jpg`}
                        alt=""
                        loading="lazy"
                        className="import-thumb"
                      />
                    ))}
                  </div>
                  <div className="import-actions">
                    <button
                      type="button"
                      onClick={handleImport}
                      disabled={startImportMutation.isPending || expandedVideoIds.length === 0}
                      className="lib-btn lib-btn-primary lib-btn-large flex-1"
                    >
                      {startImportMutation.isPending
                        ? "Starting..."
                        : `Import ${pluralize(expandedVideoIds.length, "song")}`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedVideoIds(null)}
                      disabled={startImportMutation.isPending}
                      className="lib-btn lib-btn-secondary lib-btn-large"
                    >
                      Back
                    </button>
                  </div>
                </div>
              ) : null}

              {importStartError ? (
                <p role="alert" className="edit-error">
                  {importStartError}
                </p>
              ) : null}
            </div>
          </div>
        </>
      )}
    </main>
  );
}
