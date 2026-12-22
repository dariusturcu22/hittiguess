"use client";

import React from "react";
import { toast } from "sonner";

import {
  useReviewQueue,
  useResolve,
  useDismiss,
} from "@/hooks/generated/admin-song-report-review/admin-song-report-review";
import type { AdminReviewItemDTO } from "@/hooks/models/adminReviewItemDTO";
import type { AdminReviewItemDTOVerificationStatus as VerificationStatus } from "@/hooks/models/adminReviewItemDTOVerificationStatus";
import { Skeleton } from "@/components/shadcn/skeleton";
import { pluralize } from "@/lib/pluralize";

import {
  describeSkipReasons,
  presentPriorityTier,
  toResolveVerificationStatus,
  VERIFICATION_STATUS_OPTIONS,
} from "./report-queue-presentation";
import { ContentReportQueue } from "./content-report-queue";
import { TakedownButton, TakedownForm } from "./takedown";

const QUEUE_TABS = [
  { queue: "SONGS", label: "Songs" },
  { queue: "CONTENT", label: "Content" },
  { queue: "TAKEDOWN", label: "Takedown" },
] as const;

type QueueName = (typeof QUEUE_TABS)[number]["queue"];

const QUEUE_DESCRIPTIONS: Record<QueueName, string> = {
  SONGS: "Ranked by priority, not submission time. Every resolution is a manual call, nothing here auto-applies a suggested year.",
  CONTENT: "Reported playlists, people and chat messages, oldest first. Each one is due within 7 days of its first report.",
  TAKEDOWN: "Removes a playlist, profile pictures or a song for good. The audit log records each takedown and its reason.",
};

function TierChip({ tier }: { tier: AdminReviewItemDTO["priorityTier"] }) {
  const { label, chipClassName } = presentPriorityTier(tier);
  return (
    <span
      className={`font-display text-[9px] leading-none px-[9px] py-1 rounded-full whitespace-nowrap shrink-0 ${chipClassName}`}
    >
      {label}
    </span>
  );
}

