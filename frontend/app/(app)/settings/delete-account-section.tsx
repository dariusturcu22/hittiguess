"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ModalSurface } from "@/components/modal-surface";
import {
  useDeleteUser,
  useGetCurrentUser,
} from "@/hooks/generated/user-management/user-management";
import { extractErrorMessage } from "@/lib/extract-error-message";
import { AccountRowText } from "./account-row";

const DETAIL_ID = "delete-account-detail";
const DELETE_FALLBACK_ERROR = "Couldn't delete your account.";

export function DeleteAccountSection() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: currentUser } = useGetCurrentUser();
  const deleteUserMutation = useDeleteUser();

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = React.useState(false);
  const [deleteConfirmationInput, setDeleteConfirmationInput] = React.useState("");
  const [deleteErrorMessage, setDeleteErrorMessage] = React.useState<string | null>(null);

  const currentUsername = currentUser?.username ?? "";
  const isDeleteConfirmationMatching =
    Boolean(currentUsername) && deleteConfirmationInput.trim() === currentUsername.trim();
  const isConfirmationInvalid =
    deleteConfirmationInput.length > 0 && !isDeleteConfirmationMatching;

  function handleConfirmDeleteAccount() {
    setDeleteErrorMessage(null);

    deleteUserMutation.mutate(undefined, {
      onSuccess: () => {
        setIsDeleteDialogOpen(false);
        document.cookie = "session_hint=; path=/; max-age=0; SameSite=Lax";
        queryClient.clear();
        toast.success("Account deleted");
        router.push("/");
      },
      onError: (error) => {
        setDeleteErrorMessage(extractErrorMessage(error, DELETE_FALLBACK_ERROR));
      },
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setDeleteErrorMessage(null);
          setDeleteConfirmationInput("");
          setIsDeleteDialogOpen(true);
        }}
        aria-label="Delete account"
        aria-describedby={DETAIL_ID}
        className="set-row is-danger"
      >
        <AccountRowText icon={Trash2} title="Delete account" detail="This cannot be undone" detailId={DETAIL_ID} />
        <ChevronRight className="set-row-chevron" aria-hidden="true" />
      </button>

      <ModalSurface
        open={isDeleteDialogOpen}
        onOpenChange={(isOpen) => {
          if (isOpen || !deleteUserMutation.isPending) setIsDeleteDialogOpen(isOpen);
        }}
        title="Delete account"
        width={384}
      >
        <p className="lib-dialog-text set-prose">
          Removes your playlists, songs and game history for good. This cannot be undone. Type{" "}
          <b className="set-delete-name">{currentUsername}</b> to confirm.
        </p>

        <span className={`lib-field set-text-field ${isConfirmationInvalid ? "is-invalid" : ""}`}>
          <input
            id="confirm-username-input"
            aria-label="Confirm username to delete account"
            type="text"
            autoComplete="off"
            autoFocus
            value={deleteConfirmationInput}
            onChange={(event) => setDeleteConfirmationInput(event.target.value)}
            placeholder={currentUsername}
            aria-invalid={isConfirmationInvalid}
            aria-describedby={deleteErrorMessage ? "delete-account-error" : undefined}
          />
        </span>

        {deleteErrorMessage ? (
          <p id="delete-account-error" role="alert" className="set-dialog-error">
            {deleteErrorMessage}
          </p>
        ) : null}

        <div className="lib-dialog-actions">
          <button
            type="button"
            disabled={deleteUserMutation.isPending}
            onClick={() => setIsDeleteDialogOpen(false)}
            className="lib-btn lib-btn-secondary"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!isDeleteConfirmationMatching || deleteUserMutation.isPending}
            onClick={handleConfirmDeleteAccount}
            className="lib-btn lib-btn-danger-solid set-delete-confirm"
          >
            {deleteUserMutation.isPending ? "Deleting..." : "Delete account"}
          </button>
        </div>
      </ModalSurface>
    </>
  );
}
