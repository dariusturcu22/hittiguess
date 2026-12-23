"use client";

import React from "react";
import { toast } from "sonner";

import { ModalSurface } from "@/components/modal-surface";
import { Skeleton } from "@/components/shadcn/skeleton";
import {
  useContentQueue,
  useDeleteChatMessage,
  useDismissContent,
  useHidePlaylist,
  useResolveContent,
} from "@/hooks/generated/admin-content-report-review/admin-content-report-review";
import type { AdminContentReportItemDTO } from "@/hooks/models/adminContentReportItemDTO";
import type { AdminContentReportItemDTOTargetType as TargetType } from "@/hooks/models/adminContentReportItemDTOTargetType";
import { pluralize } from "@/lib/pluralize";
import { safeAvatarPreviewUrl } from "@/lib/safe-avatar-url";
import { SuspendAccountButton, SuspendedAccounts } from "./account-suspension";
import { ChatMutedAccounts, MuteChatButton } from "./chat-mute";
import { TakedownButton } from "./takedown";

const TARGET_PRESENTATION: Record<TargetType, { chip: string; chipClassName: string; owner: string }> = {
  PLAYLIST: { chip: "PLAYLIST", chipClassName: "bg-primary/20 text-primary", owner: "Owner" },
  USER: { chip: "PERSON", chipClassName: "bg-accent/20 text-accent", owner: "Account" },
  CHAT_MESSAGE: { chip: "CHAT", chipClassName: "bg-destructive/20 text-destructive", owner: "Sent by" },
};

type Removal = "HIDE_PLAYLIST" | "DELETE_MESSAGE";

const REMOVAL_PRESENTATION: Record<Removal, { action: string; title: string; warning: string; done: string }> = {
  HIDE_PLAYLIST: {
    action: "Hide from Explore",
    title: "Hide this playlist?",
    warning: "Explore stops listing it and nobody new can save it. This cannot be undone here.",
    done: "Playlist hidden",
  },
  DELETE_MESSAGE: {
    action: "Delete message",
    title: "Delete this message?",
    warning: "The message is removed for everyone. This cannot be undone.",
    done: "Message deleted",
  },
};

function removalFor(item: AdminContentReportItemDTO): Removal | null {
  if (!item.targetExists) return null;
  if (item.targetType === "PLAYLIST") return "HIDE_PLAYLIST";
  if (item.targetType === "CHAT_MESSAGE") return "DELETE_MESSAGE";
  return null;
}

function takedownTypeFor(item: AdminContentReportItemDTO): "PLAYLIST" | "PROFILE_PICTURES" | null {
  if (!item.targetExists) return null;
  if (item.targetType === "PLAYLIST") return "PLAYLIST";
  return item.targetType === "USER" && item.pictureUrls.length > 0 ? "PROFILE_PICTURES" : null;
}

function itemKey(item: AdminContentReportItemDTO): string {
  return `${item.targetType}:${item.targetId}`;
}

function reportDate(createdAt: string): string {
  return new Date(createdAt).toLocaleDateString();
}

function TargetChip({ targetType }: { targetType: TargetType }) {
  const { chip, chipClassName } = TARGET_PRESENTATION[targetType];
  return (
    <span className={`font-display text-[9px] leading-none px-[9px] py-1 rounded-full whitespace-nowrap shrink-0 ${chipClassName}`}>
      {chip}
    </span>
  );
}

const PRIMARY_BUTTON_CLASSES =
  "w-full flex-1 font-display text-[13px] text-primary-foreground bg-primary py-[13px] px-4 rounded-full shadow-sm box-border cursor-pointer text-center disabled:opacity-60 disabled:cursor-not-allowed";
const SECONDARY_BUTTON_CLASSES =
  "w-full flex-1 text-center py-[13px] px-4 rounded-full border-2 border-secondary font-sans font-semibold text-[13px] text-muted-foreground cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed";

const PAGE_BUTTON_CLASSES =
  "font-sans font-semibold text-[13px] text-muted-foreground border-2 border-secondary rounded-full px-5 py-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed";

const UPLOADED_AVATAR_PATH = /^\/api\/users\/\d+\/avatar$/;

function picturePreviewUrl(rawUrl: string): string | null {
  const trimmedUrl = rawUrl.trim();
  if (UPLOADED_AVATAR_PATH.test(trimmedUrl)) {
    return `${process.env.NEXT_PUBLIC_API_URL ?? ""}${trimmedUrl}`;
  }
  return safeAvatarPreviewUrl(trimmedUrl);
}

