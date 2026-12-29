"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, ChevronLeft, Music, Plus, Search, X } from "lucide-react";

import { useIsMobile } from "@/hooks/use-mobile";
import { SongDTO } from "@/hooks/models";
import { pluralize } from "@/lib/pluralize";
import { formatReleaseYear } from "@/lib/release-year";
import { useSearchSongs } from "@/hooks/generated/song-search/song-search";
import { useRecommendedSongs } from "@/hooks/use-recommended-songs";
import {
  useDebouncedValue,
  SEARCH_DEBOUNCE_MILLISECONDS,
} from "@/hooks/use-debounced-value";

const MIN_QUERY_LENGTH = 2;
const RECOMMENDATION_PAGE_SIZE = 20;
const TILE_COLORS = [
  "var(--accent)",
  "var(--primary)",
  "var(--pink)",
  "var(--green)",
  "var(--blue)",
  "var(--warning)",
  "var(--teal)",
  "var(--destructive)",
];

function tileColorFor(song: SongDTO, index: number): string {
  if (song.color) {
    return song.color.startsWith("#") ? song.color : `#${song.color}`;
  }
  return TILE_COLORS[index % TILE_COLORS.length];
}

function SongResultRow({
  song,
  index,
  isQueued,
  onToggleQueued,
}: {
  song: SongDTO;
  index: number;
  isQueued: boolean;
  onToggleQueued: (song: SongDTO) => void;
}) {
  const actionLabel = isQueued ? "Remove from queue" : "Add to queue";
  return (
    <div className="add-result">
      <span className="add-tile" style={{ backgroundColor: tileColorFor(song, index) }} aria-hidden="true">
        <Music className="size-5" aria-hidden="true" />
      </span>
      <div className="add-result-main">
        <strong className="add-result-title">{song.title}</strong>
        <span className="add-result-artist">
          {song.artists.map((artist) => artist.name).join(", ")}
        </span>
      </div>
      <span className="add-result-year">{formatReleaseYear(song.releaseYear)}</span>
      <button
        type="button"
        onClick={() => onToggleQueued(song)}
        title={actionLabel}
        aria-label={actionLabel}
        className={`add-toggle ${isQueued ? "is-queued" : ""}`}
      >
        {isQueued ? <Check className="size-5" aria-hidden="true" /> : <Plus className="size-5" aria-hidden="true" />}
      </button>
    </div>
  );
}

interface SongSearchStepProps {
  backPath: string;
  queue: SongDTO[];
  onToggleQueued: (song: SongDTO) => void;
  onSubmitQueue: () => void;
  isSubmitting: boolean;
  onStartNewSong: () => void;
}

