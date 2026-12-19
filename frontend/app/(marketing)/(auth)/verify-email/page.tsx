"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { IconCheck, IconClock, IconMail } from "@tabler/icons-react";

import { PublicHeader } from "@/components/public-header";
import { useVerifyEmail } from "@/hooks/generated/authentication-management/authentication-management";
import { useLinkToken } from "@/hooks/use-link-token";

export default function VerifyEmailPage() {
  const token = useLinkToken();
  const [verified, setVerified] = useState(false);
  const [failed, setFailed] = useState(false);
  const verifyEmail = useVerifyEmail();

  useEffect(() => {
    if (!token || verified || failed || verifyEmail.isPending) {
      return;
    }
    verifyEmail.mutate(
      { data: { token } },
      {
        onSuccess: () => setVerified(true),
        onError: () => setFailed(true),
      },
    );
  }, [token, verified, failed, verifyEmail]);

  const isExpired = failed || token === "";
  const badgeColor = verified
    ? "var(--pub-green)"
    : isExpired
      ? "var(--pub-yellow)"
      : "var(--pub-lavender)";

  return (
    <div className="pub-screen auth-surface min-h-dvh">
      <span
        aria-hidden="true"
        className="pub-blob h-[260px] w-[260px] -top-[130px] -end-[100px] md:h-[460px] md:w-[460px] md:-top-[230px] md:-end-[160px]"
        style={{ background: "var(--pub-lavender)", opacity: 0.9 }}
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
          style={{ background: badgeColor }}
          aria-hidden="true"
        >
          {verified ? (
            <IconCheck className="size-11" />
          ) : isExpired ? (
            <IconClock className="size-11" />
          ) : (
            <IconMail className="size-11" />
          )}
        </div>

        <h1 className="pub-h1 text-[28px] md:text-[36px]">
          {verified ? "Email verified" : isExpired ? "Link expired" : "Verifying…"}
        </h1>
        <p className="pub-prose text-base text-muted-foreground leading-relaxed">
          {verified ? (
            <>
              Your email is confirmed.{" "}
              <Link href="/login" className="pub-link">
                Log in
              </Link>{" "}
              to start playing.
            </>
          ) : isExpired ? (
            <>This link is invalid or expired. Request a new one from the login screen.</>
          ) : (
            <>Confirming your email address.</>
          )}
        </p>
        {isExpired ? (
          <Link href="/login" className="pub-btn pub-btn-secondary">
            Back to log in
          </Link>
        ) : null}
      </main>
    </div>
  );
}
