"use client";

import Link from "next/link";
import React from "react";

import { useQueryClient } from "@tanstack/react-query";
import { Check, Search } from "lucide-react";
import { toast } from "sonner";

import { PhantomTrio } from "@/components/phantom-empty-state";
import { PlaylistCoverMosaic } from "@/components/playlist-cover-mosaic";
import { Skeleton } from "@/components/shadcn/skeleton";
import {
  getGetPublicPlaylistsQueryKey,
  useSavePlaylist,
  useUnsavePlaylist,
} from "@/hooks/generated/playlist-management/playlist-management";
import {
  getGetSavedPlaylistsQueryKey,
  useGetSavedPlaylists,
} from "@/hooks/generated/user-management/user-management";
import type { PublicPlaylistSummaryDTO } from "@/hooks/models/publicPlaylistSummaryDTO";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePublicPlaylists } from "@/hooks/use-public-playlists";
import { playlistTitleColor } from "@/lib/playlist-colors";
import { pluralize } from "@/lib/pluralize";

const EXPLORE_TABS = [
  { filter: "ALL", label: "All" },
  { filter: "SAVED", label: "Saved" },
  { filter: "NOT_SAVED", label: "Not saved" },
] as const;

type ExploreFilter = (typeof EXPLORE_TABS)[number]["filter"];

const LOADING_SKELETON_CARD_COUNT = 8;

function PlaylistCard({ playlist, saved }: { playlist: PublicPlaylistSummaryDTO; saved: boolean }) {
  const queryClient = useQueryClient();
  const updateSavedPlaylists = (update: (savedPlaylists: PublicPlaylistSummaryDTO[]) => PublicPlaylistSummaryDTO[]) => {
    queryClient.setQueryData<PublicPlaylistSummaryDTO[]>(getGetSavedPlaylistsQueryKey(), (savedPlaylists) => update(savedPlaylists ?? []));
    void queryClient.invalidateQueries({ queryKey: getGetSavedPlaylistsQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getGetPublicPlaylistsQueryKey() });
  };
  const saveMutation = useSavePlaylist({
    mutation: {
      onSuccess: () => {
        updateSavedPlaylists((savedPlaylists) => [...savedPlaylists, playlist]);
        toast.success("Saved");
      },
      onError: () => toast.error("Couldn't save that playlist. Try again."),
    },
  });
  const unsaveMutation = useUnsavePlaylist({
    mutation: {
      onSuccess: () => updateSavedPlaylists((savedPlaylists) => savedPlaylists.filter((savedPlaylist) => savedPlaylist.id !== playlist.id)),
      onError: () => toast.error("Couldn't remove that playlist. Try again."),
    },
  });
  const toggleMutation = saved ? unsaveMutation : saveMutation;

  return (
    <div className="lib-panel lib-playlist-card">
      <div className="lib-explore-save-cover">
        <Link
          href={`/playlists/${playlist.id}`}
          aria-label={`Open ${playlist.name}`}
          className="lib-cover-link"
        >
          <PlaylistCoverMosaic
            previewYoutubeIds={playlist.previewYoutubeIds ?? []}
            className="lib-card-mosaic"
          />
        </Link>
        <button
          type="button"
          onClick={() => toggleMutation.mutate({ playlistId: playlist.id })}
          disabled={saveMutation.isPending || unsaveMutation.isPending}
          title={saved ? "Remove from saved" : undefined}
          className={`lib-save ${saved ? "is-saved" : ""}`}
        >
          {saved ? <Check className="size-4" aria-hidden="true" /> : null}
          {saved ? "Saved" : saveMutation.isPending ? "Saving..." : "Save"}
        </button>
      </div>
      <div className="lib-playlist-meta">
        <div className="lib-card-name" style={{ color: playlistTitleColor(playlist.color) }}>
          {playlist.name}
        </div>
        <div className="lib-card-meta">
          <span className="lib-muted lib-one-line">
            {pluralize(playlist.songCount ?? 0, "song")} · by {playlist.owner?.username ?? "unknown"}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function ExplorePlaylistsPage() {
  const isMobile = useIsMobile();
  const [searchTerm, setSearchTerm] = React.useState("");
  const [exploreFilter, setExploreFilter] = React.useState<ExploreFilter>("ALL");
  const { data, isLoading, isError, hasNextPage, isFetchingNextPage, fetchNextPage } =
    usePublicPlaylists(searchTerm, exploreFilter);
  const { data: savedPlaylists } = useGetSavedPlaylists();

  const savedIds = new Set((savedPlaylists ?? []).map((savedPlaylist) => savedPlaylist.id));
  const hasSearch = searchTerm.trim().length > 0;
  const visiblePlaylists = data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className={`lib-page ${isMobile ? "lib-page-phone" : ""}`}>
      <header className={`lib-head ${isMobile ? "lib-head-phone" : ""}`}>
        <h1 className="lib-title">Explore</h1>
      </header>

      <div className={`lib-toolbar ${isMobile ? "lib-toolbar-phone" : ""}`}>
        <label className="lib-field lib-search-field">
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search public playlists"
            placeholder={isMobile ? "Name or owner" : "Search by name or owner"}
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
        </label>
        <div className="lib-tabs" role="tablist" aria-label="Explore filters">
          {EXPLORE_TABS.map((tab) => (
            <button
              key={tab.filter}
              type="button"
              role="tab"
              aria-selected={exploreFilter === tab.filter}
              className="lib-tab"
              onClick={() => setExploreFilter(tab.filter)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="lib-grid" data-testid="explore-loading-skeleton">
          {Array.from({ length: LOADING_SKELETON_CARD_COUNT }, (_, index) => (
            <Skeleton key={index} className="aspect-[4/5] rounded-2xl" />
          ))}
        </div>
      ) : isError && !data ? (
        <p className="lib-error" role="alert">
          Couldn&apos;t load playlists.
        </p>
      ) : visiblePlaylists.length === 0 ? (
        <div className="lib-center">
          <PhantomTrio />
          <h2 className="lib-center-title">{hasSearch ? "No matches" : "No public playlists yet"}</h2>
          {hasSearch ? (
            <button
              type="button"
              className="lib-btn lib-btn-secondary lib-btn-large"
              onClick={() => setSearchTerm("")}
            >
              Clear search
            </button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="lib-grid">
            {visiblePlaylists.map((playlist) => (
              <PlaylistCard key={playlist.id} playlist={playlist} saved={savedIds.has(playlist.id)} />
            ))}
          </div>
          {hasNextPage ? (
            <button
              type="button"
              onClick={() => void fetchNextPage()}
              disabled={isFetchingNextPage}
              className="lib-btn lib-btn-secondary lib-load-more"
            >
              {isFetchingNextPage ? "Loading..." : "Load more"}
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}
