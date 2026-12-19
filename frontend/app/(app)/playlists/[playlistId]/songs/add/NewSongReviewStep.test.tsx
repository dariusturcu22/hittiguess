import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CreateSongRequestCountry } from "@/hooks/models";
import { NewSongReviewStep } from "./NewSongReviewStep";

const HIGH_CONFIDENCE_DETAILS = {
  title: "Dreams",
  artist: "Fleetwood Mac",
  releaseYear: 1977,
  color: "#cba6f7",
  country: CreateSongRequestCountry.NONE,
  isHighConfidence: true,
};

const NEEDS_REVIEW_DETAILS = {
  title: "Midnight drive",
  artist: "Nocturne",
  releaseYear: "",
  color: "#8B5CF6",
  country: CreateSongRequestCountry.NONE,
  isHighConfidence: false,
};

describe("NewSongReviewStep", () => {
  it("shows confirmed locked fields and submits with metadataConfirmed true", () => {
    const onSubmit = vi.fn();
    render(
      <NewSongReviewStep
        youtubeId="abc12345678"
        details={HIGH_CONFIDENCE_DETAILS}
        onSubmit={onSubmit}
        isSubmitting={false}
        submitError=""
      />,
    );

    expect(screen.getByText("Details confirmed")).toBeVisible();
    expect(screen.queryByLabelText("Title")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Add to playlist" }));

    expect(onSubmit).toHaveBeenCalledWith({
      youtubeId: "abc12345678",
      title: "Dreams",
      artist: "Fleetwood Mac",
      releaseYear: 1977,
      color: "cba6f7",
      country: CreateSongRequestCountry.NONE,
      metadataConfirmed: true,
    });
  });

  it("unlocks high-confidence details for manual editing", () => {
    render(
      <NewSongReviewStep
        youtubeId="abc12345678"
        details={HIGH_CONFIDENCE_DETAILS}
        onSubmit={vi.fn()}
        isSubmitting={false}
        submitError=""
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Something wrong? Report and edit manually" }),
    );

    expect(screen.getByLabelText("Title")).toHaveValue("Dreams");
    expect(screen.getByLabelText("Artist")).toHaveValue("Fleetwood Mac");
    expect(screen.getByLabelText("Release year")).toHaveValue(1977);
  });

  it("validates required title, artist and release year before submitting", () => {
    const onSubmit = vi.fn();
    render(
      <NewSongReviewStep
        youtubeId="abc12345678"
        details={NEEDS_REVIEW_DETAILS}
        onSubmit={onSubmit}
        isSubmitting={false}
        submitError=""
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Save & add to playlist" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Release year must be between 1000 and");
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save & add to playlist" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Fill in the title and artist.");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits edited fields with selected country and color", () => {
    const onSubmit = vi.fn();
    render(
      <NewSongReviewStep
        youtubeId="abc12345678"
        details={NEEDS_REVIEW_DETAILS}
        onSubmit={onSubmit}
        isSubmitting={false}
        submitError=""
      />,
    );

    fireEvent.change(screen.getByLabelText("Release year"), { target: { value: "2020" } });
    fireEvent.click(screen.getByRole("radio", { name: CreateSongRequestCountry.RO }));
    fireEvent.change(screen.getByLabelText("Color"), { target: { value: "#fab387" } });
    fireEvent.click(screen.getByRole("button", { name: "Save & add to playlist" }));

    expect(onSubmit).toHaveBeenCalledWith({
      youtubeId: "abc12345678",
      title: "Midnight drive",
      artist: "Nocturne",
      releaseYear: 2020,
      color: "fab387",
      country: CreateSongRequestCountry.RO,
      metadataConfirmed: false,
    });
  });
});
