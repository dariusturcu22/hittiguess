import { SongDTOVerificationStatus } from "@/hooks/models";

interface SongAttentionMetadata {
  verificationStatus?: SongDTOVerificationStatus | string;
  confidence?: string;
  needsUserAttention?: boolean;
  yearUnconfirmed?: boolean;
}

export function needsUserAttention(song: SongAttentionMetadata) {
  if (song.needsUserAttention !== undefined) {
    return song.needsUserAttention;
  }
  return (
    song.verificationStatus === SongDTOVerificationStatus.MANUAL_ENTRY ||
    (song.verificationStatus === SongDTOVerificationStatus.NEEDS_REVIEW &&
      song.confidence?.toLowerCase() === "low")
  );
}

export type SongYearMark = "needs-review" | "unconfirmed";

export function songYearMark(song: SongAttentionMetadata): SongYearMark | null {
  if (needsUserAttention(song)) {
    return "needs-review";
  }
  return song.yearUnconfirmed ? "unconfirmed" : null;
}
