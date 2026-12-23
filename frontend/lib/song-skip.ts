import { ReportSummaryDTOReason } from "@/hooks/models/reportSummaryDTOReason";

// The same values as the reason on a skip report. The skip itself travels over STOMP, outside the OpenAPI spec.
export type SongSkipReason = ReportSummaryDTOReason;

export const SONG_SKIPPED_NOTICE_TEXT = "Song skipped. New song coming up.";
export const SONG_SKIPPED_NOTICE_DURATION_MILLISECONDS = 4_000;

export const SONG_SKIP_REASON_OPTIONS: { reason: SongSkipReason; label: string }[] = [
  { reason: ReportSummaryDTOReason.BROKEN_LINK, label: "Broken link" },
  { reason: ReportSummaryDTOReason.NOT_SUITABLE, label: "Not suitable" },
  { reason: ReportSummaryDTOReason.SONG_WAS_LEAKED, label: "Song was leaked" },
];
