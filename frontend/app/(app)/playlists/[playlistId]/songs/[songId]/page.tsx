"use client";

import React, { use } from "react";
import { SongForm } from "./SongForm";
import { SongReadOnlyView } from "./SongReadOnlyView";
import {
  useGetPlaylist,
  useGetSong,
} from "@/hooks/generated/playlist-management/playlist-management";
import { SongDTOVerificationStatus } from "@/hooks/models";

const EDITABLE_VERIFICATION_STATUSES: string[] = [
  SongDTOVerificationStatus.UNVERIFIED,
  SongDTOVerificationStatus.MANUAL_ENTRY,
];

interface PageProps {
  params: Promise<{ playlistId: string; songId: string }>;
}

export default function SongDetailPage({ params }: PageProps) {
  const { playlistId: rawPlaylistId, songId: rawSongId } = use(params);
  const playlistId = parseInt(rawPlaylistId, 10);
  const songId = parseInt(rawSongId, 10);
  const backPath = `/playlists/${playlistId}`;

  const { data: song, isLoading } = useGetSong(playlistId, songId);
  const { data: playlist } = useGetPlaylist(playlistId, { includeSongs: false });

  if (isLoading || !song) {
    return (
      <main className="add-page">
        <p className="add-empty-text">Loading song...</p>
      </main>
    );
  }

  return (
    <main className="add-page">
      {EDITABLE_VERIFICATION_STATUSES.includes(song.verificationStatus) ? (
        <SongForm
          song={song}
          playlistId={playlistId}
          playlistName={playlist?.name}
          backPath={backPath}
        />
      ) : (
        <SongReadOnlyView
          song={song}
          playlistId={playlistId}
          playlistName={playlist?.name}
          backPath={backPath}
        />
      )}
    </main>
  );
}
