"use client";

import React from "react";
import Link from "next/link";
import { keepPreviousData } from "@tanstack/react-query";

import { useSearchCatalog } from "@/hooks/generated/admin-song-catalog/admin-song-catalog";
import type { AdminCatalogSongDTO } from "@/hooks/models/adminCatalogSongDTO";
import { Checkbox } from "@/components/shadcn/checkbox";
import { Skeleton } from "@/components/shadcn/skeleton";

import {
  pageClass,
  scrollingTableCardClass,
} from "../backfill-queue/pipeline-ui";
import { ProposalBulkActions } from "./proposal-bulk-actions";
import { SongDetailDrawer } from "./song-detail-drawer";
import {
  addedByLabel,
  CATALOG_COLUMNS,
  CATALOG_PAGE_SIZE,
  catalogColumnClassName,
  type CatalogStatus,
  effectiveSearchText,
  FIRST_PAGE,
  formatCatalogDate,
  formatCount,
  pipelineLabel,
  presentStatus,
  SEARCH_DEBOUNCE_MILLISECONDS,
  SEARCH_HINT,
  showingRangeText,
  STATUS_FILTERS,
} from "./song-catalog-presentation";

const SKELETON_ROW_COUNT = 8;

const SELECTABLE_ROW_CLASSES = "flex w-full min-w-0 flex-1 items-center gap-[14px] pr-5 py-2.5 text-left @max-4xl:gap-2.5 @max-4xl:pr-4 max-md:flex-wrap max-md:items-start max-md:gap-x-3 max-md:gap-y-1.5 max-md:py-3";

const ROW_CLASSES = "flex w-full items-center gap-[14px] px-5 py-2.5 border-b-2 border-background last:border-b-0 text-left @max-4xl:gap-2.5 @max-4xl:px-4 max-md:flex-wrap max-md:items-start max-md:gap-x-3 max-md:gap-y-1.5 max-md:py-3";