export function SongSearchStep({
  backPath,
  queue,
  onToggleQueued,
  onSubmitQueue,
  isSubmitting,
  onStartNewSong,
}: SongSearchStepProps) {
  const isMobile = useIsMobile();
  const [query, setQuery] = useState("");
  const trimmedQuery = query.trim();
  const debouncedQuery = useDebouncedValue(
    trimmedQuery,
    SEARCH_DEBOUNCE_MILLISECONDS,
  );
  const isQueryLongEnough = trimmedQuery.length >= MIN_QUERY_LENGTH;
  const isDebouncingSearch = trimmedQuery !== debouncedQuery;

  const { data: results, isLoading, isError: isSearchError } = useSearchSongs(
    { query: debouncedQuery },
    { query: { enabled: debouncedQuery.length >= MIN_QUERY_LENGTH } },
  );
  const {
    data: recommendedPages,
    isLoading: isLoadingRecommendations,
    isError: hasRecommendationError,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useRecommendedSongs(RECOMMENDATION_PAGE_SIZE);
  const recommendedSongs = (recommendedPages?.pages ?? []).flatMap((page) => page.songs ?? []);

  const queuedIds = new Set(queue.map((song) => song.id));
  const submitLabel = isSubmitting
    ? "Adding..."
    : `Add ${pluralize(queue.length, "song")} to playlist`;

  return (
    <>
      {isMobile ? (
        <div className="add-head-row">
          <Link href={backPath} className="edit-back-icon" aria-label="Back to playlist">
            <ChevronLeft className="size-5" aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <Link href={backPath} className="edit-back-link">
          <ChevronLeft className="size-[18px]" aria-hidden="true" />
          <span>Back to playlist</span>
        </Link>
      )}

      <header className="add-head">
        <h1 className="add-title">Add songs</h1>
        <button type="button" className="lib-btn lib-btn-secondary" onClick={onStartNewSong}>
          <Plus className="size-4" aria-hidden="true" />
          Add a new song
        </button>
      </header>

      <div className="add-grid">
        <div className="add-search-col">
          <label className="lib-field add-search-field">
            <Search className="size-4 shrink-0" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search by title or artist"
              placeholder="Search by title or artist..."
            />
          </label>

          <span className="add-section-label">
            {isQueryLongEnough
              ? isLoading || isDebouncingSearch
                ? "Searching..."
                : isSearchError
                  ? "Results"
                  : pluralize(results?.length ?? 0, "result")
              : "Suggested"}
          </span>

          <div className="lib-list">
            {!isQueryLongEnough && hasRecommendationError && recommendedSongs.length === 0 ? (
              <p role="alert" className="edit-error">
                Couldn&apos;t load suggestions. Search by title or artist instead.
              </p>
            ) : null}
            {!isQueryLongEnough && !hasRecommendationError && recommendedSongs.length === 0 && !isLoadingRecommendations ? (
              <p className="add-empty-text">
                No recommendations yet. Newly verified songs show up here.
              </p>
            ) : null}
            {!isQueryLongEnough
              ? recommendedSongs.map((song, index) => (
                  <SongResultRow
                    key={song.id}
                    song={song}
                    index={index}
                    isQueued={queuedIds.has(song.id)}
                    onToggleQueued={onToggleQueued}
                  />
                ))
              : null}
            {!isQueryLongEnough && hasNextPage ? (
              <div className="add-more-row">
                <button
                  type="button"
                  className="lib-btn lib-btn-secondary lib-btn-small"
                  onClick={() => fetchNextPage()}
                  disabled={isFetchingNextPage}
                >
                  {isFetchingNextPage ? "Fetching..." : "Fetch more recommendations"}
                </button>
              </div>
            ) : null}
            {isQueryLongEnough && !isDebouncingSearch && isSearchError ? (
              <p role="alert" className="edit-error">
                Couldn&apos;t search right now. Change the search to try again.
              </p>
            ) : null}
            {isQueryLongEnough && !isLoading && !isDebouncingSearch && results?.length === 0 ? (
              <p className="add-empty-text">
                No matches. Try &quot;Add a new song&quot; instead.
              </p>
            ) : null}
            {isQueryLongEnough && !isDebouncingSearch
              ? results?.map((song, index) => (
                  <SongResultRow
                    key={song.id}
                    song={song}
                    index={index}
                    isQueued={queuedIds.has(song.id)}
                    onToggleQueued={onToggleQueued}
                  />
                ))
              : null}
          </div>
        </div>

        <aside className="add-queue-col" aria-label="Songs to add">
          <section className="add-queue-panel">
            <h2 className="add-queue-title">To add ({queue.length})</h2>
            <div className="add-queue-list">
              {queue.length === 0 ? (
                <p className="add-empty-text">
                  Nothing queued yet. Add songs from the search results.
                </p>
              ) : (
                queue.map((song, index) => (
                  <div key={song.id} className="add-queue-row">
                    <span
                      className="add-tile"
                      style={{ backgroundColor: tileColorFor(song, index) }}
                      aria-hidden="true"
                    >
                      <Music className="size-4" aria-hidden="true" />
                    </span>
                    <div className="add-result-main">
                      <strong className="add-result-title">{song.title}</strong>
                      <span className="add-result-artist">
                        {song.artists.map((artist) => artist.name).join(", ")}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleQueued(song)}
                      aria-label={`Remove ${song.title} from queue`}
                      title="Remove from queue"
                      className="add-remove-btn"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                ))
              )}
            </div>
            <button
              type="button"
              className="lib-btn lib-btn-primary lib-btn-large w-full"
              disabled={queue.length === 0 || isSubmitting}
              onClick={onSubmitQueue}
            >
              {submitLabel}
            </button>
          </section>
        </aside>
      </div>
    </>
  );
}
