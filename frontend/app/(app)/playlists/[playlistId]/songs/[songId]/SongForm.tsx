"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import type { AxiosError } from "axios";
import { ChevronLeft, ExternalLink, HelpCircle } from "lucide-react";

import { CreateSongRequestCountry, SongDTO, SongDTOVerificationStatus } from "@/hooks/models";
import {
  getGetPlaylistQueryKey,
  getGetSongQueryKey,
  useUpdateSong,
} from "@/hooks/generated/playlist-management/playlist-management";
import { hasReleaseYear } from "@/lib/release-year";

const YOUTUBE_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const MIN_RELEASE_YEAR = 1000;
const CONFLICT_STATUS = 409;
const DEFAULT_PREVIEW_COLOR = "#8B5CF6";
const LUMINANCE_THRESHOLD_FOR_DARK_TEXT = 150;
const DARK_TEXT_COLOR = "#1e1e2e";
const LIGHT_TEXT_COLOR = "#ffffff";
const SAVE_FAILED_MESSAGE = "Couldn't save changes. Try again.";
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

interface SongFormProps {
  song: SongDTO;
  playlistId: number;
  playlistName?: string;
  backPath: string;
}

interface SongFormData {
  youtubeId: string;
  title: string;
  artist: string;
  releaseYear: number | string;
  color: string;
  country: CreateSongRequestCountry;
}