function QueueRow({
  item,
  selected,
  onSelect,
}: {
  item: AdminReviewItemDTO;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex w-full items-center gap-[14px] px-[18px] py-[13px] border-b-2 border-background text-left last:border-b-0 cursor-pointer ${
        selected ? "bg-accent/10" : ""
      }`}
    >
      <TierChip tier={item.priorityTier} />
      <span className="flex-1 min-w-0">
        <span className="block text-sm text-card-foreground truncate">
          {item.songTitle}
        </span>
        <span className="mt-0.5 block text-xs text-muted-foreground truncate">
          {item.artistName || "Unknown artist"} · {pluralize(item.openReportCount ?? 0, "report")}
        </span>
      </span>
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-muted-foreground shrink-0"
        aria-hidden="true"
      >
        <polyline points="9 18 15 12 9 6" />
      </svg>
    </button>
  );
}

function SignalRow({
  label,
  value,
  emphasisClassName,
}: {
  label: string;
  value: React.ReactNode;
  emphasisClassName?: string;
}) {
  return (
    <div className="flex flex-col items-start gap-0.5 py-[9px] border-b border-secondary text-[12.5px] last:border-b-0 @sm:flex-row @sm:items-center @sm:justify-between @sm:gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className={`break-words text-left font-bold text-card-foreground tabular-nums @sm:text-right ${emphasisClassName ?? ""}`}>
        {value}
      </span>
    </div>
  );
}

function ReportDetail({
  item,
  onResolved,
}: {
  item: AdminReviewItemDTO;
  onResolved: () => void;
}) {
  const { label: tierLabel } = presentPriorityTier(item.priorityTier);
  const resolveMutation = useResolve();
  const dismissMutation = useDismiss();

  const [correctedYear, setCorrectedYear] = React.useState<string>(
    item.releaseYear != null ? String(item.releaseYear) : "",
  );
  const [status, setStatus] = React.useState<VerificationStatus>(
    item.verificationStatus ?? VERIFICATION_STATUS_OPTIONS[0],
  );

  const songId = item.songId;
  const mutating = resolveMutation.isPending || dismissMutation.isPending;

  const latestReport = item.openReports?.[item.openReports.length - 1];

  const skipSummary = describeSkipReasons(item.openReports);

  function handleResolve() {
    if (songId == null) {
      return;
    }
    const parsedYear = Number.parseInt(correctedYear, 10);
    resolveMutation.mutate(
      {
        songId,
        data: {
          correctedYear: Number.isNaN(parsedYear) ? undefined : parsedYear,
          verificationStatus: toResolveVerificationStatus(status),
        },
      },
      {
        onSuccess: () => {
          onResolved();
          toast.success("Report resolved");
        },
        onError: () => toast.error("Couldn't resolve that report. Try again."),
      },
    );
  }

  function handleDismiss() {
    if (songId == null) {
      return;
    }
    dismissMutation.mutate(
      { songId },
      {
        onSuccess: () => {
          onResolved();
          toast.success("Report dismissed");
        },
        onError: () => toast.error("Couldn't dismiss that report. Try again."),
      },
    );
  }

  return (
    <div className="flex-1 min-w-0 bg-card border-[3px] border-border-strong rounded-xl shadow-lg box-border px-[30px] py-[26px] overflow-y-auto scrollbar-thin-visible contain-size @max-3xl:contain-none max-xl:px-4 max-xl:py-5 sm:max-xl:px-6">
      <div className="flex flex-wrap items-center gap-[10px] mb-1">
        <div className="min-w-0 break-words font-display text-[22px] text-card-foreground">
          {item.songTitle}
        </div>
        <TierChip tier={item.priorityTier} />
      </div>
      <div className="text-[13px] text-muted-foreground mb-[22px]">
        {item.artistName || "Unknown artist"} · currently locked at {item.releaseYear ?? "unknown"},{" "}
        {item.verificationStatus} &middot; {tierLabel}
      </div>

      <div className="bg-background rounded-md px-5 py-4 mb-[22px]">
        <SignalRow label="Reports" value={item.openReportCount ?? 0} />
        <SignalRow
          label="Convergence"
          value={
            item.reportsConverge && item.convergingYear != null
              ? `${item.convergingReportCount ?? 0} of ${item.openReportCount ?? 0} agree on ${item.convergingYear}`
              : "No convergence"
          }
          emphasisClassName={
            item.reportsConverge ? "text-primary" : "text-muted-foreground"
          }
        />
        {skipSummary ? <SignalRow label="Skipped by a DJ" value={skipSummary} /> : null}
        <SignalRow
          label="Community confirmations"
          value={item.confirmationCount ? item.confirmationCount : "None yet"}
        />
      </div>

      {latestReport ? (
        <div className="text-[13px] text-card-foreground leading-[1.7] mb-[22px]">
          <strong>Latest report:</strong> &ldquo;{latestReport.message}&rdquo;
          {latestReport.suggestedCorrectYear != null ? (
            <> (suggested {latestReport.suggestedCorrectYear})</>
          ) : null}
          {latestReport.sources ? (
            <div className="mt-2 text-muted-foreground">
              Sources: {latestReport.sources}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="text-[13px] text-muted-foreground mb-[22px]">
          No open reports on this song.
        </div>
      )}

      <div className="mb-[18px]">
        <label
          htmlFor="corrected-year"
          className="block mb-1.5 text-[11px] font-semibold uppercase tracking-[0.5px] text-muted-foreground"
        >
          Correct release year
        </label>
        <input
          id="corrected-year"
          type="text"
          inputMode="numeric"
          value={correctedYear}
          onChange={(event) => setCorrectedYear(event.target.value)}
          className="w-full box-border bg-background border-2 border-secondary rounded-md px-[14px] py-3 font-sans text-sm text-card-foreground"
        />
      </div>
      <div className="mb-6">
        <label
          htmlFor="verification-status"
          className="block mb-1.5 text-[11px] font-semibold uppercase tracking-[0.5px] text-muted-foreground"
        >
          Verification status
        </label>
        <select
          id="verification-status"
          value={status}
          onChange={(event) =>
            setStatus(event.target.value as VerificationStatus)
          }
          className="w-full box-border bg-background border-2 border-secondary rounded-md px-[14px] py-3 font-sans font-semibold text-sm text-card-foreground"
        >
          {VERIFICATION_STATUS_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-3 @sm:flex-row">
        <button
          type="button"
          onClick={handleResolve}
          disabled={mutating || songId == null}
          className="w-full flex-1 font-display text-[13px] text-primary-foreground bg-primary py-[13px] px-4 rounded-full shadow-sm box-border cursor-pointer text-center disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {resolveMutation.isPending ? "Resolving..." : "Resolve"}
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          disabled={mutating || songId == null}
          className="w-full flex-1 text-center py-[13px] px-4 rounded-full border-2 border-secondary font-sans font-semibold text-[13px] text-muted-foreground cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {dismissMutation.isPending ? "Dismissing..." : "Dismiss report"}
        </button>
      </div>
      {songId != null ? (
        <div className="mt-3 flex">
          <TakedownButton
            subject={{ targetType: "SONG", targetId: songId, label: item.songTitle ?? "" }}
            className="w-full flex-1 text-center py-[13px] px-4 rounded-full border-2 border-secondary font-sans font-semibold text-[13px] text-muted-foreground cursor-pointer"
            onDone={onResolved}
          />
        </div>
      ) : null}
    </div>
  );
}

export default function ReportQueuePage() {
  const { data: queue, isLoading, isError, refetch } = useReviewQueue();
  const [selectedSongId, setSelectedSongId] = React.useState<number | null>(
    null,
  );

  const [activeQueue, setActiveQueue] = React.useState<QueueName>("SONGS");

  const items = queue ?? [];
  const selectedItem =
    items.find((item) => item.songId === selectedSongId) ?? items[0] ?? null;

  return (
    <div className="@container relative flex h-full min-w-0 flex-1 flex-col box-border overflow-y-auto overflow-x-hidden scrollbar-thin-visible bg-dotted px-14 pt-6 pb-10 max-xl:px-4 sm:max-xl:px-8 max-md:h-auto max-md:overflow-visible max-md:pb-24 short:pt-6 short:pb-7">
      <div className="flex flex-wrap items-center gap-[10px] mb-1">
        <h1 className="font-display text-2xl text-accent [text-shadow:3px_3px_0_var(--text-shadow-on-page)] sm:text-3xl">
          Report review queue
        </h1>
        <span className="inline-flex items-center gap-[5px] bg-destructive/15 text-destructive-ink font-display text-[10px] px-[11px] py-[5px] rounded-full">
          ADMIN
        </span>
      </div>
      <p className="text-[13px] text-muted-foreground mb-4">
        {QUEUE_DESCRIPTIONS[activeQueue]}
      </p>
      <div className="lib-tabs mb-4 self-start" role="tablist" aria-label="Report queues">
        {QUEUE_TABS.map((tab) => (
          <button
            key={tab.queue}
            type="button"
            role="tab"
            aria-selected={activeQueue === tab.queue}
            className="lib-tab"
            onClick={() => setActiveQueue(tab.queue)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeQueue === "TAKEDOWN" ? (
        <TakedownForm />
      ) : activeQueue === "CONTENT" ? (
        <ContentReportQueue />
      ) : isLoading ? (
        <div className="flex flex-col gap-6 flex-1 min-h-[440px] @3xl:flex-row" data-testid="report-queue-skeleton">
          <Skeleton className="h-[200px] w-full shrink-0 rounded-xl @3xl:h-auto @3xl:w-[clamp(320px,42%,500px)]" />
          <Skeleton className="min-h-[200px] flex-1 min-w-0 rounded-xl" />
        </div>
      ) : isError ? (
        <div role="alert" className="text-destructive">Failed to load the review queue.</div>
      ) : items.length === 0 ? (
        <div className="text-muted-foreground">
          The review queue is empty. Nothing needs attention right now.
        </div>
      ) : (
        <div className="flex gap-6 flex-1 min-h-[440px] min-w-0 animate-in fade-in-0 duration-200 @max-3xl:flex-col @max-3xl:min-h-0">
          <div className="w-[clamp(320px,42%,500px)] shrink-0 min-w-0 bg-card border-[3px] border-border-strong rounded-xl shadow-lg box-border overflow-hidden flex flex-col @max-3xl:max-h-[360px] @max-3xl:w-full">
            <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin-visible contain-size @max-3xl:contain-none">
              {items.map((item) => (
                <QueueRow
                  key={item.songId}
                  item={item}
                  selected={selectedItem?.songId === item.songId}
                  onSelect={() => setSelectedSongId(item.songId ?? null)}
                />
              ))}
            </div>
          </div>

          {selectedItem ? (
            <ReportDetail
              key={`${selectedItem.songId ?? ""}:${selectedItem.releaseYear ?? ""}:${selectedItem.verificationStatus ?? ""}`}
              item={selectedItem}
              onResolved={() => {
                setSelectedSongId(null);
                void refetch();
              }}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
