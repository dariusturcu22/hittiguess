"use client";

import { useState } from "react";

import { Button } from "@/components/shadcn/button";
import { useResendVerification } from "@/hooks/generated/authentication-management/authentication-management";
import { resendVerificationErrorMessage } from "@/lib/login-error";

const EMAIL_SENT_MESSAGE = "We sent a new link.";

/** Sends the verification email again and says beside the button how that went. */
export function ResendVerification({ email }: { email: string }) {
  const [resultMessage, setResultMessage] = useState("");
  const { mutate: resendVerification, isPending } = useResendVerification({
    mutation: {
      onSuccess: () => setResultMessage(EMAIL_SENT_MESSAGE),
      onError: (error) => setResultMessage(resendVerificationErrorMessage(error)),
    },
  });

  function resend() {
    setResultMessage("");
    resendVerification({ data: { email } });
  }

  return (
    <div className="text-center text-[13px] text-muted-foreground">
      <Button type="button" variant="link" className="h-auto p-0 text-[13px]" disabled={isPending} onClick={resend}>
        {isPending ? "Sending..." : "Send the email again"}
      </Button>
      <p role="status">{resultMessage}</p>
    </div>
  );
}
