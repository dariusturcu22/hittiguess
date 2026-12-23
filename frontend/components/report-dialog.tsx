"use client";

import * as React from "react";
import { toast } from "sonner";

import { ModalSurface } from "@/components/modal-surface";
import {
  useReportChatMessage,
  useReportPlaylist,
  useReportUser,
} from "@/hooks/generated/content-reports/content-reports";

export type ReportTarget =
  | { type: "playlist"; playlistId: number; name: string }
  | { type: "user"; userId: number; name: string }
  | { type: "message"; groupId: number; messageId: number; name: string };

export const GUEST_AUTH_PROVIDER = "GUEST";
const MAX_REPORT_LENGTH = 1000;
const CONFLICT_STATUS = 409;
const TOO_MANY_REQUESTS_STATUS = 429;

function reportErrorMessage(error: unknown): string {
  const response = (error as { response?: { status?: number; data?: { message?: string } } } | null)?.response;
  const isExplained = response?.status === CONFLICT_STATUS || response?.status === TOO_MANY_REQUESTS_STATUS;
  if (isExplained && response?.data?.message) return response.data.message;
  if (response?.status === TOO_MANY_REQUESTS_STATUS) return "Too many reports. Try again later.";
  return "Couldn't send that report. Try again.";
}

function reportTitle(target: ReportTarget): string {
  return target.type === "message" ? `Report message from ${target.name}` : `Report ${target.name}`;
}

/** Mount only while a target is chosen; closing it discards the typed text. */
export function ReportDialog({ target, onClose }: { target: ReportTarget; onClose: () => void }) {
  const [message, setMessage] = React.useState("");
  const reportPlaylist = useReportPlaylist();
  const reportUser = useReportUser();
  const reportChatMessage = useReportChatMessage();
  const isSending = reportPlaylist.isPending || reportUser.isPending || reportChatMessage.isPending;

  function send() {
    const data = { message: message.trim() };
    const handlers = {
      onSuccess: () => {
        toast.success("Report sent");
        onClose();
      },
      onError: (error: unknown) => {
        toast.error(reportErrorMessage(error));
      },
    };
    if (target.type === "playlist") {
      reportPlaylist.mutate({ playlistId: target.playlistId, data }, handlers);
    } else if (target.type === "user") {
      reportUser.mutate({ userId: target.userId, data }, handlers);
    } else {
      reportChatMessage.mutate({ groupId: target.groupId, messageId: target.messageId, data }, handlers);
    }
  }

  return (
    <ModalSurface
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={reportTitle(target)}
      footer={
        <>
          <button type="button" className="lib-btn lib-btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="lib-btn lib-btn-primary"
            disabled={!message.trim() || isSending}
            onClick={send}
          >
            {isSending ? "Sending..." : "Send report"}
          </button>
        </>
      }
    >
      <label className="lib-label">
        What is wrong?
        <textarea
          className="edit-textarea"
          value={message}
          maxLength={MAX_REPORT_LENGTH}
          onChange={(event) => setMessage(event.target.value)}
        />
      </label>
    </ModalSurface>
  );
}
