"use client";

import React from "react";

import { useRuns } from "@/hooks/generated/admin-pipeline/admin-pipeline";
import { livePollingQueryOptions } from "../live-admin-data";
import {
  BACKFILL_QUEUE_REFRESH_INTERVAL_MILLISECONDS,
  count,
  dateTime,
  Pagination,
  panelClass,
  QueryState,
  RunActions,
  scrollingTableCardClass,
  SmallButton,
  StageChips,
  stageLabel,
  stickyTableHeadClass,
  tableScrollAreaClass,
} from "./pipeline-ui";
import { jobTriesText, visibleFailureReason } from "./queue-presentation";

const RUN_FILTERS = [
  { label: "All", state: undefined },
  { label: "In progress", state: "IN_PROGRESS" },
  { label: "Waiting", state: "WAITING" },
  { label: "Retrying", state: "RETRYING" },
  { label: "Failed", state: "FAILED" },
] as const;

export function RunList() {
  const [state, setState] = React.useState<string | undefined>();
  const [page, setPage] = React.useState(0);
  const query = useRuns(
    { state, page },
    {
      query: livePollingQueryOptions(
        BACKFILL_QUEUE_REFRESH_INTERVAL_MILLISECONDS,
      ),
    },
  );
  const counts = query.data?.counts;
  const total = counts
    ? Object.values(counts).reduce((sum, value) => sum + (value ?? 0), 0)
    : 0;
  return (
    <>
      <div
        className="mb-3.5 flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Run filters"
      >
        {RUN_FILTERS.map((filter) => (
          <SmallButton
            key={filter.label}
            aria-pressed={state === filter.state}
            className={`border-2 border-input px-3.5 py-1.5 font-sans text-xs font-semibold tabular-nums dark:border-transparent ${state === filter.state ? "bg-card text-accent ring-2 ring-accent" : "bg-card"}`}
            onClick={() => {
              setState(filter.state);
              setPage(0);
            }}
          >
            {filter.label}{" "}
            {count(filter.state ? (counts?.[filter.state] ?? 0) : total)}
          </SmallButton>
        ))}
        <span className="ml-auto text-[11px] text-icon-muted">
          Green: done · Blue: running · Grey: waiting · Dashed: skipped · Peach:
          retrying · Red: failed
        </span>
      </div>

      <section className={`${panelClass} ${scrollingTableCardClass}`}>
        <div className={tableScrollAreaClass}>
          <table className="w-full md:table-fixed lg:min-w-[720px] text-left text-xs max-md:block">
            <thead className={`${stickyTableHeadClass} max-md:hidden`}>
              <tr>
                <th className="px-5 py-2.5">Song</th>
                <th className="w-[15%] px-2 py-2.5 @max-5xl:hidden">Batch</th>
                <th className="w-[250px] px-2 py-2.5">Stages</th>
                <th className="w-[28%] px-2 py-2.5">Note</th>
                <th className="w-[160px] px-5 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="max-md:block">
              {query.data?.items?.map((run) => {
                const failure = run.jobs?.find((job) =>
                  visibleFailureReason(job),
                );
                const retriedJob = run.jobs?.find(
                  (job) => job.status === "DONE" && (job.attempts ?? 0) > 0,
                );
                const songTitle = run.title ?? run.youtubeId;
                return (
                  <tr
                    key={run.id}
                    className="border-b-2 border-background max-md:flex max-md:flex-col max-md:gap-2 max-md:px-4 max-md:py-3"
                  >
                    <td className="px-5 py-[9px] max-md:p-0">
                      <div
                        className="truncate text-[13px] font-semibold"
                        title={songTitle}
                      >
                        {songTitle}
                      </div>
                      <div className="mt-1 truncate text-[11px] text-muted-foreground">
                        {run.artists?.join(", ")} · {run.youtubeId}
                      </div>
                    </td>
                    <td className="truncate px-2 py-[9px] text-[11px] text-muted-foreground @max-5xl:hidden max-md:p-0">
                      {run.batchLabel ??
                        (run.lane === "USER_IMPORT"
                          ? "User import"
                          : "Single video")}
                    </td>
                    <td className="px-2 py-[9px] max-md:p-0 max-md:overflow-x-auto">
                      <StageChips jobs={run.jobs} />
                    </td>
                    <td className="px-2 py-[9px] text-[11px] text-muted-foreground tabular-nums max-md:p-0">
                      {failure ? (
                        <>
                          <div
                            className="line-clamp-2"
                            title={failure.lastError}
                          >
                            {failure.lastError}
                          </div>
                          <div>
                            {jobTriesText(failure)}
                            {failure.retrying &&
                              `, next ${dateTime(failure.nextAttemptAt)}`}
                          </div>
                        </>
                      ) : run.status === "DONE" ? (
                        retriedJob ? (
                          `Metadata saved. ${stageLabel(retriedJob.stage)} ${jobTriesText(retriedJob).toLowerCase()}.`
                        ) : (
                          "Metadata saved"
                        )
                      ) : run.status === "CANCELLED" ? (
                        "Cancelled"
                      ) : (
                        "Waiting for required stages"
                      )}
                    </td>
                    <td className="px-5 py-[9px] max-md:p-0">
                      <RunActions
                        id={run.id}
                        status={run.status}
                        retrying={run.jobs?.some((job) => job.retrying)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <QueryState
            loading={query.isLoading}
            error={query.isError}
            retry={query.refetch}
            empty={
              !query.isLoading && !query.isError && !query.data?.items?.length
            }
          />
        </div>
        <Pagination
          page={page}
          total={query.data?.totalElements}
          pages={query.data?.totalPages}
          change={setPage}
        />
      </section>
    </>
  );
}
