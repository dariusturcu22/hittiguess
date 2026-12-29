"use client";

import { PERCENT_SCALE, useHistoryStatistics } from "@/hooks/game-history";

interface StatisticProps {
  label: string;
  value: string | undefined;
  isHighlighted?: boolean;
}

function Statistic({ label, value, isHighlighted = false }: StatisticProps) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={isHighlighted && value !== undefined ? "is-highlighted" : undefined}>
        {value ?? (
          <>
            <span aria-hidden="true">-</span>
            <span className="sr-only">Not available</span>
          </>
        )}
      </dd>
    </div>
  );
}

// The strip keeps its size while the numbers load, so the content below it never moves.
export function ProfileStatistics({ userId }: { userId: number | undefined }) {
  const { data: statistics } = useHistoryStatistics(userId !== undefined);
  const winRate = statistics && statistics.gamesPlayed > 0
    ? Math.round(statistics.wins / statistics.gamesPlayed * PERCENT_SCALE)
    : 0;

  return (
    <dl className="profile-statistics">
      <Statistic label="Games" value={statistics?.gamesPlayed?.toString()} />
      <Statistic label="Wins" value={statistics?.wins?.toString()} />
      <Statistic label="Win rate" value={statistics ? `${winRate}%` : undefined} isHighlighted />
    </dl>
  );
}
