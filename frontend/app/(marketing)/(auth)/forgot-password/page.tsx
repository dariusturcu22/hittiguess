"use client";

import { useState } from "react";
import { Button } from "@/components/shadcn/button";
import { Input } from "@/components/shadcn/input";
import { Label } from "@/components/shadcn/label";
import { IconArrowLeft, IconLock } from "@tabler/icons-react";
import Link from "next/link";

import { PublicHeader } from "@/components/public-header";
import { RequestPasswordResetBody } from "@/hooks/zod/authentication-management/authentication-management";
import { useRequestPasswordReset } from "@/hooks/generated/authentication-management/authentication-management";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [requestError, setRequestError] = useState("");
  const requestReset = useRequestPasswordReset();

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setRequestError("");
    if (!RequestPasswordResetBody.safeParse({ email }).success) {
      setRequestError("Enter a valid email.");
      return;
    }
    requestReset.mutate(
      { data: { email } },
      {
        onSuccess: () => setSubmitted(true),
        onError: () => setRequestError("Something went wrong. Try again."),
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

      <main className="pub-main-split">
        <div className="pub-auth-showcase" aria-hidden="true">
          <div className="pub-h1 text-[58px] text-center leading-[1.08]">
            PLACE IT.
            <br />
            GUESS IT.
          </div>
          <div className="flex items-center justify-center">
            <div
              className="pub-card h-[176px] w-[176px] -rotate-[8deg]"
              style={{ background: "var(--pub-green)" }}
            >
              <b className="pub-card-artist">RADIOHEAD</b>
              <div className="pub-card-year">1994</div>
              <span className="pub-card-title">Creep</span>
            </div>
            <div className="pub-card pub-card-hidden h-[176px] w-[176px] rotate-[5deg] mt-10 -ms-3">
              <div className="pub-card-year text-[56px]">?</div>
            </div>
            <div
              className="pub-card h-[176px] w-[176px] -rotate-[5deg] -mt-5 -ms-3"
              style={{ background: "var(--pub-yellow)" }}
            >
              <b className="pub-card-artist">SNOW PATROL</b>
              <div className="pub-card-year">2006</div>
              <span className="pub-card-title">Chasing Cars</span>
            </div>
          </div>
        </div>

        <div className="pub-auth-col">
          <div
            className="pub-badge-circle"
            style={{ background: "var(--pub-yellow)" }}
            aria-hidden="true"
          >
            <IconLock className="size-10" />
          </div>

          <div className="text-center max-w-[360px]">
            <h1 className="pub-h1 text-[28px]">Forgot password?</h1>
            <p className="pub-prose text-muted-foreground text-sm mt-2 leading-relaxed">
              No worries. Enter the email on your account and we&rsquo;ll send
              you a link to reset it.
            </p>
          </div>

          <form method="post" noValidate className="w-full" onSubmit={handleSubmit}>
            <div className="space-y-5">
              <div className="space-y-1.5">
                <Label
                  htmlFor="email"
                  className="text-xs font-semibold text-muted-foreground ps-4"
                >
                  Email
                </Label>
                <Input
                  type="email"
                  required
                  name="email"
                  id="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  className="pub-input"
                />
              </div>

              {submitted ? (
                <p className="pub-prose text-sm text-muted-foreground text-center">
                  If an account exists for that email, a reset link is on its
                  way. It expires in an hour.
                </p>
              ) : (
                <>
                  <Button type="submit" className="pub-btn pub-btn-primary pub-btn-wide auth-submit" disabled={requestReset.isPending}>
                    {requestReset.isPending ? "Sending…" : "Send reset link"}
                  </Button>
                  {requestError ? (
                    <p role="alert" className="pub-banner">{requestError}</p>
                  ) : null}
                </>
              )}
            </div>
          </form>

          <Link
            href="/login"
            className="pub-link mt-2 flex items-center gap-2 text-sm"
          >
            <IconArrowLeft className="size-4" />
            <span>Back to log in</span>
          </Link>
        </div>
      </main>
    </div>
  );
}
