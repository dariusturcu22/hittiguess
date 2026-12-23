"use client";

import { Check } from "lucide-react";

import { PlaylistCoverMosaic } from "@/components/playlist-cover-mosaic";
import { playlistTitleColor } from "@/lib/playlist-colors";
import { pluralize } from "@/lib/pluralize";

interface PickablePlaylist {
  id?: number;
  name?: string;
  color?: string;
  songCount?: number;
  previewYoutubeIds?: string[];
}

interface CustomPickerProps {
  playlists: PickablePlaylist[];
  selectedPlaylistIds: number[];
  isLoading?: boolean;
  isLoadFailed?: boolean;
  isSaving: boolean;
  error: string;
  onToggle: (playlistId: number | undefined) => void;
  onConfirm: () => void;
  onBack: () => void;
  onClose: () => void;
}

export function LobbyCustomPicker({ playlists, selectedPlaylistIds, isLoading = false, isLoadFailed = false, isSaving, error, onToggle, onConfirm, onBack, onClose }: CustomPickerProps) {
  const selectedPlaylists = playlists.filter((playlist) => playlist.id !== undefined && selectedPlaylistIds.includes(playlist.id));
  const selectedNames = selectedPlaylists.map((playlist) => playlist.name).join(", ");
  const selectedSongCount = selectedPlaylists.reduce((total, playlist) => total + (playlist.songCount ?? 0), 0);
  return (
    <>
      <button type="button" aria-label="Close playlist selection" onClick={onClose} className="absolute inset-0 z-30 cursor-default bg-background/80" />
      <section aria-label="Custom playlist selection" className="absolute inset-3 z-40 overflow-y-auto rounded-[18px] border-[3px] border-border bg-card p-5 shadow-[6px_6px_0_var(--shadow-color)] sm:inset-6 sm:p-8">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button type="button" onClick={onBack} className="min-h-11 cursor-pointer text-muted-foreground hover:text-card-foreground">Back</button>
            <h2 className="font-display text-lg text-card-foreground">Choose playlists</h2>
          </div>
          <button type="button" onClick={onClose} className="min-h-11 cursor-pointer text-muted-foreground hover:text-card-foreground">Close</button>
        </div>
        <p className="mb-3 text-[13px] text-muted-foreground">
          {selectedPlaylistIds.length === 0 ? "No playlists selected" : `Chosen: ${selectedNames} (${pluralize(selectedSongCount, "song")})`}
        </p>
        {isLoading ? <p role="status" className="mb-3 text-[13px] text-muted-foreground">Loading playlists...</p> : null}
        {isLoadFailed ? <p role="alert" className="mb-3 text-sm text-destructive">Couldn&apos;t load your playlists.</p> : null}
        {!isLoading && !isLoadFailed && playlists.length === 0 ? <p className="mb-3 text-[13px] text-muted-foreground">No playlists yet. Make one in Playlists.</p> : null}
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {playlists.map((playlist) => {
            const isSelected = playlist.id !== undefined && selectedPlaylistIds.includes(playlist.id);
            return (
              <button
                key={playlist.id}
                type="button"
                onClick={() => onToggle(playlist.id)}
                aria-pressed={isSelected}
                className={`relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border-[3px] bg-card text-left shadow-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${isSelected ? "border-primary" : "border-border-strong hover:border-primary/60"}`}
              >
                <PlaylistCoverMosaic previewYoutubeIds={playlist.previewYoutubeIds ?? []} className="w-full rounded-none border-none" />
                {isSelected ? (
                  <span className="absolute right-2 top-2 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                    <Check className="size-3.5" />
                  </span>
                ) : null}
                <div className="flex flex-col gap-1.5 p-4 pb-[18px]">
                  <span className="font-display text-base" style={{ color: playlistTitleColor(playlist.color) }}>{playlist.name}</span>
                  <span className="text-xs text-muted-foreground">{pluralize(playlist.songCount ?? 0, "song")}</span>
                </div>
              </button>
            );
          })}
        </div>
        <div className="mt-6 flex gap-2.5">
          <button type="button" onClick={onConfirm} disabled={selectedPlaylistIds.length === 0 || isSaving} className="min-h-11 cursor-pointer rounded-full bg-primary px-4 font-display text-xs text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60">
            {isSaving ? "Saving" : "Confirm"}
          </button>
          <button type="button" onClick={onClose} className="min-h-11 cursor-pointer rounded-full border-2 border-border px-4 text-xs font-semibold text-card-foreground">Close</button>
        </div>
        {error ? <p role="alert" className="mt-4 text-sm text-destructive">{error}</p> : null}
      </section>
    </>
  );
}
