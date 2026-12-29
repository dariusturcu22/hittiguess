"use client";

import { ArrowUp } from "lucide-react";

import { LOBBY_PLAYLIST_BUTTON_ID } from "@/components/lobby/lobby-song-picker";
import type { LobbyPlaylistSummary } from "@/lib/lobby-model";
import { playlistColorHex } from "@/lib/playlist-colors";
import { pluralize } from "@/lib/pluralize";

const PICKER_LABEL = "Choose your playlist";

const PILL_CLASSES = "inline-flex h-[46px] max-w-[min(320px,calc(100vw-3rem))] items-center gap-2.5 rounded-full border border-border px-5 text-base font-medium text-muted-foreground md:max-xl:h-12";

function PlaylistSummaryContent({ playlist }: { playlist: LobbyPlaylistSummary }) {
  return (
    <>
      <span aria-hidden="true" className="size-[18px] shrink-0 rounded-[5px]" style={{ backgroundColor: playlist.color ? playlistColorHex(playlist.color) : "var(--primary)" }} />
      <span className="truncate">{playlist.label}</span>
      {playlist.songCount === null ? null : <span className="shrink-0 tabular-nums">{playlist.songCount}</span>}
    </>
  );
}

function songCountDescription(playlist: LobbyPlaylistSummary): string {
  return playlist.songCount === null ? "" : `, ${pluralize(playlist.songCount, "song")}`;
}

/** Everyone but the admin sees the choice and who makes it, with nothing to press. */
export function GuestPlaylist({ playlist, adminName }: { playlist: LobbyPlaylistSummary; adminName: string }) {
  return (
    <>
      <span data-orbit-obstacle="" className={PILL_CLASSES}>
        <PlaylistSummaryContent playlist={playlist} />
      </span>
      <small data-orbit-obstacle="" className="block max-w-[min(320px,calc(100vw-3rem))] truncate text-[13px] leading-4 text-muted-foreground">
        {adminName} picks the playlist<span className="sr-only">{songCountDescription(playlist)}</span>
      </small>
    </>
  );
}

export function AdminPlaylistButton({ playlist, onOpen }: { playlist: LobbyPlaylistSummary; onOpen: () => void }) {
  return (
    <>
      <button
        id={LOBBY_PLAYLIST_BUTTON_ID}
        type="button"
        aria-haspopup="dialog"
        data-orbit-obstacle=""
        onClick={onOpen}
        aria-label={`${playlist.label}${songCountDescription(playlist)}. ${PICKER_LABEL}`}
        className={`${PILL_CLASSES} cursor-pointer transition-colors hover:border-primary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
      >
        <PlaylistSummaryContent playlist={playlist} />
      </button>
      <small data-orbit-obstacle="" aria-hidden="true" className="flex items-center gap-1.5 text-[13px] leading-4 text-muted-foreground">
        <ArrowUp className="size-3.5" />
        {PICKER_LABEL}
      </small>
    </>
  );
}
