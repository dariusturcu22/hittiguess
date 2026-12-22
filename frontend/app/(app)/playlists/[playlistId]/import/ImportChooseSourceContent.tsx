"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight, ListMusic, Video } from "lucide-react";

function SourceOption({
  href,
  icon,
  title,
  description,
  cta,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  cta: string;
}) {
  return (
    <Link href={href} className="import-option">
      <div className="import-option-icon">{icon}</div>
      <div className="import-option-body">
        <div className="import-option-title">{title}</div>
        <div className="import-option-desc">{description}</div>
      </div>
      <span className="import-option-cta">
        {cta}
        <ChevronRight className="size-4" aria-hidden="true" />
      </span>
    </Link>
  );
}

export function ImportChooseSourceContent({ playlistId }: { playlistId: number }) {
  const backPath = `/playlists/${playlistId}`;

  return (
    <main className="import-page">
      <Link href={backPath} className="edit-back-link">
        <span className="edit-back-icon" aria-hidden="true">
          <ChevronLeft className="size-[18px]" />
        </span>
        <span className="sr-only sm:not-sr-only">Back to playlist</span>
      </Link>

      <div className="import-head">
        <h1 className="import-title">Import playlist</h1>
        <p className="import-sub">Where are the songs coming from?</p>
      </div>

      <div className="import-choose">
        <SourceOption
          href={`/playlists/${playlistId}/import/youtube`}
          icon={<Video className="size-6" aria-hidden="true" />}
          title="From YouTube"
          description="Paste a YouTube playlist link to fetch every song in the background."
          cta="Paste YouTube link"
        />
        <SourceOption
          href={`/playlists/${playlistId}/import/from-playlist`}
          icon={<ListMusic className="size-6" aria-hidden="true" />}
          title="From an existing playlist"
          description="Copy every song from a playlist you joined or found public."
          cta="Choose playlist"
        />
      </div>
    </main>
  );
}
