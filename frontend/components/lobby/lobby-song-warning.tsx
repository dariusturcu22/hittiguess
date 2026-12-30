"use client";

import { TriangleAlert } from "lucide-react";

import type { GroupSongCheck } from "@/hooks/use-group-song-check";
import { pluralize } from "@/lib/pluralize";

interface LobbySongWarningProps {
  songCheck: GroupSongCheck | undefined;
  hasChosenSongs: boolean;
  onChooseSongs: () => void;
}

/** Tells the admin before Start game that the server would refuse the current songs. */
export function LobbySongWarning({ songCheck, hasChosenSongs, onChooseSongs }: LobbySongWarningProps) {
  if (songCheck?.enoughSongs !== false) return null;
  const message = hasChosenSongs
    ? `You could run out of songs. ${pluralize(songCheck.playerCount, "player")} need ${pluralize(songCheck.requiredSongCount, "song")}, and you have ${songCheck.availableSongCount}.`
    : "Choose your songs before you start.";
  return (
    <div className="flex w-full max-w-[520px] shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-2xl border-2 border-warning bg-warning/10 px-3.5 py-1.5 text-[13px] font-semibold leading-snug text-warning-ink">
      <p role="status" className="flex min-w-[min(100%,180px)] flex-1 items-start gap-2">
        <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">{message}</span>
      </p>
      <button
        type="button"
        onClick={onChooseSongs}
        className="min-h-11 cursor-pointer rounded-full px-2 font-bold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {hasChosenSongs ? "Choose more songs" : "Choose songs"}
      </button>
    </div>
  );
}
