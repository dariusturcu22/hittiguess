"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ChevronLeft, ListMusic, LoaderCircle } from "lucide-react";
import { toast } from "sonner";

import {
  useGetPlaylist,
  useImportFromPlaylist,
} from "@/hooks/generated/playlist-management/playlist-management";
import type { SongDTO } from "@/hooks/models/songDTO";
import { pluralize } from "@/lib/pluralize";
import { formatReleaseYear } from "@/lib/release-year";

function artistNames(song: SongDTO): string {
  return (song.artists ?? [])
    .map((artist) => artist.name)
    .filter((name): name is string => Boolean(name))
    .join(", ");
}

function ConfirmRow({ song }: { song: SongDTO }) {
  return (
    <div className="import-row">
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-[9px]"
        style={{ background: song.color ?? undefined }}
      >
        <ListMusic className="size-4 text-foreground/40" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-card-foreground">
          {song.title}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
          {artistNames(song)}
        </span>
      </span>
      <span className="shrink-0 font-display text-sm text-accent tabular-nums">
        {formatReleaseYear(song.releaseYear)}
      </span>
    </div>
  );
}

export function ImportFromPlaylistConfirmContent({
  destinationPlaylistId,
  sourcePlaylistId,
}: {
  destinationPlaylistId: number;
  sourcePlaylistId: number;
}) {
  const router = useRouter();

  const {
    data: sourcePlaylist,
    isLoading,
    isError,
    refetch: refetchSourcePlaylist,
  } = useGetPlaylist(sourcePlaylistId);
  const importMutation = useImportFromPlaylist();

  const songs = sourcePlaylist?.songs ?? [];
  const songCount = sourcePlaylist?.songCount ?? songs.length;
  const backPath = `/playlists/${destinationPlaylistId}/import/from-playlist`;

  function handleImport() {
    importMutation.mutate(
      {
        playlistId: destinationPlaylistId,
        data: { sourcePlaylistId },
      },
      {
        onSuccess: () => {
          toast.success(`${pluralize(songCount, "song")} added`);
          router.push(`/playlists/${destinationPlaylistId}`);
        },
      },
    );
  }

  return (
    <main className="import-page import-page-narrow">
      <Link href={backPath} className="edit-back-link">
        <span className="edit-back-icon" aria-hidden="true">
          <ChevronLeft className="size-[18px]" />
        </span>
        <span className="sr-only sm:not-sr-only">Choose playlist</span>
      </Link>

      <div className="import-head">
        <h1 className="import-title">Ready to import</h1>
        <p className="import-sub">
          {pluralize(songCount, "song")} from{" "}
          <strong className="text-foreground">
            {sourcePlaylist?.name ?? "this playlist"}
          </strong>
          . They are already in the database, so they copy over right away.
        </p>
      </div>

      <div className="import-panel">
        {isLoading ? (
          <div
            className="flex min-h-[240px] flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground"
            role="status"
            aria-live="polite"
          >
            <LoaderCircle className="size-6 animate-spin text-primary" aria-hidden="true" />
            Loading songs...
          </div>
        ) : isError ? (
          <div
            className="flex min-h-[240px] flex-col items-center justify-center gap-3 p-6 text-center"
            role="alert"
          >
            <AlertCircle className="size-6 text-destructive" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">Failed to load the source playlist.</p>
            <button
              type="button"
              onClick={() => {
                void refetchSourcePlaylist();
              }}
              className="lib-btn lib-btn-secondary lib-btn-small"
            >
              Try again
            </button>
          </div>
        ) : songs.length === 0 ? (
          <div
            className="flex min-h-[240px] flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground"
            role="status"
          >
            <ListMusic className="size-7 text-icon-muted" aria-hidden="true" />
            This playlist has no songs to copy.
          </div>
        ) : (
          songs.map((song) => <ConfirmRow key={song.id} song={song} />)
        )}
      </div>

      {importMutation.isError ? (
        <p className="edit-error" role="alert">
          Import failed. Try again.
        </p>
      ) : null}

      <div className="import-actions">
        <button
          type="button"
          onClick={handleImport}
          disabled={importMutation.isPending || songs.length === 0}
          className="lib-btn lib-btn-primary lib-btn-large flex-1"
        >
          {importMutation.isPending
            ? "Adding..."
            : `Add ${pluralize(songCount, "song")} to playlist`}
        </button>
        <Link href={backPath} className="lib-btn lib-btn-secondary lib-btn-large">
          Back
        </Link>
      </div>
    </main>
  );
}
