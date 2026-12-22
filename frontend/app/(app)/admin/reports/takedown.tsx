"use client";

import React from "react";
import type { AxiosError } from "axios";
import { toast } from "sonner";

import { ModalSurface } from "@/components/modal-surface";
import { takedownTarget, useTakeDown } from "@/hooks/generated/admin-takedowns/admin-takedowns";
import {
  TakedownRequestTargetType,
  type TakedownRequestTargetType as TargetType,
} from "@/hooks/models/takedownRequestTargetType";
import { takedownReference } from "@/lib/takedown-reference";

const MAX_REASON_LENGTH = 300;
const FAILURE_MESSAGE = "Couldn't take that down. Try again.";

const PRESENTATION: Record<TargetType, { option: string; action: string; reference: string; warning: string; done: string }> = {
  PLAYLIST: {
    option: "Playlist",
    action: "Take down playlist",
    reference: "Playlist link or id",
    warning: "The playlist, its cover and its member list are deleted for everyone. Its songs stay in the catalog.",
    done: "Playlist taken down",
  },
  PROFILE_PICTURES: {
    option: "Profile pictures",
    action: "Remove pictures",
    reference: "Username",
    warning: "Every picture of this account is removed, in playlists and groups too.",
    done: "Pictures removed",
  },
  SONG: {
    option: "Song",
    action: "Take down song",
    reference: "Song link or id",
    warning: "The song card is deleted from the catalog and from every playlist.",
    done: "Song taken down",
  },
};

export interface TakedownSubject {
  targetType: TargetType;
  targetId: number;
  label: string;
}

function refusalMessage(error: unknown): string {
  return (error as AxiosError<{ message?: string }> | undefined)?.response?.data?.message ?? FAILURE_MESSAGE;
}

/** Mount only while a subject is chosen. A takedown cannot be undone, so it needs a recorded reason. */
export function TakedownDialog({
  subject,
  onClose,
  onDone,
}: {
  subject: TakedownSubject;
  onClose: () => void;
  onDone: () => void;
}) {
  const takeDownMutation = useTakeDown();
  const [reason, setReason] = React.useState("");
  const { action, warning, done } = PRESENTATION[subject.targetType];

  function confirm() {
    takeDownMutation.mutate(
      { data: { targetType: subject.targetType, targetId: subject.targetId, reason: reason.trim() } },
      {
        onSuccess: () => {
          toast.success(done);
          onDone();
        },
        onError: (error: unknown) => {
          toast.error(refusalMessage(error));
        },
      },
    );
  }

  return (
    <ModalSurface
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`${action}: ${subject.label || "Untitled"}?`}
      footer={
        <>
          <button type="button" className="lib-btn lib-btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="lib-btn lib-btn-danger-solid"
            disabled={!reason.trim() || takeDownMutation.isPending}
            onClick={confirm}
          >
            {action}
          </button>
        </>
      }
    >
      <p className="lib-dialog-text">{warning} This cannot be undone.</p>
      <label className="lib-label">
        Reason or notice reference
        <textarea
          className="edit-textarea"
          value={reason}
          maxLength={MAX_REASON_LENGTH}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
    </ModalSurface>
  );
}

export function TakedownButton({
  subject,
  className,
  onDone,
}: {
  subject: TakedownSubject;
  className: string;
  onDone: () => void;
}) {
  const [isOpen, setIsOpen] = React.useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setIsOpen(true)}>
        {PRESENTATION[subject.targetType].action}
      </button>
      {isOpen ? (
        <TakedownDialog
          subject={subject}
          onClose={() => setIsOpen(false)}
          onDone={() => {
            setIsOpen(false);
            onDone();
          }}
        />
      ) : null}
    </>
  );
}

const FIELD_CLASSES =
  "w-full box-border bg-background border-2 border-secondary rounded-md px-[14px] py-3 font-sans text-sm text-card-foreground";
const LABEL_CLASSES = "flex flex-col gap-1.5 text-[11px] font-semibold uppercase tracking-[0.5px] text-muted-foreground";

/** For notices that arrive by email: find the content by link, id or username, then take it down. */
export function TakedownForm() {
  const [targetType, setTargetType] = React.useState<TargetType>(TakedownRequestTargetType.PLAYLIST);
  const [reference, setReference] = React.useState("");
  const [subject, setSubject] = React.useState<TakedownSubject | null>(null);
  const [isFinding, setIsFinding] = React.useState(false);

  async function find(event: React.FormEvent) {
    event.preventDefault();
    setIsFinding(true);
    try {
      const found = await takedownTarget({ targetType, reference: takedownReference(targetType, reference) });
      setSubject({ targetType, targetId: found.targetId, label: found.label });
    } catch (error) {
      toast.error(refusalMessage(error));
    } finally {
      setIsFinding(false);
    }
  }

  return (
    <form
      onSubmit={find}
      className="flex w-full max-w-[520px] flex-col gap-4 bg-card border-[3px] border-border-strong rounded-xl shadow-lg box-border px-[22px] py-5"
    >
      <label className={LABEL_CLASSES}>
        What to take down
        <select
          className={`${FIELD_CLASSES} font-semibold normal-case tracking-normal`}
          value={targetType}
          onChange={(event) => setTargetType(event.target.value as TargetType)}
        >
          {Object.values(TakedownRequestTargetType).map((type) => (
            <option key={type} value={type}>
              {PRESENTATION[type].option}
            </option>
          ))}
        </select>
      </label>
      <label className={LABEL_CLASSES}>
        {PRESENTATION[targetType].reference}
        <input
          type="text"
          className={`${FIELD_CLASSES} normal-case tracking-normal`}
          value={reference}
          onChange={(event) => setReference(event.target.value)}
        />
      </label>
      <button type="submit" className="lib-btn lib-btn-primary self-start" disabled={!reference.trim() || isFinding}>
        Find
      </button>
      {subject ? (
        <TakedownDialog
          subject={subject}
          onClose={() => setSubject(null)}
          onDone={() => {
            setSubject(null);
            setReference("");
          }}
        />
      ) : null}
    </form>
  );
}