function StatusPill({ status }: { status: AdminCatalogSongDTO["status"] }) {
  const { label, pillClassName } = presentStatus(status);
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 font-display text-[9px] leading-none ${pillClassName}`}
    >
      {label}
    </span>
  );
}

function SearchIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      className="shrink-0 text-icon-muted"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <line x1="21" y1="21" x2="16.5" y2="16.5" />
    </svg>
  );
}

function CatalogRowCells({ song }: { song: AdminCatalogSongDTO }) {
  const hasTitle = Boolean(song.title);
  return (
    <>
      <span className={`${catalogColumnClassName("title")} max-md:w-full max-md:flex-none`}>
        {hasTitle ? (
          <span className="block truncate text-[13px] font-semibold text-card-foreground" title={song.title}>
            {song.title}
          </span>
        ) : (
          <>
            <span className="block truncate text-[13px] text-card-foreground">yt: {song.youtubeId}</span>
            <span className="mt-0.5 block text-[11px] text-icon-muted">title not resolved yet</span>
          </>
        )}
      </span>
      <span
        className={`${catalogColumnClassName("artist")} truncate text-[13px] text-muted-foreground max-md:w-full max-md:flex-none`}
        title={song.artists.join(", ") || undefined}
      >
        {song.artists.length > 0 ? song.artists.join(", ") : "unknown"}
      </span>
      <span className={`${catalogColumnClassName("year")} text-[13px] text-card-foreground tabular-nums max-md:w-auto max-md:shrink-0`}>
        {song.releaseYear ?? <span className="text-icon-muted">pending</span>}
      </span>
      <span className={`${catalogColumnClassName("proposedYear")} text-[13px] text-card-foreground tabular-nums max-md:w-auto max-md:shrink-0 ${song.proposedReleaseYear == null ? "max-md:hidden" : ""}`}>
        {song.proposedReleaseYear != null ? (
          <span className="font-semibold text-accent">{song.proposedReleaseYear}</span>
        ) : null}
      </span>
      <span className={`${catalogColumnClassName("status")} max-md:w-auto max-md:shrink-0`}>
        <StatusPill status={song.status} />
      </span>
      <span className={`${catalogColumnClassName("pipeline")} text-xs text-muted-foreground`}>
        {pipelineLabel(song.pipeline)}
      </span>
      <span className={`${catalogColumnClassName("added")} text-xs text-muted-foreground tabular-nums max-md:w-auto max-md:shrink-0`}>
        {formatCatalogDate(song.createdAt)}
      </span>
      <span className={`${catalogColumnClassName("addedBy")} truncate text-xs text-muted-foreground`}>
        {addedByLabel(song.addedBy, song.addedByKind)}
      </span>
    </>
  );
}

function CatalogRow({
  song,
  selected,
  onSelect,
  checked,
  onCheckedChange,
}: {
  song: AdminCatalogSongDTO;
  selected: boolean;
  onSelect: (songId: number) => void;
  checked?: boolean;
  onCheckedChange?: (songId: number, checked: boolean) => void;
}) {
  const songId = song.songId;
  if (songId == null) {
    return (
      <div className={ROW_CLASSES} data-testid="catalog-row">
        <CatalogRowCells song={song} />
      </div>
    );
  }
  if (onCheckedChange) {
    const rowLabel = song.title ?? song.youtubeId;
    return (
      <div
        data-testid="catalog-row"
        className={`flex items-center gap-[14px] border-b-2 border-background pl-5 last:border-b-0 @max-4xl:gap-2.5 @max-4xl:pl-4 ${selected ? "bg-accent/10" : "hover:bg-accent/5"}`}
      >
        <Checkbox
          checked={checked === true}
          onCheckedChange={(nextChecked) => onCheckedChange(songId, nextChecked === true)}
          aria-label={`Select ${rowLabel}`}
        />
        <button
          type="button"
          onClick={() => onSelect(songId)}
          aria-pressed={selected}
          className={SELECTABLE_ROW_CLASSES}
        >
          <CatalogRowCells song={song} />
        </button>
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onSelect(songId)}
      aria-pressed={selected}
      data-testid="catalog-row"
      className={`${ROW_CLASSES} hover:bg-accent/5 ${selected ? "bg-accent/10" : ""}`}
    >
      <CatalogRowCells song={song} />
    </button>
  );
}

export default function SongCatalogPage() {
  const [typedSearch, setTypedSearch] = React.useState("");
  const [appliedSearch, setAppliedSearch] = React.useState<string | undefined>(undefined);
  const [statusFilter, setStatusFilter] = React.useState<CatalogStatus | null>(null);
  const [proposedFilter, setProposedFilter] = React.useState<boolean | undefined>(undefined);
  const [page, setPage] = React.useState(FIRST_PAGE);
  const [selectedSongId, setSelectedSongId] = React.useState<number | null>(null);
  const [checkedSongIds, setCheckedSongIds] = React.useState<ReadonlySet<number>>(new Set());

  React.useEffect(() => {
    const debounceTimer = window.setTimeout(() => {
      const nextSearch = effectiveSearchText(typedSearch);
      if (nextSearch !== appliedSearch) {
        setAppliedSearch(nextSearch);
        setPage(FIRST_PAGE);
        setCheckedSongIds(new Set());
      }
    }, SEARCH_DEBOUNCE_MILLISECONDS);
    return () => window.clearTimeout(debounceTimer);
  }, [typedSearch, appliedSearch]);

  const { data: catalogPage, isLoading, isError, refetch } = useSearchCatalog(
    {
      query: appliedSearch,
      status: statusFilter ?? undefined,
      proposedYear: proposedFilter,
      page,
      size: CATALOG_PAGE_SIZE,
    },
    { query: { placeholderData: keepPreviousData } },
  );

  const closeDrawer = React.useCallback(() => setSelectedSongId(null), []);

  const items = catalogPage?.items ?? [];
  const totalElements = catalogPage?.totalElements ?? 0;
  const totalPages = catalogPage?.totalPages ?? 0;
  const shownPage = catalogPage?.page ?? page;
  const bulkSelectionEnabled = proposedFilter === true;
  const selectableSongIds = items.flatMap((song) =>
    song.songId != null && song.proposedReleaseYear != null ? [song.songId] : [],
  );
  const checkedOnPage = selectableSongIds.filter((songId) => checkedSongIds.has(songId));
  const allOnPageChecked =
    selectableSongIds.length > 0 && checkedOnPage.length === selectableSongIds.length;

  function changePage(update: (currentPage: number) => number) {
    setPage(update);
    setCheckedSongIds(new Set());
  }

  function toggleSongChecked(songId: number, checked: boolean) {
    setCheckedSongIds((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(songId);
      } else {
        next.delete(songId);
      }
      return next;
    });
  }

  function toggleAllOnPage(checked: boolean) {
    setCheckedSongIds(checked ? new Set(selectableSongIds) : new Set());
  }

  function selectFilter(filter: (typeof STATUS_FILTERS)[number]) {
    setStatusFilter(filter.status);
    setProposedFilter(filter.proposedYear);
    setPage(FIRST_PAGE);
    setCheckedSongIds(new Set());
  }

  return (
    <div className="relative flex h-full min-w-0 flex-1">
    <div className={`${pageClass} box-border`}>
      <div className="mb-5 flex shrink-0 flex-wrap items-start justify-between gap-4">
        <div>
        <div className="mb-1 flex items-center gap-2.5">
          <h1 className="font-display text-[30px] text-accent [text-shadow:3px_3px_0_var(--text-shadow-on-page)]">
            Song catalog
          </h1>
          <span className="inline-flex rounded-full bg-destructive/15 px-[11px] py-[5px] font-display text-[10px] text-destructive-ink">
            ADMIN
          </span>
        </div>
        </div>
        <Link
          href="/admin/songs/recheck"
          className="rounded-full bg-primary px-[18px] py-2.5 font-display text-[11px] text-primary-foreground shadow-sm"
        >
          Recheck songs
        </Link>
      </div>

      <div className="mb-3.5 flex shrink-0 flex-wrap items-center gap-x-3.5 gap-y-2">
        <label className="box-border flex w-full max-w-[460px] items-center focus-within:border-accent gap-2.5 rounded-md border-2 border-secondary bg-background px-4 py-3">
          <SearchIcon />
          <input
            type="search"
            value={typedSearch}
            onChange={(event) => setTypedSearch(event.target.value)}
            placeholder="Search title or artist"
            aria-label="Search title or artist"
            className="min-w-0 flex-1 bg-transparent text-sm text-card-foreground outline-none placeholder:text-icon-muted"
          />
        </label>
        <span className="text-[11px] text-icon-muted">{SEARCH_HINT}</span>
      </div>

      <div className="mb-3.5 flex shrink-0 flex-wrap gap-2" role="group" aria-label="Filter by status">
        {STATUS_FILTERS.map((filter) => {
          const isActive =
            filter.proposedYear != null
              ? Boolean(proposedFilter)
              : statusFilter === filter.status && !proposedFilter;
          const count = catalogPage?.counts?.[filter.countKey];
          return (
            <button
              key={filter.label}
              type="button"
              aria-pressed={isActive}
              onClick={() => selectFilter(filter)}
              className={`whitespace-nowrap rounded-full border-2 px-3.5 py-[7px] text-xs font-semibold tabular-nums ${
                isActive
                  ? "border-accent bg-accent/12 text-accent dark:bg-accent/16"
                  : "border-secondary bg-card text-muted-foreground dark:border-transparent"
              }`}
            >
              {filter.label}
              {count != null ? ` ${formatCount(count)}` : ""}
            </button>
          );
        })}
      </div>

      {bulkSelectionEnabled ? (
        <ProposalBulkActions
          selectedSongIds={checkedOnPage}
          onDone={() => setCheckedSongIds(new Set())}
        />
      ) : null}

      <div className={`${scrollingTableCardClass} rounded-[16px] border-[3px] border-border-strong bg-card shadow-lg box-border`}>
        <div
          className={`shrink-0 items-center gap-[14px] border-b-2 border-background px-5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.5px] text-icon-muted @max-4xl:gap-2.5 @max-4xl:px-4 ${
            bulkSelectionEnabled ? "flex" : "hidden md:flex"
          }`}
        >
          {bulkSelectionEnabled ? (
            <Checkbox
              checked={allOnPageChecked}
              disabled={selectableSongIds.length === 0}
              onCheckedChange={(nextChecked) => toggleAllOnPage(nextChecked === true)}
              aria-label="Select all songs on this page"
            />
          ) : null}
          {CATALOG_COLUMNS.map((column) => (
            <span key={column.key} className={`${catalogColumnClassName(column.key)} max-md:hidden`}>
              {column.label}
            </span>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin-visible contain-size max-md:contain-none max-md:overflow-visible">
          {isLoading ? (
            <div data-testid="song-catalog-skeleton" className="flex flex-col gap-2 px-5 py-3">
              {Array.from({ length: SKELETON_ROW_COUNT }, (_unused, rowIndex) => (
                <Skeleton key={rowIndex} className="h-6 w-full rounded-md" />
              ))}
            </div>
          ) : isError ? (
            <div className="flex flex-col items-center gap-3 px-5 py-10 text-center">
              <p className="text-[13px] text-destructive">Couldn&apos;t load the song catalog.</p>
              <button
                type="button"
                onClick={() => void refetch()}
                className="rounded-full bg-secondary px-3 py-1.5 font-display text-[9px] text-secondary-foreground"
              >
                Retry
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="px-5 py-10 text-center text-[13px] text-muted-foreground">No songs match</div>
          ) : (
            items.map((song) => (
              <CatalogRow
                key={song.id}
                song={song}
                selected={song.songId != null && song.songId === selectedSongId}
                onSelect={setSelectedSongId}
                checked={song.songId != null && checkedSongIds.has(song.songId)}
                onCheckedChange={bulkSelectionEnabled ? toggleSongChecked : undefined}
              />
            ))
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t-2 border-background px-5 py-2.5 text-[11px] text-icon-muted">
          <span className="tabular-nums">{showingRangeText(shownPage, items.length, totalElements)}</span>
          <span className="flex gap-2.5">
            <button
              type="button"
              onClick={() => changePage((currentPage) => Math.max(FIRST_PAGE, currentPage - 1))}
              disabled={page <= FIRST_PAGE}
              className="rounded-full bg-secondary px-3 py-1.5 font-display text-[9px] text-secondary-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => changePage((currentPage) => currentPage + 1)}
              disabled={page + 1 >= totalPages}
              className="rounded-full bg-secondary px-3 py-1.5 font-display text-[9px] text-secondary-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
            </button>
          </span>
        </div>
      </div>

    </div>
      {selectedSongId != null ? <SongDetailDrawer songId={selectedSongId} onClose={closeDrawer} /> : null}
    </div>
  );
}
