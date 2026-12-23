"use client";

import React from "react";
import type { AxiosError } from "axios";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { ModalSurface } from "@/components/modal-surface";
import {
  getSuspendedAccountsQueryKey,
  useSuspendAccount,
  useSuspendedAccounts,
  useUnsuspendAccount,
} from "@/hooks/generated/admin-accounts/admin-accounts";

const FAILURE_MESSAGE = "Couldn't update that account. Try again.";

function refusalMessage(error: unknown): string {
  return (error as AxiosError<{ message?: string }> | undefined)?.response?.data?.message ?? FAILURE_MESSAGE;
}

function useSuspensionHandlers(onChanged: () => void) {
  const queryClient = useQueryClient();
  return (successMessage: string) => ({
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: getSuspendedAccountsQueryKey() });
      onChanged();
      toast.success(successMessage);
    },
    onError: (error: unknown) => {
      toast.error(refusalMessage(error));
    },
  });
}

export function SuspendAccountButton({
  accountId,
  username,
  className,
  onSuspended,
}: {
  accountId: number;
  username: string;
  className: string;
  onSuspended: () => void;
}) {
  const suspendMutation = useSuspendAccount();
  const handlers = useSuspensionHandlers(onSuspended);
  const [isConfirming, setIsConfirming] = React.useState(false);

  function confirm() {
    const { onSuccess, onError } = handlers("Account suspended");
    suspendMutation.mutate(
      { userId: accountId },
      {
        onSuccess: () => {
          setIsConfirming(false);
          onSuccess();
        },
        onError,
      },
    );
  }

  return (
    <>
      <button type="button" className={className} disabled={suspendMutation.isPending} onClick={() => setIsConfirming(true)}>
        Suspend account
      </button>
      {isConfirming ? (
        <ModalSurface
          open
          onOpenChange={setIsConfirming}
          title={`Suspend ${username}?`}
          footer={
            <>
              <button type="button" className="lib-btn lib-btn-secondary" onClick={() => setIsConfirming(false)}>
                Cancel
              </button>
              <button type="button" className="lib-btn lib-btn-danger-solid" disabled={suspendMutation.isPending} onClick={confirm}>
                Suspend account
              </button>
            </>
          }
        >
          <p className="lib-dialog-text">
            The account is signed out everywhere and cannot sign in until the suspension is lifted. Its content stays.
          </p>
        </ModalSurface>
      ) : null}
    </>
  );
}

export function SuspendedAccounts({ onChanged }: { onChanged: () => void }) {
  const { data: accounts, isError } = useSuspendedAccounts();
  const unsuspendMutation = useUnsuspendAccount();
  const handlers = useSuspensionHandlers(onChanged);

  if (isError) {
    return <div role="alert" className="text-destructive">Failed to load the suspended accounts.</div>;
  }
  if (!accounts?.length) {
    return null;
  }

  return (
    <section
      aria-labelledby="suspended-accounts-heading"
      className="mt-6 shrink-0 bg-card border-[3px] border-border-strong rounded-xl shadow-lg box-border px-[18px] py-4"
    >
      <h2 id="suspended-accounts-heading" className="font-display text-base text-card-foreground mb-1">
        Suspended accounts
      </h2>
      <ul>
        {accounts.map((account) => (
          <li key={account.userId} className="flex flex-wrap items-center gap-3 py-[9px] border-b border-secondary last:border-b-0">
            <span className="flex-1 min-w-0">
              <span className="block text-sm text-card-foreground truncate">{account.username}</span>
              <span className="block text-xs text-muted-foreground tabular-nums">
                {account.guest ? "Guest · " : ""}since {new Date(account.suspendedAt).toLocaleDateString()}
              </span>
            </span>
            <button
              type="button"
              className="lib-btn lib-btn-secondary"
              disabled={unsuspendMutation.isPending}
              aria-label={`Lift suspension of ${account.username}`}
              onClick={() => unsuspendMutation.mutate({ userId: account.userId }, handlers("Suspension lifted"))}
            >
              Lift suspension
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