function ContentDetail({ item, onClosed }: { item: AdminContentReportItemDTO; onClosed: () => void }) {
  const resolveMutation = useResolveContent();
  const dismissMutation = useDismissContent();
  const hideMutation = useHidePlaylist();
  const deleteMutation = useDeleteChatMessage();
  const [isConfirming, setIsConfirming] = React.useState(false);
  const isBusy =
    resolveMutation.isPending || dismissMutation.isPending || hideMutation.isPending || deleteMutation.isPending;
  const removal = removalFor(item);
  const takedownType = takedownTypeFor(item);
  const pictures = item.pictureUrls.flatMap((url) => picturePreviewUrl(url) ?? []);

  function handlers(successMessage: string) {
    return {
      onSuccess: () => {
        setIsConfirming(false);
        onClosed();
        toast.success(successMessage);
      },
      onError: () => {
        toast.error("Couldn't update that report. Try again.");
      },
    };
  }

  function confirmRemoval() {
    if (removal === "HIDE_PLAYLIST") {
      hideMutation.mutate({ playlistId: item.targetId }, handlers(REMOVAL_PRESENTATION.HIDE_PLAYLIST.done));
    } else if (removal === "DELETE_MESSAGE") {
      deleteMutation.mutate({ messageId: item.targetId }, handlers(REMOVAL_PRESENTATION.DELETE_MESSAGE.done));
    }
  }

  const target = { targetType: item.targetType, targetId: item.targetId };

  return (
    <div className="flex-1 min-w-0 bg-card border-[3px] border-border-strong rounded-xl shadow-lg box-border px-[30px] py-[26px] overflow-y-auto scrollbar-thin-visible contain-size @max-3xl:contain-none max-xl:px-4 max-xl:py-5 sm:max-xl:px-6">
      <div className="flex flex-wrap items-center gap-[10px] mb-1">
        <div className="min-w-0 break-words font-display text-[22px] text-card-foreground">{item.label || "Untitled"}</div>
        <TargetChip targetType={item.targetType} />
      </div>
      <div className="text-[13px] text-muted-foreground mb-[22px] break-words">
        {item.ownerUsername ? <span className="block">{TARGET_PRESENTATION[item.targetType].owner} {item.ownerUsername}</span> : null}
        {item.detail ? <span className="block">{item.targetType === "PLAYLIST" ? "Description" : "Shown as"}: {item.detail}</span> : null}
        {item.targetExists ? null : <span className="block">It no longer exists.</span>}
      </div>

      {pictures.length > 0 ? (
        <div className="flex flex-wrap gap-3 mb-[22px]">
          {pictures.map((url) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={url} src={url} alt="Reported picture" className="size-16 rounded-full object-cover" />
          ))}
        </div>
      ) : null}

      <ul aria-label="Reports" className="bg-background rounded-md px-5 py-2 mb-[22px]">
        {item.reports.map((report, index) => (
          <li key={`${report.createdAt}-${index}`} className="py-[9px] border-b border-secondary text-[13px] text-card-foreground break-words last:border-b-0">
            <span className="block text-xs text-muted-foreground tabular-nums">{reportDate(report.createdAt)}</span>
            {report.message}
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-3 @sm:flex-row">
        {removal ? (
          <button type="button" className={PRIMARY_BUTTON_CLASSES} disabled={isBusy} onClick={() => setIsConfirming(true)}>
            {REMOVAL_PRESENTATION[removal].action}
          </button>
        ) : (
          <button type="button" className={PRIMARY_BUTTON_CLASSES} disabled={isBusy} onClick={() => resolveMutation.mutate(target, handlers("Marked as handled"))}>
            Mark handled
          </button>
        )}
        <button type="button" className={SECONDARY_BUTTON_CLASSES} disabled={isBusy} onClick={() => dismissMutation.mutate(target, handlers("Report dismissed"))}>
          Dismiss report
        </button>
      </div>

      {takedownType ? (
        <div className="mt-3 flex">
          <TakedownButton
            subject={{ targetType: takedownType, targetId: item.targetId, label: item.label }}
            className={SECONDARY_BUTTON_CLASSES}
            onDone={onClosed}
          />
        </div>
      ) : null}

      {item.accountId != null && !item.accountChatMuted ? (
        <div className="mt-3 flex">
          <MuteChatButton accountId={item.accountId} className={SECONDARY_BUTTON_CLASSES} onMuted={onClosed} />
        </div>
      ) : null}
      {item.accountChatMuted ? <p className="mt-4 text-[13px] text-muted-foreground">Chat is muted for the account behind this.</p> : null}

      {item.accountSuspended ? (
        <p className="mt-4 text-[13px] text-muted-foreground">The account behind this is suspended.</p>
      ) : item.accountId != null ? (
        <div className="mt-3 flex">
          <SuspendAccountButton
            accountId={item.accountId}
            username={item.ownerUsername ?? item.label}
            className={SECONDARY_BUTTON_CLASSES}
            onSuspended={onClosed}
          />
        </div>
      ) : null}

      {removal && isConfirming ? (
        <ModalSurface
          open
          onOpenChange={setIsConfirming}
          title={REMOVAL_PRESENTATION[removal].title}
          footer={
            <>
              <button type="button" className="lib-btn lib-btn-secondary" onClick={() => setIsConfirming(false)}>
                Cancel
              </button>
              <button type="button" className="lib-btn lib-btn-danger-solid" disabled={isBusy} onClick={confirmRemoval}>
                {REMOVAL_PRESENTATION[removal].action}
              </button>
            </>
          }
        >
          <p className="lib-dialog-text">{REMOVAL_PRESENTATION[removal].warning}</p>
        </ModalSurface>
      ) : null}
    </div>
  );
}

const PAGE_SIZE = 20;
const FIRST_PAGE_INDEX = 0;

export function ContentReportQueue() {
  const [page, setPage] = React.useState(FIRST_PAGE_INDEX);
  const { data, isLoading, isError, refetch } = useContentQueue({ page, size: PAGE_SIZE });
  const [selectedKey, setSelectedKey] = React.useState<string | null>(null);

  const items = data?.items ?? [];
  const totalPages = data?.totalPages ?? 0;
  const lastPage = Math.max(FIRST_PAGE_INDEX, totalPages - 1);
  // Closing the only item of the last page leaves that page past the end.
  if (data && page > lastPage) setPage(lastPage);
  const selectedItem = items.find((item) => itemKey(item) === selectedKey) ?? items.at(0) ?? null;

  function renderQueue() {
    if (isLoading) {
      return (
        <div className="flex flex-col gap-6 flex-1 min-h-[440px] @3xl:flex-row" data-testid="content-queue-skeleton">
          <Skeleton className="h-[200px] w-full shrink-0 rounded-xl @3xl:h-auto @3xl:w-[clamp(320px,42%,500px)]" />
          <Skeleton className="min-h-[200px] flex-1 min-w-0 rounded-xl" />
        </div>
      );
    }
    if (isError) {
      return <div role="alert" className="text-destructive">Failed to load the content reports.</div>;
    }
    if (items.length === 0) {
      return <div className="text-muted-foreground">No reported content. Nothing needs attention right now.</div>;
    }

    return (
      <div className="flex gap-6 flex-1 min-h-[440px] min-w-0 animate-in fade-in-0 duration-200 @max-3xl:flex-col @max-3xl:min-h-0">
        <div className="w-[clamp(320px,42%,500px)] shrink-0 min-w-0 bg-card border-[3px] border-border-strong rounded-xl shadow-lg box-border overflow-hidden flex flex-col @max-3xl:max-h-[360px] @max-3xl:w-full">
          <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin-visible contain-size @max-3xl:contain-none">
            {items.map((item) => (
              <button
                key={itemKey(item)}
                type="button"
                aria-current={selectedItem === item}
                onClick={() => setSelectedKey(itemKey(item))}
                className={`flex w-full items-center gap-[14px] px-[18px] py-[13px] border-b-2 border-background text-left last:border-b-0 cursor-pointer ${
                  selectedItem === item ? "bg-accent/10" : ""
                }`}
              >
                <TargetChip targetType={item.targetType} />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm text-card-foreground truncate">{item.label || "Untitled"}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground truncate">
                    {pluralize(item.reports.length, "report")} · since {reportDate(item.oldestReportAt)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>

        {selectedItem ? (
          <ContentDetail
            key={itemKey(selectedItem)}
            item={selectedItem}
            onClosed={() => {
              setSelectedKey(null);
              void refetch();
            }}
          />
        ) : null}
      </div>
    );
  }

  function goToPage(nextPage: number) {
    setSelectedKey(null);
    setPage(nextPage);
  }

  return (
    <>
      {renderQueue()}
      {totalPages > 1 ? (
        <nav aria-label="Report queue pages" className="mt-4 flex items-center gap-4">
          <button type="button" className={PAGE_BUTTON_CLASSES} disabled={page <= FIRST_PAGE_INDEX} onClick={() => goToPage(page - 1)}>
            Previous
          </button>
          <span className="text-[13px] text-muted-foreground tabular-nums">
            Page {page + 1} of {totalPages}
          </span>
          <button type="button" className={PAGE_BUTTON_CLASSES} disabled={page >= lastPage} onClick={() => goToPage(page + 1)}>
            Next
          </button>
        </nav>
      ) : null}
      <SuspendedAccounts onChanged={() => void refetch()} />
      <ChatMutedAccounts onChanged={() => void refetch()} />
    </>
  );
}
