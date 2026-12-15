import type { RoundLinkOutDTO } from "@/hooks/models/roundLinkOutDTO";

export function linkOutForRound(linkOut: RoundLinkOutDTO | undefined, roundId: number | undefined): RoundLinkOutDTO | undefined {
  return linkOut !== undefined && roundId !== undefined && linkOut.roundId === roundId ? linkOut : undefined;
}
