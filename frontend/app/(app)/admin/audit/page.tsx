"use client";

import React from "react";

import { useAuditLog } from "@/hooks/generated/admin-audit-log/admin-audit-log";
import type { AdminAuditLogDTO } from "@/hooks/models/adminAuditLogDTO";
import { Skeleton } from "@/components/shadcn/skeleton";

import {
  presentAuditAction,
  presentAuditTarget,
  presentAuditTime,
} from "./audit-log-presentation";

const PAGE_SIZE = 50;
const FIRST_PAGE_INDEX = 0;
const PAGE_STEP = 1;
const EMPTY_TARGET_LABEL = "None";

function AuditRow({ entry }: { entry: AdminAuditLogDTO }) {
  const target = presentAuditTarget(entry.targetType, entry.targetId);
  return (
    <tr className="border-b border-secondary last:border-b-0 max-md:flex max-md:flex-col max-md:gap-1 max-md:px-4 max-md:py-3">
      <td className="px-4 py-3 align-top text-[13px] text-card-foreground whitespace-nowrap tabular-nums max-md:p-0 max-md:text-xs max-md:text-muted-foreground max-md:whitespace-normal">
        {presentAuditTime(entry.createdAt)}
      </td>
      <td className="px-4 py-3 align-top text-[13px] font-semibold text-card-foreground max-md:p-0">
        {entry.actorUsername}
      </td>
      <td className="px-4 py-3 align-top text-[13px] text-card-foreground max-md:p-0">
        {presentAuditAction(entry.action)}
      </td>
      <td className="px-4 py-3 align-top text-[13px] text-muted-foreground break-words max-md:p-0">
        {target || EMPTY_TARGET_LABEL}
        {entry.detail ? <span className="block text-xs">{entry.detail}</span> : null}
      </td>
    </tr>
  );
}

export default function AuditLogPage() {
  const [page, setPage] = React.useState(FIRST_PAGE_INDEX);
  const { data, isLoading, isError } = useAuditLog({ page, size: PAGE_SIZE });

  const items = data?.items ?? [];
  const totalPages = data?.totalPages ?? 0;
  const totalElements = data?.totalElements ?? 0;

  return (
    <div className="@container relative flex h-full min-w-0 flex-1 flex-col box-border overflow-y-auto overflow-x-hidden scrollbar-thin-visible bg-dotted px-14 pt-6 pb-10 max-xl:px-4 sm:max-xl:px-8 max-md:h-auto max-md:overflow-visible max-md:pb-24 short:pt-6 short:pb-7">
      <div className="flex flex-wrap items-center gap-[10px] mb-1">
        <h1 className="font-display text-2xl text-accent [text-shadow:3px_3px_0_var(--text-shadow-on-page)] sm:text-3xl">
          Admin audit log
        </h1>
        <span className="inline-flex items-center gap-[5px] bg-destructive/15 text-destructive-ink font-display text-[10px] px-[11px] py-[5px] rounded-full">
          ADMIN
        </span>
      </div>
      <p className="text-[13px] text-muted-foreground mb-6">
        Every admin write action, newest first. The log is append-only.
      </p>

      {isLoading ? (
        <div className="flex flex-col gap-3" data-testid="audit-log-skeleton">
          <Skeleton className="h-10 w-full rounded-md" />
          <Skeleton className="h-10 w-full rounded-md" />
          <Skeleton className="h-10 w-full rounded-md" />
        </div>
      ) : isError ? (
        <div role="alert" className="text-destructive">Failed to load the audit log.</div>
      ) : items.length === 0 ? (
        <div className="text-muted-foreground">
          No admin actions are recorded yet.
        </div>
      ) : (
        <div className="min-w-0 w-full bg-card border-[3px] border-border-strong rounded-xl shadow-lg box-border overflow-x-auto max-md:overflow-visible">
          <table className="w-full border-collapse text-left max-md:block">
            <caption className="sr-only">Recorded admin write actions, newest first</caption>
            <thead className="max-md:hidden">
              <tr className="border-b-2 border-background">
                <th scope="col" className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.5px] text-muted-foreground">
                  Time
                </th>
                <th scope="col" className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.5px] text-muted-foreground">
                  Admin
                </th>
                <th scope="col" className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.5px] text-muted-foreground">
                  Action
                </th>
                <th scope="col" className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.5px] text-muted-foreground">
                  Target
                </th>
              </tr>
            </thead>
            <tbody className="max-md:block">
              {items.map((entry) => (
                <AuditRow key={entry.id} entry={entry} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > PAGE_STEP ? (
        <div className="mt-6 flex items-center gap-4">
          <button
            type="button"
            onClick={() => setPage((current) => Math.max(FIRST_PAGE_INDEX, current - PAGE_STEP))}
            disabled={page <= FIRST_PAGE_INDEX}
            className="font-sans font-semibold text-[13px] text-muted-foreground border-2 border-secondary rounded-full px-5 py-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            Previous
          </button>
          <span className="text-[13px] text-muted-foreground tabular-nums">
            Page {page + PAGE_STEP} of {totalPages} &middot; {totalElements} total
          </span>
          <button
            type="button"
            onClick={() => setPage((current) => Math.min(totalPages - PAGE_STEP, current + PAGE_STEP))}
            disabled={page >= totalPages - PAGE_STEP}
            className="font-sans font-semibold text-[13px] text-muted-foreground border-2 border-secondary rounded-full px-5 py-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            Next
          </button>
        </div>
      ) : null}
    </div>
  );
}
