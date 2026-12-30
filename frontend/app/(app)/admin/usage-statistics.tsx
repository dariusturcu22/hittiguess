"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Skeleton } from "@/components/shadcn/skeleton";
import { customInstance } from "@/lib/axios-instance";

import { formatCount } from "./dashboard-presentation";

const USAGE_STATISTICS_URL = "/api/admin/usage-statistics";
const FULL_PERCENT = 100;
// A day with one event stays visible beside a day with hundreds.
const SMALLEST_BAR_PERCENT = 4;
const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

interface UsageDay {
  date: string;
  gamesStarted: number;
  gamesFinished: number;
  signIns: number;
  failedSignIns: number;
  playlistsCreated: number;
}

type UsageCount = Exclude<keyof UsageDay, "date">;

const COUNTS: { key: UsageCount; label: string }[] = [
  { key: "gamesStarted", label: "Games started" },
  { key: "gamesFinished", label: "Games finished" },
  { key: "signIns", label: "Sign-ins" },
  { key: "failedSignIns", label: "Failed sign-ins" },
  { key: "playlistsCreated", label: "New playlists" },
];

function formatDay(date: string): string {
  return DATE_FORMAT.format(new Date(date));
}

function barHeight(count: number, largestCount: number): string {
  if (count === 0) return "0%";
  return `${Math.max(SMALLEST_BAR_PERCENT, (count / largestCount) * FULL_PERCENT)}%`;
}

function DayBars({ days, shownCount, label }: { days: UsageDay[]; shownCount: UsageCount; label: string }) {
  const [activeDate, setActiveDate] = useState<string | null>(null);
  const largestCount = Math.max(...days.map((day) => day[shownCount]));
  const activeDay = days.find((day) => day.date === activeDate);
  const [firstDay] = days;
  const lastDay = days.at(-1);
  return (
    <div>
      <p aria-hidden="true" className="mb-1 min-h-5 text-[13px] text-muted-foreground tabular-nums">
        {activeDay ? (
          <><strong className="text-card-foreground">{formatCount(activeDay[shownCount])}</strong> on {formatDay(activeDay.date)}</>
        ) : largestCount === 0 ? "Nothing yet" : `Most on one day: ${formatCount(largestCount)}`}
      </p>
      <div aria-hidden="true" className="flex h-28 items-stretch border-b-2 border-border" onPointerLeave={() => setActiveDate(null)}>
        {days.map((day) => (
          <div key={day.date} className="flex min-w-0 flex-1 items-end justify-center px-px" onPointerEnter={() => setActiveDate(day.date)} onPointerDown={() => setActiveDate(day.date)}>
            <div
              data-testid="usage-bar"
              className={`w-full max-w-6 rounded-t-[4px] bg-blue ${activeDate === null || activeDate === day.date ? "" : "opacity-50"}`}
              style={{ height: barHeight(day[shownCount], largestCount) }}
            />
          </div>
        ))}
      </div>
      <p aria-hidden="true" className="mt-1 flex justify-between text-[12px] text-muted-foreground">
        <span>{firstDay ? formatDay(firstDay.date) : ""}</span>
        <span>{lastDay ? "Today" : ""}</span>
      </p>
      <table className="sr-only">
        <caption>{label} for each day</caption>
        <thead><tr><th scope="col">Day</th><th scope="col">{label}</th></tr></thead>
        <tbody>
          {days.map((day) => <tr key={day.date}><th scope="row">{formatDay(day.date)}</th><td>{day[shownCount]}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
}

export function UsageStatisticsCard() {
  const [shownCount, setShownCount] = useState<UsageCount>("gamesFinished");
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const statisticsQuery = useQuery({
    queryKey: [USAGE_STATISTICS_URL, zone],
    queryFn: ({ signal }) => customInstance<UsageDay[]>({ url: USAGE_STATISTICS_URL, method: "GET", params: { zone }, signal }),
  });

  if (statisticsQuery.isLoading) return <Skeleton className="mb-[18px] h-[270px] shrink-0 rounded-[16px]" />;
  const days = statisticsQuery.data;
  return (
    <section aria-labelledby="usage-statistics-heading" className="mb-[18px] box-border shrink-0 rounded-[16px] border-[3px] border-border-strong bg-card px-[22px] py-[18px] shadow-lg">
      <h2 id="usage-statistics-heading" className="mb-3 font-display text-sm text-card-foreground">Last 30 days</h2>
      {days === undefined ? (
        <p role="alert" className="text-[13px] text-destructive">Could not load the statistics.</p>
      ) : (
        <>
          <div role="group" aria-label="What the bars show" className="mb-4 flex flex-wrap gap-2">
            {COUNTS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={shownCount === key}
                onClick={() => setShownCount(key)}
                className={`min-w-[112px] flex-1 cursor-pointer rounded-[12px] border-2 px-3 py-2 text-left ${shownCount === key ? "border-blue bg-background" : "border-border"}`}
              >
                <span className="block font-display text-[22px] leading-tight text-card-foreground tabular-nums">
                  {formatCount(days.reduce((total, day) => total + day[key], 0))}
                </span>{" "}
                <span className="block text-[12px] text-muted-foreground">{label}</span>
              </button>
            ))}
          </div>
          <DayBars days={days} shownCount={shownCount} label={COUNTS.find(({ key }) => key === shownCount)?.label ?? ""} />
        </>
      )}
    </section>
  );
}
