"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  ChevronLeft,
  ExternalLink,
  Flag,
  ShieldCheck,
  Trash2,
} from "lucide-react";

import { ModalSurface } from "@/components/modal-surface";
import { SongDTO } from "@/hooks/models";
import {
  getGetPlaylistQueryKey,
  getGetSongQueryKey,
  useDeleteSong,
} from "@/hooks/generated/playlist-management/playlist-management";
import {
  useSubmitConfirmation,
  useSubmitReport,
} from "@/hooks/generated/community-song-reports/community-song-reports";
import { songYearMark } from "@/lib/song-attention";
import { formatReleaseYear } from "@/lib/release-year";

const REPORT_MESSAGE_MIN_LENGTH = 10;
const REPORT_YEAR_MIN = 1000;
const DEFAULT_PREVIEW_COLOR = "#8B5CF6";
const LUMINANCE_THRESHOLD_FOR_DARK_TEXT = 150;
const DARK_TEXT_COLOR = "#1e1e2e";
const LIGHT_TEXT_COLOR = "#ffffff";
const HEX_RADIX = 16;
const HEX_LENGTH = 6;
const RED_WEIGHT = 0.299;
const GREEN_WEIGHT = 0.587;
const BLUE_WEIGHT = 0.114;

function readableTextColorFor(hexColor: string): string {
  const hex = hexColor.replace("#", "");
  if (hex.length !== HEX_LENGTH) {
    return LIGHT_TEXT_COLOR;
  }
  const red = parseInt(hex.slice(0, 2), HEX_RADIX);
  const green = parseInt(hex.slice(2, 4), HEX_RADIX);
  const blue = parseInt(hex.slice(4, 6), HEX_RADIX);
  const luminance = RED_WEIGHT * red + GREEN_WEIGHT * green + BLUE_WEIGHT * blue;
  return luminance > LUMINANCE_THRESHOLD_FOR_DARK_TEXT ? DARK_TEXT_COLOR : LIGHT_TEXT_COLOR;
}

export function validateReportFields(message: string, yearInput: string): string | null {
  if (message.trim().length < REPORT_MESSAGE_MIN_LENGTH) {
    return `Describe what's wrong in a little more detail (at least ${REPORT_MESSAGE_MIN_LENGTH} characters).`;
  }
  if (yearInput) {
    const parsedYear = parseInt(yearInput, 10);
    if (
      Number.isNaN(parsedYear) ||
      parsedYear < REPORT_YEAR_MIN ||
      parsedYear > new Date().getFullYear()
    ) {
      return "Enter a plausible year for the correction.";
    }
  }
  return null;
}

interface SongReadOnlyViewProps {
  song: SongDTO;
  playlistId: number;
  playlistName?: string;
  backPath: string;
}

