"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ChevronLeft, ListMusic, LoaderCircle, Search } from "lucide-react";

import { useGetUserPlaylists } from "@/hooks/generated/user-management/user-management";
import { usePublicPlaylists } from "@/hooks/use-public-playlists";
import { playlistTitleColor } from "@/lib/playlist-colors";
import { pluralize } from "@/lib/pluralize";

interface SourceCandidate {
  id: number;
  name: string;
  songCount: number;
  color?: string;
  provenance: string;
}

export function ImportFromPlaylistSelectContent({
  destinationPlaylistId,
}: {
  destinationPlaylistId: number;
}) {
  const router = useRouter();

  const {
    data: ownPlaylists,
    isLoading: isLoadingOwn,
    isError: hasOwnError,
    refetch: refetchOwn,
  } = useGetUserPlaylists();
  const [searchTerm, setSearchTerm] = React.useState("");
  const [selectedId, setSelectedId] = React.useState<number | null>(null);
  const {
    data: publicPages,
    isLoading: isLoadingPublic,
    isError: hasPublicError,
    refetch: refetchPublic,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = usePublicPlaylists(searchTerm);

  const normalizedSearch = searchTerm.trim().toLowerCase();
  const ownCandidates: SourceCandidate[] = (ownPlaylists ?? [])
    .filter((playlist) => playlist.id !== destinationPlaylistId)
    .map((playlist) => ({
      id: playlist.id,
      name: playlist.name,
      songCount: playlist.songCount,
      color: playlistTitleColor(playlist.color),
      provenance: playlist.ownedByCurrentUser ? "owned by you" : "joined",
    }))
    .filter((candidate) =>
      `${candidate.name} ${candidate.provenance}`.toLowerCase().includes(normalizedSearch),
    );
  const publicCandidates: SourceCandidate[] = (publicPages?.pages ?? [])
    .flatMap((page) => page.items)
    .map((playlist) => ({
      id: playlist.id,
      name: playlist.name,
      songCount: playlist.songCount,
      color: playlistTitleColor(playlist.color),
      provenance: `public, by ${playlist.owner?.username ?? "unknown"}`,
    }));
  const visibleCandidates = [...ownCandidates, ...publicCandidates];
  const isLoading = isLoadingOwn || isLoadingPublic;
  const hasError = hasOwnError || (hasPublicError && !publicPages);
  const backPath = `/playlists/${destinationPlaylistId}/import`;

  function handleContinue() {
    if (selectedId == null) {
      return;
    }
    router.push(
      `/playlists/${destinationPlaylistId}/import/from-playlist/${selectedId}`,
    );
  }

  return (
    <main className="import-page import-page-narrow">
      <Link href={backPath} className="edit-back-link">
        <span className="edit-back-icon" aria-hidden="true">
          <ChevronLeft className="size-[18px]" />
        </span>
        <span className="sr-only sm:not-sr-only">Import playlist</span>
      </Link>

      <div className="import-head">
        <h1 className="import-title">Import from a playlist</h1>
        <p className="import-sub">
          Pick one you joined or found public. Every song copies over right away.
        </p>
      </div>

      <label className="lib-field">
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <input
          type="text"
          value={searchTerm}
          onChange={(event) => setSearchTerm(event.target.value)}
          placeholder="Search your playlists and public ones..."
        />
      </label>

      <div className="import-panel">
        {isLoading ? (
          <div
            className="flex min-h-[240px] flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground"
            role="status"
            aria-live="polite"
          >
            <LoaderCircle className="size-6 animate-spin text-primary" aria-hidden="true" />
            Finding playlists you can copy from...
          </div>
        ) : hasError ? (
          <div
            className="flex min-h-[240px] flex-col items-center justify-center gap-3 p-6 text-center"
            role="alert"
          >
            <AlertCircle className="size-6 text-destructive" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">Couldn&apos;t load playlists right now.</p>
            <button
              type="button"
              onClick={() => {
                void refetchOwn();
                void refetchPublic();
              }}
              className="lib-btn lib-btn-secondary lib-btn-small"
            >
              Try again
            </button>
          </div>
        ) : visibleCandidates.length === 0 ? (
          <div
            className="flex min-h-[240px] flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground"
            role="status"
          >
            <ListMusic className="size-7 text-icon-muted" aria-hidden="true" />
            <p>
              {normalizedSearch
                ? "No playlists match that search."
                : "No playlists to import from yet."}
            </p>
          </div>
        ) : (
          visibleCandidates.map((candidate) => {
            const selected = selectedId === candidate.id;
            return (
              <button
                type="button"
                key={candidate.id}
                onClick={() => setSelectedId(candidate.id)}
                className={`import-select-row ${selected ? "is-selected" : ""}`}
              >
                <span className="import-radio" aria-hidden="true">
                  {selected ? <span className="import-radio-dot" /> : null}
                </span>
                <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-secondary">
                  <ListMusic className="size-[18px] text-foreground/40" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className="block truncate text-sm font-semibold"
                    style={{ color: candidate.color }}
                  >
                    {candidate.name}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {pluralize(candidate.songCount, "song")} &middot; {candidate.provenance}
                  </span>
                </span>
              </button>
            );
          })
        )}
        {!isLoading && !hasError && hasNextPage ? (
          <div className="add-more-row">
            <button
              type="button"
              onClick={() => void fetchNextPage()}
              disabled={isFetchingNextPage}
              className="lib-btn lib-btn-secondary lib-btn-small"
            >
              {isFetchingNextPage ? "Loading..." : "Load more public playlists"}
            </button>
          </div>
        ) : null}
      </div>

      <div className="import-actions">
        <button
          type="button"
          onClick={handleContinue}
          disabled={selectedId == null}
          className="lib-btn lib-btn-primary lib-btn-large flex-1"
        >
          Continue
        </button>
        <Link href={backPath} className="lib-btn lib-btn-secondary lib-btn-large">
          Back
        </Link>
      </div>
    </main>
  );
}
