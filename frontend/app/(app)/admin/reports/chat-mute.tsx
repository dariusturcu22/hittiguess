"use client";

import React from "react";
import type { AxiosError } from "axios";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  getChatMutedAccountsQueryKey,
  useChatMutedAccounts,
  useMuteAccountChat,
  useUnmuteAccountChat,
} from "@/hooks/generated/admin-accounts/admin-accounts";

const FAILURE_MESSAGE = "Couldn't update that account. Try again.";

function refusalMessage(error: unknown): string {
  return (error as AxiosError<{ message?: string }> | undefined)?.response?.data?.message ?? FAILURE_MESSAGE;
}

function useChatMuteHandlers(onChanged: () => void) {
  const queryClient = useQueryClient();
  return (successMessage: string) => ({
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: getChatMutedAccountsQueryKey() });
      onChanged();
      toast.success(successMessage);
    },
    onError: (error: unknown) => {
      toast.error(refusalMessage(error));
    },
  });
}

export function MuteChatButton({ accountId, className, onMuted }: { accountId: number; className: string; onMuted: () => void }) {
  const muteMutation = useMuteAccountChat();
  const handlers = useChatMuteHandlers(onMuted);

  return (
    <button
      type="button"
      className={className}
      disabled={muteMutation.isPending}
      onClick={() => muteMutation.mutate({ userId: accountId }, handlers("Chat muted"))}
    >
      Mute chat
    </button>
  );
}

export function ChatMutedAccounts({ onChanged }: { onChanged: () => void }) {
  const { data: accounts, isError } = useChatMutedAccounts();
  const unmuteMutation = useUnmuteAccountChat();
  const handlers = useChatMuteHandlers(onChanged);

  if (isError) {
    return <div role="alert" className="text-destructive">Failed to load the muted accounts.</div>;
  }
  if (!accounts?.length) {
    return null;
  }

  return (
    <section
      aria-labelledby="chat-muted-accounts-heading"
      className="mt-6 shrink-0 bg-card border-[3px] border-border-strong rounded-xl shadow-lg box-border px-[18px] py-4"
    >
      <h2 id="chat-muted-accounts-heading" className="font-display text-base text-card-foreground mb-1">
        Muted in chat
      </h2>
      <ul>
        {accounts.map((account) => (
          <li key={account.userId} className="flex flex-wrap items-center gap-3 py-[9px] border-b border-secondary last:border-b-0">
            <span className="flex-1 min-w-0 text-sm text-card-foreground truncate">
              {account.username}
              {account.guest ? <span className="text-xs text-muted-foreground"> · Guest</span> : null}
            </span>
            <button
              type="button"
              className="lib-btn lib-btn-secondary"
              disabled={unmuteMutation.isPending}
              aria-label={`Unmute chat of ${account.username}`}
              onClick={() => unmuteMutation.mutate({ userId: account.userId }, handlers("Chat unmuted"))}
            >
              Unmute
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
