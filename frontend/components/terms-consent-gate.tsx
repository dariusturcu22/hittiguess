"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { ModalSurface } from "@/components/modal-surface";
import { useLogout } from "@/hooks/generated/authentication-management/authentication-management";
import {
  getGetCurrentUserQueryKey,
  useAcceptCurrentTerms,
  useGetCurrentUser,
} from "@/hooks/generated/user-management/user-management";
import type { UserDetailDTO } from "@/hooks/models";

const CHECKBOX_ID = "consent-gate-accept-terms";

export function TermsConsentGate() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { mutate: logout, isPending: isLoggingOut } = useLogout({
    mutation: {
      onSuccess: () => {
        queryClient.clear();
        router.push("/login");
      },
    },
  });
  const { data: user } = useGetCurrentUser({ query: { retry: false } });
  const { mutate: acceptTerms, isPending } = useAcceptCurrentTerms({
    mutation: {
      onSuccess: () => {
        queryClient.setQueryData<UserDetailDTO>(getGetCurrentUserQueryKey(), (current) =>
          current ? { ...current, termsAcceptanceRequired: false } : current,
        );
      },
      onError: () => {
        toast.error("Could not save your acceptance. Try again.");
      },
    },
  });
  const [accepted, setAccepted] = useState(false);

  if (user?.termsAcceptanceRequired !== true) {
    return null;
  }

  return (
    <ModalSurface
      open
      onOpenChange={() => {}}
      title="Accept Terms to continue"
      width={460}
      footer={
        <>
          <button type="button" className="lib-btn lib-btn-secondary" disabled={isPending || isLoggingOut} onClick={() => logout()}>
            Log out
          </button>
          <button
            type="button"
            className="lib-btn lib-btn-primary"
            disabled={!accepted || isPending}
            onClick={() => acceptTerms()}
          >
            {isPending ? "Saving..." : "Accept and continue"}
          </button>
        </>
      }
    >
      <p className="lib-dialog-text">
        Before using hittiguess, confirm that you are at least 16 years old and accept the current Terms of Service and Privacy Policy.
      </p>
      <div className="mt-4 flex items-start gap-2.5">
        <input
          id={CHECKBOX_ID}
          type="checkbox"
          checked={accepted}
          onChange={(event) => setAccepted(event.target.checked)}
          className="mt-0.5 size-4 shrink-0 rounded border-2 border-border accent-primary"
        />
        <label htmlFor={CHECKBOX_ID} className="text-sm leading-relaxed text-card-foreground">
          I am at least 16 years old and accept the{" "}
          <Link href="/terms" className="underline underline-offset-2 hover:text-primary">
            Terms of Service
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="underline underline-offset-2 hover:text-primary">
            Privacy Policy
          </Link>
          .
        </label>
      </div>
    </ModalSurface>
  );
}
