"use client";

import { useState } from "react";
import { ChevronLeft, Flag, Lock, ShieldCheck } from "lucide-react";

import { CreateSongRequest, CreateSongRequestCountry } from "@/hooks/models";

const DEFAULT_PREVIEW_COLOR = "#8B5CF6";
const LUMINANCE_THRESHOLD_FOR_DARK_TEXT = 150;
const DARK_TEXT_COLOR = "#1e1e2e";
const LIGHT_TEXT_COLOR = "#ffffff";

function readableTextColorFor(hexColor: string): string {
  const hex = hexColor.replace("#", "");
  if (hex.length !== 6) {
    return LIGHT_TEXT_COLOR;
  }
  const red = parseInt(hex.slice(0, 2), 16);
  const green = parseInt(hex.slice(2, 4), 16);
  const blue = parseInt(hex.slice(4, 6), 16);
  const luminance = 0.299 * red + 0.587 * green + 0.114 * blue;
  return luminance > LUMINANCE_THRESHOLD_FOR_DARK_TEXT ? DARK_TEXT_COLOR : LIGHT_TEXT_COLOR;
}

export interface PendingSongDetails {
  title: string;
  artist: string;
  releaseYear: string | number;
  color: string;
  country: CreateSongRequestCountry;
  /** True when the pipeline result does not need normal-user review. */
  isHighConfidence: boolean;
}

interface NewSongReviewStepProps {
  youtubeId: string;
  details: PendingSongDetails;
  onSubmit: (request: CreateSongRequest) => void;
  onBackToSearch?: () => void;
  isSubmitting: boolean;
  submitError: string;
}

export function NewSongReviewStep({
  youtubeId,
  details,
  onSubmit,
  onBackToSearch,
  isSubmitting,
  submitError,
}: NewSongReviewStepProps) {
  const [forceEditable, setForceEditable] = useState(false);
  const [formError, setFormError] = useState("");
  const [formData, setFormData] = useState({
    title: details.title,
    artist: details.artist,
    releaseYear: details.releaseYear,
    color: details.color || DEFAULT_PREVIEW_COLOR,
    country: details.country,
  });

  const isLocked = details.isHighConfidence && !forceEditable;
  const fillColor = formData.color.startsWith("#") ? formData.color : `#${formData.color}`;
  const cardTextColor = readableTextColorFor(fillColor);
  const currentYear = new Date().getFullYear();

  const handleChange = (field: "title" | "artist" | "releaseYear", value: string) => {
    setFormData((previous) => ({ ...previous, [field]: value }));
  };

  const handleSubmit = () => {
    setFormError("");
    const releaseYear =
      typeof formData.releaseYear === "string"
        ? parseInt(formData.releaseYear, 10)
        : formData.releaseYear;

    if (!formData.title.trim() || !formData.artist.trim()) {
      setFormError("Fill in the title and artist.");
      return;
    }
    if (!Number.isFinite(releaseYear) || releaseYear < 1000 || releaseYear > currentYear) {
      setFormError(`Release year must be between 1000 and ${currentYear}.`);
      return;
    }

    const submittedDetailsMatchPreview =
      formData.title.trim() === details.title.trim() &&
      formData.artist.trim() === details.artist.trim() &&
      releaseYear === Number(details.releaseYear);

    const request: CreateSongRequest & { metadataConfirmed?: boolean } = {
      youtubeId,
      title: formData.title.trim(),
      artist: formData.artist.trim(),
      releaseYear,
      color: formData.color.replace("#", ""),
      country: formData.country,
      metadataConfirmed: submittedDetailsMatchPreview,
    };

    onSubmit(request);
  };

  return (
    <div className="song-stage-wrap">
      {onBackToSearch ? (
        <button type="button" onClick={onBackToSearch} className="edit-back-link">
          <ChevronLeft className="size-[18px]" aria-hidden="true" />
          <span>Add songs</span>
        </button>
      ) : null}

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
          <span className="song-step-tag">Step 2 of 2</span>
          <h1 className="song-hero">Review details</h1>

          {isLocked ? (
            <span className="song-state-tag is-ok">
              <ShieldCheck className="size-4" aria-hidden="true" />
              Details confirmed
            </span>
          ) : (
            <span className="song-state-tag is-warn">
              <Flag className="size-4" aria-hidden="true" />
              Needs review
            </span>
          )}

          <p className="song-note">
            {isLocked
              ? "These details are settled, so they are locked."
              : details.isHighConfidence
                ? "Fields unlocked for editing."
                : "We got what we could from the video. Fill in or fix anything that's missing."}
          </p>

          {isLocked ? (
            <div className="flex flex-col gap-3">
              {(
                [
                  ["Title", formData.title],
                  ["Artist", formData.artist],
                  ["Release year", formData.releaseYear],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="song-field">
                  <span className="song-label">{label}</span>
                  <div className="song-input is-locked">
                    <span className="truncate">{value}</span>
                    <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setForceEditable(true)}
                className="flex items-center gap-1.5 self-start text-xs font-semibold text-destructive"
              >
                <Flag className="size-3.5" aria-hidden="true" />
                Something wrong? Report and edit manually
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="song-field">
                <label htmlFor="review-song-title" className="song-label">
                  Title
                </label>
                <input
                  id="review-song-title"
                  type="text"
                  value={formData.title}
                  onChange={(event) => handleChange("title", event.target.value)}
                  placeholder="Enter the title"
                  className="song-input is-warn"
                />
              </div>

              <div className="song-field">
                <label htmlFor="review-song-artist" className="song-label">
                  Artist
                </label>
                <input
                  id="review-song-artist"
                  type="text"
                  value={formData.artist}
                  onChange={(event) => handleChange("artist", event.target.value)}
                  placeholder="Enter the artist"
                  className="song-input is-warn"
                />
              </div>

              <div className="song-field">
                <label htmlFor="review-song-year" className="song-label">
                  Release year
                </label>
                <input
                  id="review-song-year"
                  type="number"
                  min={1000}
                  max={currentYear}
                  value={formData.releaseYear}
                  onChange={(event) => handleChange("releaseYear", event.target.value)}
                  placeholder="Enter the release year"
                  className="song-input is-warn"
                />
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
                  <label htmlFor="review-song-color-hex" className="song-label">
                    Color
                  </label>
                  <div className="song-color-row">
                    <input
                      type="color"
                      aria-label="Pick card color"
                      value={fillColor}
                      onChange={(event) =>
                        setFormData((previous) => ({ ...previous, color: event.target.value }))
                      }
                      className="song-color-picker"
                    />
                    <input
                      id="review-song-color-hex"
                      type="text"
                      value={formData.color}
                      onChange={(event) =>
                        setFormData((previous) => ({ ...previous, color: event.target.value }))
                      }
                      className="song-input song-color-hex"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {formError || submitError ? (
            <p role="alert" className="edit-error">
              {formError || submitError}
            </p>
          ) : null}

          <button
            type="button"
            className="lib-btn lib-btn-primary lib-btn-large w-full"
            onClick={handleSubmit}
            disabled={isSubmitting}
          >
            {isSubmitting
              ? "Adding..."
              : isLocked
                ? "Add to playlist"
                : "Save & add to playlist"}
          </button>
        </div>
      </div>
    </div>
  );
}
