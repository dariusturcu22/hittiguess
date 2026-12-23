"use client";

import * as React from "react";
import type { AxiosError } from "axios";
import { toast } from "sonner";

import { ModalSurface } from "@/components/modal-surface";
import { Button } from "@/components/shadcn/button";
import { Input } from "@/components/shadcn/input";
import {
  useDeleteSuspendedAccount,
  useExportSuspendedAccountData,
  useVerifySuspendedTwoFactor,
} from "@/hooks/generated/suspended-account-data/suspended-account-data";
import { downloadPersonalData } from "@/lib/download-personal-data";

const UNAUTHORIZED_STATUS = 401;
const EXPIRED_MESSAGE = "This sign-in expired. Log in again.";
const INVALID_CODE_MESSAGE = "Invalid verification code. Try again.";
const DOWNLOAD_FAILED_MESSAGE = "Couldn't download your data.";
const DELETE_FAILED_MESSAGE = "Couldn't delete your account.";

/** How far a suspended account has proven its identity. */
export type SuspendedAccess = { accountDataToken: string } | { twoFactorPendingToken: string };

function failureMessage(error: unknown, expiredMessage: string, fallback: string): string {
  const response = (error as AxiosError<{ message?: string }> | undefined)?.response;
  if (response?.status === UNAUTHORIZED_STATUS) return expiredMessage;
  return response?.data?.message ?? fallback;
}

function TwoFactorStep({ pendingToken, onVerified }: { pendingToken: string; onVerified: (access: SuspendedAccess) => void }) {
  const [code, setCode] = React.useState("");
  const { mutate, isPending } = useVerifySuspendedTwoFactor({
    mutation: {
      onSuccess: ({ accountDataToken }) => {
        if (accountDataToken) onVerified({ accountDataToken });
      },
      onError: (error) => toast.error(failureMessage(error, INVALID_CODE_MESSAGE, INVALID_CODE_MESSAGE)),
    },
  });

  return (
    <form
      method="post"
      className="w-full space-y-[18px]"
      onSubmit={(event) => {
        event.preventDefault();
        mutate({ data: { pendingToken, code: code.trim() } });
      }}
    >
      <label className="text-[13px] font-semibold text-muted-foreground block">
        Authentication or backup code
        <Input autoComplete="one-time-code" autoFocus className="pub-input mt-1.5" value={code} onChange={(event) => setCode(event.target.value)} />
      </label>
      <Button type="submit" className="pub-btn pub-btn-primary pub-btn-wide" disabled={isPending || !code.trim()}>
        {isPending ? "Verifying..." : "Continue"}
      </Button>
    </form>
  );
}

function AccountDataStep({ accountDataToken, onDeleted }: { accountDataToken: string; onDeleted: () => void }) {
  const [isConfirming, setIsConfirming] = React.useState(false);
  const exportMutation = useExportSuspendedAccountData({
    mutation: {
      onSuccess: (exportData) => {
        downloadPersonalData(exportData);
        toast.success("Downloaded");
      },
      onError: (error) => toast.error(failureMessage(error, EXPIRED_MESSAGE, DOWNLOAD_FAILED_MESSAGE)),
    },
  });
  const deleteMutation = useDeleteSuspendedAccount({
    mutation: {
      onSuccess: () => {
        toast.success("Account deleted");
        onDeleted();
      },
      onError: (error) => {
        setIsConfirming(false);
        toast.error(failureMessage(error, EXPIRED_MESSAGE, DELETE_FAILED_MESSAGE));
      },
    },
  });

  return (
    <div className="w-full space-y-3">
      <Button type="button" className="pub-btn pub-btn-primary pub-btn-wide" disabled={exportMutation.isPending} onClick={() => exportMutation.mutate({ data: { accountDataToken } })}>
        {exportMutation.isPending ? "Preparing..." : "Download my data"}
      </Button>
      <Button type="button" className="pub-btn pub-btn-danger pub-btn-wide" onClick={() => setIsConfirming(true)}>
        Delete account
      </Button>
      {isConfirming ? (
        <ModalSurface
          open
          onOpenChange={setIsConfirming}
          title="Delete account?"
          footer={
            <>
              <button type="button" className="lib-btn lib-btn-secondary" onClick={() => setIsConfirming(false)}>
                Cancel
              </button>
              <button type="button" className="lib-btn lib-btn-danger-solid" disabled={deleteMutation.isPending} onClick={() => deleteMutation.mutate({ data: { accountDataToken } })}>
                {deleteMutation.isPending ? "Deleting..." : "Delete for good"}
              </button>
            </>
          }
        >
          <p className="lib-dialog-text">Your account and its data are removed. This cannot be undone.</p>
        </ModalSurface>
      ) : null}
    </div>
  );
}

export function SuspendedAccountPanel({
  access,
  onAccessChange,
}: {
  access: SuspendedAccess;
  onAccessChange: (access: SuspendedAccess | null) => void;
}) {
  return (
    <>
      <div className="w-full text-center">
        <h1 className="pub-h1 text-[28px]">Your data</h1>
        <p className="pub-prose text-muted-foreground text-sm mt-2 mx-auto">
          This account is suspended. You can still download your data or delete the account.
        </p>
      </div>
      {"accountDataToken" in access ? (
        <AccountDataStep accountDataToken={access.accountDataToken} onDeleted={() => onAccessChange(null)} />
      ) : (
        <TwoFactorStep pendingToken={access.twoFactorPendingToken} onVerified={onAccessChange} />
      )}
      <Button type="button" variant="ghost" className="w-full text-xs text-muted-foreground" onClick={() => onAccessChange(null)}>
        Back to login
      </Button>
    </>
  );
}
