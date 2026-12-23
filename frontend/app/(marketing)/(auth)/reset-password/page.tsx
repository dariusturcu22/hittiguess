"use client";

import { useState } from "react";
import Link from "next/link";

import { Button } from "@/components/shadcn/button";
import { PasswordInput } from "@/components/password-input";
import { Label } from "@/components/shadcn/label";
import { IconArrowLeft, IconLock } from "@tabler/icons-react";

import { PublicHeader } from "@/components/public-header";
import { useConfirmPasswordReset } from "@/hooks/generated/authentication-management/authentication-management";
import { useLinkToken } from "@/hooks/use-link-token";

export default function ResetPasswordPage() {
  const token = useLinkToken() ?? "";
  const [newPassword, setNewPassword] = useState("");
  const [confirmedPassword, setConfirmedPassword] = useState("");
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState("");
  const confirmReset = useConfirmPasswordReset();

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (newPassword !== confirmedPassword) {
      setFormError("The passwords do not match.");
      return;
    }
    setFormError("");
    confirmReset.mutate(
      { data: { token, newPassword } },
      {
        onSuccess: () => setDone(true),
        onError: () => setFormError("This link is invalid or expired. Request a new one."),
      },
    );
  }

  return (
    <div className="pub-screen auth-surface min-h-dvh">
      <span
        aria-hidden="true"
        className="pub-blob h-[260px] w-[260px] -top-[130px] -end-[100px] md:h-[460px] md:w-[460px] md:-top-[230px] md:-end-[160px]"
        style={{ background: "var(--pub-yellow)", opacity: 0.9 }}
      />
      <span
        aria-hidden="true"
        className="pub-blob h-[220px] w-[220px] -bottom-[120px] -start-[90px] md:h-[360px] md:w-[360px] md:-bottom-[200px] md:-start-[130px]"
        style={{ background: "var(--pub-blue)", opacity: 0.3 }}
      />
      <PublicHeader />

      <main className="pub-main-center">
        <div
          className="pub-badge-circle"
          style={{ background: done ? "var(--pub-green)" : "var(--pub-yellow)" }}
          aria-hidden="true"
        >
          <IconLock className="size-10" />
        </div>

        <h1 className="pub-h1 text-[28px] md:text-[36px]">Set a new password</h1>

        <div className="pub-auth-col">
          {done ? (
            <p className="pub-prose text-base text-muted-foreground text-center">
              Password updated.{" "}
              <Link href="/login" className="pub-link">
                Log in
              </Link>{" "}
              with the new one.
            </p>
          ) : (
            <form method="post" className="w-full" onSubmit={handleSubmit}>
              <div className="space-y-5">
                <div className="space-y-1.5 text-start">
                  <Label htmlFor="new-password" className="text-xs font-semibold text-muted-foreground ps-4">
                    New password
                  </Label>
                  <PasswordInput
                    required
                    minLength={6}
                    autoComplete="new-password"
                    id="new-password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    placeholder="••••••••••"
                    className="pub-input"
                  />
                </div>
                <div className="space-y-1.5 text-start">
                  <Label htmlFor="confirm-password" className="text-xs font-semibold text-muted-foreground ps-4">
                    Confirm password
                  </Label>
                  <PasswordInput
                    required
                    minLength={6}
                    autoComplete="new-password"
                    id="confirm-password"
                    value={confirmedPassword}
                    onChange={(event) => setConfirmedPassword(event.target.value)}
                    placeholder="••••••••••"
                    className="pub-input"
                  />
                </div>

                <Button type="submit" className="pub-btn pub-btn-primary pub-btn-wide auth-submit" disabled={!token || confirmReset.isPending}>
                  {confirmReset.isPending ? "Saving…" : "Save new password"}
                </Button>
                {formError ? (
                  <p role="alert" className="pub-banner">{formError}</p>
                ) : null}
              </div>
            </form>
          )}

          <Link href="/login" className="pub-link mt-2 flex items-center gap-2 text-sm">
            <IconArrowLeft className="size-4" />
            <span>Back to log in</span>
          </Link>
        </div>
      </main>
    </div>
  );
}
