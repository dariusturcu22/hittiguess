"use client";

import { useState } from "react";
import Link from "next/link";
import { Crown } from "lucide-react";

import { PhantomTrio } from "@/components/phantom-empty-state";
import { Skeleton } from "@/components/shadcn/skeleton";
import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import {
  useGameHistory,
  useHistoryStatistics,
  gameModeLabel,
  gameDurationMinutes,
  HISTORY_PAGE_SIZE,
  INTERRUPTED_GAME,
  PERCENT_SCALE,
} from "@/hooks/game-history";
import { pluralize } from "@/lib/pluralize";

const SECOND_PLACE_RANK = 2;
const FIRST_PAGE = 0;

function tileVariantClass(isInterrupted: boolean, isWinner: boolean, cardRank?: number): string {
  if (isInterrupted) {
    return "is-interrupted";
  }
  if (isWinner) {
    return "is-winner";
  }
  if (cardRank === SECOND_PLACE_RANK) {
    return "is-second";
  }
  return "is-other";
}

export default function GameHistoryPage() {
  const [page, setPage] = useState(FIRST_PAGE);
  const history = useGameHistory(page);
  const statistics = useHistoryStatistics();
  const { data: user } = useGetCurrentUser();
  const totals = statistics.data;
  const winRate =
    totals && totals.gamesPlayed > 0
      ? Math.round((totals.wins / totals.gamesPlayed) * PERCENT_SCALE)
      : 0;

  const hasNoGames = page === FIRST_PAGE && history.data?.items.length === 0;
  const statItems = [
    { label: "Games played", value: totals?.gamesPlayed, variant: "is-total" },
    { label: "Wins", value: totals?.wins, variant: "is-wins" },
    { label: "Win rate", value: totals ? `${winRate}%` : undefined, variant: "is-rate" },
  ];

  return (
    <main className="hist-page">
      <header className="hist-head">
        <h1 className="hist-title">Game history</h1>
      </header>

      <div className="hist-stats">
        {statItems.map((metric) => (
          <div key={metric.label} className="hist-stat">
            {statistics.isLoading ? (
              <Skeleton className="h-9 w-16" />
            ) : (
              <strong className={`hist-stat-value ${metric.variant}`}>
                {metric.value ?? "Unavailable"}
              </strong>
            )}
            <p className="hist-stat-label">{metric.label}</p>
          </div>
        ))}
      </div>

      {statistics.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
          <span>Statistics could not be loaded.</span>
          <button
            type="button"
            className="lib-btn lib-btn-secondary lib-btn-small"
            onClick={() => void statistics.refetch()}
          >
            Retry statistics
          </button>
        </div>
      ) : null}

      <section aria-label="Past games" className="hist-games">
        {history.isLoading ? (
          <div role="status" className="lib-panel p-6">
            <Skeleton className="h-48 w-full" />
            <span className="sr-only">Loading game history</span>
          </div>
        ) : null}

        {history.isError ? (
          <div role="alert" className="lib-panel flex flex-col items-start gap-3 p-6">
            <p className="text-sm text-muted-foreground">Game history could not be loaded.</p>
            <button
              type="button"
              className="lib-btn lib-btn-primary lib-btn-small"
              onClick={() => void history.refetch()}
            >
              Retry
            </button>
          </div>
        ) : null}

        {history.data?.items.length === 0 ? (
          <div className="lib-center">
            <PhantomTrio />
            <h2 className="lib-center-title">{page === FIRST_PAGE ? "No games yet" : "No games on this page"}</h2>
          </div>
        ) : null}

        {history.data && history.data.items.length > 0 ? (
          <div className="hist-grid">
            {history.data.items.map((summary) => {
              const participant = summary.participants.find(
                (entry) => entry.userId === user?.id,
              );
              const winnerCount = summary.participants.filter(
                (entry) => entry.isWinner,
              ).length;
              const isInterrupted = summary.endingReason === INTERRUPTED_GAME;
              const isWinner = Boolean(!isInterrupted && participant?.isWinner);
              const resultLabel = isInterrupted
                ? "Interrupted"
                : isWinner
                  ? winnerCount > 1
                    ? "Joint winner"
                    : "Winner"
                  : participant
                    ? `Rank ${participant.cardRank}`
                    : "Results";
              const formattedDate = new Date(summary.endedAt).toLocaleDateString();
              const durationText = pluralize(gameDurationMinutes(summary), "minute");
              const tileClass = tileVariantClass(
                isInterrupted,
                isWinner,
                participant?.cardRank,
              );

              return (
                <Link
                  key={summary.id}
                  href={`/history/${summary.id}`}
                  aria-label={`View results for ${summary.groupName}`}
                  className="hist-card"
                >
                  <span className={`hist-tile ${tileClass}`}>
                    {isWinner ? (
                      <span className="hist-crown" aria-hidden="true">
                        <Crown className="size-8 fill-current" />
                      </span>
                    ) : null}
                    <span className="hist-tile-group">{summary.groupName}</span>
                    <span className="hist-tile-mid">
                      <span className="hist-tile-count">
                        {participant?.finalCardCount ?? "?"}
                      </span>
                      <span className="hist-tile-unit">cards</span>
                    </span>
                    <strong className="hist-tile-result">{resultLabel}</strong>
                  </span>
                  <span className="hist-caption">
                    <span>
                      {formattedDate} &middot; {durationText}
                    </span>
                    <span> &middot; {gameModeLabel(summary)}</span>
                  </span>
                </Link>
              );
            })}
          </div>
        ) : null}
      </section>

      {hasNoGames ? null : <nav aria-label="History pages" className="hist-pager">
        <button
          type="button"
          className="lib-btn lib-btn-secondary"
          disabled={page === FIRST_PAGE || history.isFetching}
          onClick={() => setPage((currentPage) => currentPage - 1)}
        >
          Previous
        </button>
        <span className="text-sm font-semibold text-muted-foreground tabular-nums">
          Page {page + 1}
        </span>
        <button
          type="button"
          className="lib-btn lib-btn-secondary"
          disabled={
            !history.data ||
            (page + 1) * HISTORY_PAGE_SIZE >= history.data.total ||
            history.isFetching
          }
          onClick={() => setPage((currentPage) => currentPage + 1)}
        >
          Next
        </button>
      </nav>}
    </main>
  );
}
