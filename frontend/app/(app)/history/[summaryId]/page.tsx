"use client";

import { use } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import { Skeleton } from "@/components/shadcn/skeleton";
import {
  useGameHistoryDetail,
  gameModeLabel,
  gameDurationMinutes,
  INTERRUPTED_GAME,
} from "@/hooks/game-history";
import { pluralize } from "@/lib/pluralize";

const PLAYER_LEFT = "LEFT";
const TARGET_REACHED = "TARGET_REACHED";
const STANDING_ACCENT_COLORS = [
  { backgroundColor: "var(--primary)", color: "var(--primary-foreground)" },
  { backgroundColor: "var(--blue)", color: "var(--blue-foreground)" },
  { backgroundColor: "var(--warning)", color: "var(--warning-foreground)" },
  { backgroundColor: "var(--pink)", color: "var(--pink-foreground)" },
  { backgroundColor: "var(--green)", color: "var(--green-foreground)" },
  { backgroundColor: "var(--accent)", color: "var(--accent-foreground)" },
  { backgroundColor: "var(--teal)", color: "var(--teal-foreground)" },
];

function playerInitial(displayName: string): string {
  const trimmed = displayName.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : "?";
}

export default function GameHistoryDetailPage({
  params,
}: {
  params: Promise<{ summaryId: string }>;
}) {
  const { summaryId } = use(params);
  const numericSummaryId = Number(summaryId);
  const history = useGameHistoryDetail(numericSummaryId);
  const validId = Number.isSafeInteger(numericSummaryId) && numericSummaryId > 0;
  const summary = history.data;

  return (
    <main className="hist-page">
      <header className="hist-head">
        <Link href="/history" className="edit-back-link">
          <span className="edit-back-icon" aria-hidden="true">
            <ChevronLeft className="size-[18px]" />
          </span>
          <span>Back to history</span>
        </Link>
        {summary ? (
          <>
            <h1 className="hist-title">{summary.groupName}</h1>
            <p className="hist-sub">
              {new Date(summary.endedAt).toLocaleDateString()} &middot;{" "}
              {pluralize(gameDurationMinutes(summary), "minute")} &middot;{" "}
              {gameModeLabel(summary)} &middot; Target:{" "}
              {pluralize(summary.winTargetCards, "card")}
            </p>
          </>
        ) : null}
      </header>

      {history.isLoading && validId ? (
        <Skeleton className="h-72 w-full rounded-2xl" />
      ) : null}

      {history.isError || !validId ? (
        <div role="alert" className="lib-panel flex flex-col items-start gap-3 p-6">
          <p className="text-sm text-muted-foreground">
            This game is unavailable or was not played by your account.
          </p>
          {validId ? (
            <button
              type="button"
              className="lib-btn lib-btn-primary lib-btn-small"
              onClick={() => void history.refetch()}
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : null}

      {summary ? (
        <section aria-label="Final standings" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="font-display text-xl font-normal text-foreground">
              Final standings
            </h2>
            <p className="text-sm text-muted-foreground">
              {summary.endingReason === INTERRUPTED_GAME
                ? "Stopped early. It does not count as a win."
                : summary.endingReason === TARGET_REACHED
                  ? "Players with the same number of cards share a place."
                  : "The songs ran out. Players with the same number of cards share a place."}
            </p>
            <p className="text-xs text-muted-foreground">
              Placements, titles, artists, and bets show successes / attempts.
            </p>
          </div>

          <div className="hist-standings-grid">
            {summary.participants.map((participant, participantIndex) => {
              const accentColor =
                STANDING_ACCENT_COLORS[
                  participantIndex % STANDING_ACCENT_COLORS.length
                ];
              const statusText = `${participant.displayName}${
                participant.isWinner ? " · Winner" : ""
              }${participant.participationStatus === PLAYER_LEFT ? " · Left" : ""}`;

              return (
                <article
                  key={participant.id}
                  className={`hist-standing-card ${
                    participant.isWinner ? "is-winner" : ""
                  }`}
                >
                  <div
                    className="hist-standing-head"
                    style={accentColor}
                  >
                    <div className="hist-standing-rank">
                      {participant.cardRank}
                    </div>
                    <div className="hist-standing-cards">
                      {pluralize(participant.finalCardCount, "card")}
                    </div>
                  </div>

                  <div className="hist-standing-player">
                    <span
                      className="hist-standing-avatar"
                      style={accentColor}
                      aria-hidden="true"
                    >
                      {playerInitial(participant.displayName)}
                    </span>
                    <strong className="hist-standing-name">{statusText}</strong>
                  </div>

                  <dl className="hist-standing-list">
                    <div className="hist-standing-row">
                      <dt>Placements</dt>
                      <dd className="text-end tabular-nums">
                        {participant.correctPlacements} /{" "}
                        {participant.placementAttempts}
                      </dd>
                    </div>
                    <div className="hist-standing-row">
                      <dt>Titles</dt>
                      <dd className="text-end tabular-nums">
                        {participant.correctTitles > 0 ? (
                          <span className="hist-standing-subrank">
                            Rank {participant.titleRank}
                          </span>
                        ) : null}
                        {participant.correctTitles} / {participant.titleAttempts}
                      </dd>
                    </div>
                    <div className="hist-standing-row">
                      <dt>Artists</dt>
                      <dd className="text-end tabular-nums">
                        {participant.correctArtists > 0 ? (
                          <span className="hist-standing-subrank">
                            Rank {participant.artistRank}
                          </span>
                        ) : null}
                        {participant.correctArtists} /{" "}
                        {participant.artistAttempts}
                      </dd>
                    </div>
                    <div className="hist-standing-row">
                      <dt>Bets won</dt>
                      <dd className="text-end tabular-nums">
                        {participant.betsWon} / {participant.betsPlaced}
                      </dd>
                    </div>
                  </dl>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}
    </main>
  );
}