export function SongForm({
  song,
  playlistId,
  playlistName,
  backPath,
}: SongFormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { mutate: updateSong, isPending } = useUpdateSong();
  const [submitError, setSubmitError] = useState("");

  const [formData, setFormData] = useState<SongFormData>({
    youtubeId: song.youtubeId,
    title: song.title,
    artist: song.artists[0]?.name ?? "",
    releaseYear: hasReleaseYear(song.releaseYear) ? song.releaseYear : "",
    color: song.color ? `#${song.color}` : DEFAULT_PREVIEW_COLOR,
    country: song.country ?? CreateSongRequestCountry.NONE,
  });

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { id, value } = event.target;
    setFormData((previous) => ({ ...previous, [id]: value }));
  };

  const handleColorChange = (value: string) => {
    setFormData((previous) => ({ ...previous, color: value }));
  };

  const handleSubmit = () => {
    setSubmitError("");

    const releaseYear =
      typeof formData.releaseYear === "string"
        ? parseInt(formData.releaseYear, 10)
        : formData.releaseYear;
    const currentYear = new Date().getFullYear();

    if (!formData.youtubeId || !formData.title || !formData.artist) {
      setSubmitError("Fill in the YouTube ID, title, and artist.");
      return;
    }
    if (!YOUTUBE_ID_PATTERN.test(formData.youtubeId)) {
      setSubmitError("YouTube ID must be 11 characters.");
      return;
    }
    if (
      !Number.isFinite(releaseYear) ||
      releaseYear < MIN_RELEASE_YEAR ||
      releaseYear > currentYear
    ) {
      setSubmitError(
        `Release year must be between ${MIN_RELEASE_YEAR} and ${currentYear}.`,
      );
      return;
    }
    if (!HEX_COLOR_PATTERN.test(formData.color)) {
      setSubmitError("The color must be a 6-character hex value.");
      return;
    }

    updateSong(
      {
        playlistId,
        songId: song.id,
        data: {
          youtubeId: formData.youtubeId,
          title: formData.title,
          artist: formData.artist,
          releaseYear,
          color: formData.color.replace("#", ""),
          country: formData.country,
        },
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({
            queryKey: getGetSongQueryKey(playlistId, song.id),
          });
          queryClient.invalidateQueries({
            queryKey: getGetPlaylistQueryKey(playlistId),
          });
          router.push(backPath);
        },
        onError: (error) => {
          const response = (error as AxiosError<{ message?: string }>).response;
          setSubmitError(
            response?.status === CONFLICT_STATUS && response.data?.message
              ? response.data.message
              : SAVE_FAILED_MESSAGE,
          );
        },
      },
    );
  };

  const isManualEntry =
    song.verificationStatus === SongDTOVerificationStatus.MANUAL_ENTRY;
  const fillColor = HEX_COLOR_PATTERN.test(formData.color)
    ? formData.color
    : DEFAULT_PREVIEW_COLOR;
  const cardTextColor = readableTextColorFor(fillColor);
  const backLabel = playlistName || "Back to playlist";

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
            <span>{formData.artist || "Artist"}</span>
            <strong>{formData.releaseYear || "?"}</strong>
            <em>{formData.title || "Title"}</em>
          </div>
        </div>

        <div className="song-side">
          <h1 className="song-hero">Edit song details</h1>

          {isManualEntry && (
            <span className="song-state-tag is-warn">
              <HelpCircle className="size-4" aria-hidden="true" />
              Manual entry
            </span>
          )}

          <p className="song-note">
            {isManualEntry
              ? "No source had data on this song. Check the details entered by hand, fix anything wrong, and save."
              : "This song is not verified yet. Check the details below, fix anything wrong, and save."}
          </p>

          <div className="flex flex-col gap-4">
            <div className="song-field">
              <label htmlFor="title" className="song-label">
                Title
              </label>
              <input
                id="title"
                type="text"
                value={formData.title}
                onChange={handleChange}
                className="song-input is-warn"
              />
            </div>

            <div className="song-field">
              <label htmlFor="artist" className="song-label">
                Artist
              </label>
              <input
                id="artist"
                type="text"
                value={formData.artist}
                onChange={handleChange}
                className="song-input is-warn"
              />
            </div>

            <div className="song-field">
              <label htmlFor="releaseYear" className="song-label">
                Release year
              </label>
              <input
                id="releaseYear"
                type="number"
                min={MIN_RELEASE_YEAR}
                max={new Date().getFullYear()}
                value={formData.releaseYear}
                onChange={handleChange}
                className="song-input is-warn"
              />
            </div>

            <div className="song-field">
              <label htmlFor="youtubeId" className="song-label">
                YouTube ID
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="youtubeId"
                  type="text"
                  value={formData.youtubeId}
                  onChange={handleChange}
                  className="song-input flex-1"
                />
                <a
                  href={`https://www.youtube.com/watch?v=${formData.youtubeId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open on YouTube"
                  className="lib-icon-btn shrink-0"
                >
                  <ExternalLink className="size-4" aria-hidden="true" />
                </a>
              </div>
            </div>

            <div className="song-inline-options">
              <fieldset className="song-field">
                <legend className="song-label mb-2">Country</legend>
                <div className="song-radios">
                  {Object.values(CreateSongRequestCountry).map((country) => {
                    const isSelected = formData.country === country;
                    return (
                      <label
                        key={country}
                        className={`song-choice ${isSelected ? "is-selected" : ""}`}
                      >
                        <input
                          type="radio"
                          name="country"
                          value={country}
                          checked={isSelected}
                          onChange={() =>
                            setFormData((previous) => ({ ...previous, country }))
                          }
                        />
                        <span>{country}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="song-field">
                <label htmlFor="color" className="song-label">
                  Color
                </label>
                <div className="song-color-row">
                  <input
                    type="color"
                    aria-label="Pick card color"
                    value={fillColor}
                    onChange={(event) => handleColorChange(event.target.value)}
                    className="song-color-picker"
                  />
                  <input
                    id="color"
                    type="text"
                    value={formData.color}
                    onChange={(event) => handleColorChange(event.target.value)}
                    className="song-input song-color-hex"
                  />
                </div>
              </div>
            </div>
          </div>

          {submitError && (
            <p role="alert" className="edit-error">
              {submitError}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="lib-btn lib-btn-primary lib-btn-large flex-1"
              onClick={handleSubmit}
              disabled={isPending}
            >
              {isPending ? "Saving..." : "Save changes"}
            </button>
            <button
              type="button"
              className="lib-btn lib-btn-secondary lib-btn-large flex-1"
              onClick={() => router.push(backPath)}
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