export function SongReadOnlyView({
  song,
  playlistId,
  playlistName,
  backPath,
}: SongReadOnlyViewProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { mutate: removeSong, isPending: isRemoving } = useDeleteSong();
  const { mutate: confirmSong, isPending: isConfirming } = useSubmitConfirmation();
  const { mutate: submitReport, isPending: isReporting } = useSubmitReport();

  const [reportOpen, setReportOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [reportMessage, setReportMessage] = useState("");
  const [reportYear, setReportYear] = useState("");
  const [reportSources, setReportSources] = useState("");
  const [reportError, setReportError] = useState("");

  const artistNames = song.artists.map((artist) => artist.name).join(", ");
  const yearMark = songYearMark(song);
  const isNeedsReview = yearMark === "needs-review";
  const rawColor = song.color ? song.color.replace("#", "") : "";
  const fillColor = rawColor.length === HEX_LENGTH ? `#${rawColor}` : DEFAULT_PREVIEW_COLOR;
  const cardTextColor = readableTextColorFor(fillColor);
  const backLabel = playlistName || "Back to playlist";

  const invalidateSong = () => {
    queryClient.invalidateQueries({
      queryKey: getGetSongQueryKey(playlistId, song.id),
    });
    queryClient.invalidateQueries({
      queryKey: getGetPlaylistQueryKey(playlistId),
    });
  };

  const handleRemove = () => {
    removeSong(
      { playlistId, songId: song.id },
      {
        onSuccess: () => {
          setRemoveOpen(false);
          queryClient.invalidateQueries({
            queryKey: getGetPlaylistQueryKey(playlistId),
          });
          router.push(backPath);
        },
      },
    );
  };

  const handleConfirm = () => {
    confirmSong(
      { songId: song.id },
      {
        onSuccess: () => {
          invalidateSong();
          toast.success("Thanks, this song's details are now confirmed.");
        },
        onError: () => {
          toast.error("Couldn't submit the confirmation. Try again.");
        },
      },
    );
  };

  const handleSubmitReport = () => {
    setReportError("");
    const validationError = validateReportFields(reportMessage, reportYear);
    if (validationError) {
      setReportError(validationError);
      return;
    }
    const parsedYear = reportYear ? parseInt(reportYear, 10) : undefined;

    submitReport(
      {
        songId: song.id,
        data: {
          message: reportMessage.trim(),
          suggestedCorrectYear: parsedYear,
          sources: reportSources.trim() || undefined,
        },
      },
      {
        onSuccess: () => {
          setReportOpen(false);
          setReportMessage("");
          setReportYear("");
          setReportSources("");
          toast.success("Report submitted. Thanks for the flag.");
        },
        onError: () => {
          setReportError("Couldn't submit the report. Try again.");
        },
      },
    );
  };

  return (
    <div className="song-stage-wrap">
      <Link href={backPath} className="edit-back-link">
        <span className="edit-back-icon" aria-hidden="true">
          <ChevronLeft className="size-[18px]" />
        </span>
        <span className="sr-only sm:not-sr-only">{backLabel}</span>
      </Link>

      <div className="song-stage">
        <div className="song-card-slot">
          <div
            className="song-card-preview"
            style={{ backgroundColor: fillColor, color: cardTextColor }}
            aria-label="Song card preview"
          >
            <span>{artistNames || "Artist"}</span>
            <strong>{song.releaseYear || "?"}</strong>
            <em>{song.title || "Title"}</em>
          </div>
        </div>

        <div className="song-side">
          {isNeedsReview && (
            <span className="song-state-tag is-warn">
              <AlertTriangle className="size-4" aria-hidden="true" />
              Needs review
            </span>
          )}
          {yearMark === "unconfirmed" && <span className="song-state-tag is-quiet">Year not confirmed</span>}

          <h1 className="song-hero">{song.title}</h1>
          <p className="song-note">
            {artistNames}
            {` (${formatReleaseYear(song.releaseYear)})`}
          </p>

          <a
            href={`https://www.youtube.com/watch?v=${song.youtubeId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="lib-btn lib-btn-primary lib-btn-large w-full"
          >
            <ExternalLink className="size-4" aria-hidden="true" />
            Open on YouTube
          </a>

          {isNeedsReview && (
            <>
              <p className="song-note">
                Sources disagreed on this song, so it is not locked yet. Confirm it if it looks right, or report it if something is wrong.
              </p>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={isConfirming}
                className="lib-btn lib-btn-secondary lib-btn-large w-full"
              >
                <ShieldCheck className="size-4" aria-hidden="true" />
                {isConfirming ? "Confirming..." : "Is this correct?"}
              </button>
            </>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                setReportError("");
                setReportOpen(true);
              }}
              className="lib-btn lib-btn-secondary flex-1"
            >
              <Flag className="size-4" aria-hidden="true" />
              Report
            </button>
            <button
              type="button"
              onClick={() => setRemoveOpen(true)}
              disabled={isRemoving}
              className="lib-btn lib-btn-danger flex-1"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Remove from playlist
            </button>
          </div>

          <div className="h-px w-full bg-border" />

          <p className="song-note">
            {song.addedBy
              ? `Added by ${song.addedBy.username}`
              : "Added by a deleted account"}
          </p>
        </div>
      </div>

      <ModalSurface
        open={reportOpen}
        onOpenChange={setReportOpen}
        title="Report this song"
        showCloseOnPhone
        footer={
          <>
            <button
              type="button"
              className="lib-btn lib-btn-primary"
              onClick={handleSubmitReport}
              disabled={isReporting}
            >
              {isReporting ? "Submitting..." : "Submit report"}
            </button>
            <button
              type="button"
              className="lib-btn lib-btn-secondary"
              onClick={() => setReportOpen(false)}
            >
              Cancel
            </button>
          </>
        }
      >
        <p className="lib-dialog-text">
          Flag &quot;{song.title}&quot; if its details look wrong. An admin reviews every report.
        </p>
        <div className="flex flex-col gap-3">
          <div className="song-field">
            <label htmlFor="reportMessage" className="song-label">
              What&apos;s wrong
            </label>
            <input
              id="reportMessage"
              type="text"
              value={reportMessage}
              onChange={(event) => setReportMessage(event.target.value)}
              placeholder="The release year looks off"
              className="song-input"
            />
          </div>
          <div className="song-field">
            <label htmlFor="reportYear" className="song-label">
              Suggested correct year (optional)
            </label>
            <input
              id="reportYear"
              type="number"
              min={REPORT_YEAR_MIN}
              max={new Date().getFullYear()}
              value={reportYear}
              onChange={(event) => setReportYear(event.target.value)}
              className="song-input"
            />
          </div>
          <div className="song-field">
            <label htmlFor="reportSources" className="song-label">
              Sources (optional)
            </label>
            <input
              id="reportSources"
              type="text"
              value={reportSources}
              onChange={(event) => setReportSources(event.target.value)}
              placeholder="A link backing up the correction"
              className="song-input"
            />
          </div>
          {reportError && (
            <p role="alert" className="edit-error">
              {reportError}
            </p>
          )}
        </div>
      </ModalSurface>

      <ModalSurface
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        title="Delete song?"
        showCloseOnPhone
        footer={
          <>
            <button
              type="button"
              className="lib-btn lib-btn-danger-solid"
              onClick={handleRemove}
              disabled={isRemoving}
            >
              Delete
            </button>
            <button
              type="button"
              className="lib-btn lib-btn-secondary"
              onClick={() => setRemoveOpen(false)}
            >
              Cancel
            </button>
          </>
        }
      >
        <p className="lib-dialog-text">
          This will permanently remove &quot;{song.title}&quot; from the playlist.
        </p>
      </ModalSurface>
    </div>
  );
}
