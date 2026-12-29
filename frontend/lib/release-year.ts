export const NO_YEAR_LABEL = "No year";

export function hasReleaseYear(releaseYear: number | null | undefined): releaseYear is number {
  return releaseYear != null && releaseYear > 0;
}

export function formatReleaseYear(releaseYear: number | null | undefined): string {
  return hasReleaseYear(releaseYear) ? String(releaseYear) : NO_YEAR_LABEL;
}
