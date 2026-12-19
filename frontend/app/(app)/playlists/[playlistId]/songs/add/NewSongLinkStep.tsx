"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, Loader2, Search } from "lucide-react";

const YOUTUBE_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;
const FETCH_STAGE_ROTATE_MILLISECONDS = 4000;

// Rotates through pipeline stages while the fetch runs because the endpoint does not stream progress.
const FETCH_STAGES = [
  "Reading the video title and channel",
  "Consulting MusicBrainz",
  "Consulting Discogs",
  "Consulting Wikidata",
  "Reconciling the release year",
] as const;

function extractYoutubeId(input: string): string | null {
  const trimmed = input.trim();

  if (YOUTUBE_ID_PATTERN.test(trimmed)) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed);
    let candidate: string | null = null;
    if (url.searchParams.get("v")) {
      candidate = url.searchParams.get("v");
    } else if (url.hostname === "youtu.be") {
      candidate = url.pathname.slice(1).split("?")[0];
    } else if (url.pathname.startsWith("/embed/")) {
      candidate = url.pathname.split("/embed/")[1].split("?")[0];
    }
    return candidate && YOUTUBE_ID_PATTERN.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

// Mounted only while a fetch runs, so every fetch starts at the first stage.
function FetchStageProgress() {
  const [fetchStageIndex, setFetchStageIndex] = useState(0);

  useEffect(() => {
    const stageTimer = window.setInterval(() => {
      setFetchStageIndex((currentIndex) => (currentIndex + 1) % FETCH_STAGES.length);
    }, FETCH_STAGE_ROTATE_MILLISECONDS);
    return () => window.clearInterval(stageTimer);
  }, []);

  return (
    <div className="song-progress-card" aria-live="polite">
      <div className="flex items-center gap-3 text-sm font-semibold text-card-foreground">
        <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
        <span>{FETCH_STAGES[fetchStageIndex]}...</span>
      </div>
      <div className="song-progress-bars" aria-hidden="true">
        {FETCH_STAGES.map((stage, stageIndex) => (
          <span
            key={stage}
            className={`song-progress-bar ${stageIndex <= fetchStageIndex ? "is-active" : ""}`}
          />
        ))}
      </div>
    </div>
  );
}

interface NewSongLinkStepProps {
  onFetch: (youtubeId: string) => void;
  isFetching: boolean;
  onBackToSearch: () => void;
  fetchError: string;
}

export function NewSongLinkStep({
  onFetch,
  isFetching,
  onBackToSearch,
  fetchError,
}: NewSongLinkStepProps) {
  const [input, setInput] = useState("");
  const [error, setError] = useState("");

  const handleFetch = () => {
    const youtubeId = extractYoutubeId(input);
    if (!youtubeId) {
      setError(
        "Couldn't extract a YouTube ID from that link. Try a full URL or just the video ID.",
      );
      return;
    }
    setError("");
    onFetch(youtubeId);
  };

  return (
    <div className="song-stage-wrap">
      <button type="button" onClick={onBackToSearch} className="edit-back-link">
        <ChevronLeft className="size-[18px]" aria-hidden="true" />
        <span>Add songs</span>
      </button>

      <div className="song-stage">
        <div className="song-card-slot">
          <div className="song-card-preview is-blank" aria-hidden="true">
            <span>Artist</span>
            <strong>?</strong>
            <em>Title</em>
          </div>
        </div>

        <div className="song-side">
          <span className="song-step-tag">Step 1 of 2</span>
          <h1 className="song-hero">Add a new song</h1>
          <p className="song-note">
            Paste a YouTube link. We&apos;ll pull the title, artist, and release year automatically.
          </p>

          <div className="song-field">
            <label htmlFor="youtube-link" className="song-label">
              YouTube link
            </label>
            <input
              id="youtube-link"
              type="text"
              autoFocus
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                setError("");
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  handleFetch();
                }
              }}
              placeholder="https://youtu.be/..."
              className="song-input"
            />
            {error || fetchError ? (
              <p role="alert" className="edit-error">
                {error || fetchError}
              </p>
            ) : null}
          </div>

          <button
            type="button"
            className="lib-btn lib-btn-primary lib-btn-large w-full"
            onClick={handleFetch}
            disabled={isFetching}
          >
            {isFetching ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="size-4" aria-hidden="true" />
            )}
            {isFetching ? "Fetching..." : "Fetch details"}
          </button>

          {isFetching ? <FetchStageProgress /> : null}
        </div>
      </div>
    </div>
  );
}
