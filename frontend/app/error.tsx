"use client";

import Link from "next/link";
import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import { PublicHeader } from "@/components/public-header";
import { PublicFooter } from "@/components/public-footer";

interface ErrorPageProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function ErrorPage({ error, reset }: ErrorPageProps) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <div className="pub-screen min-h-dvh">
      <span
        aria-hidden="true"
        className="pub-blob h-[260px] w-[260px] -top-[120px] -end-[90px] md:h-[520px] md:w-[520px] md:-top-[240px] md:-end-[150px]"
        style={{ background: "var(--pub-red)", opacity: 0.85 }}
      />
      <span
        aria-hidden="true"
        className="pub-blob h-[200px] w-[200px] -bottom-[110px] -start-[80px] md:h-[360px] md:w-[360px] md:-bottom-[200px] md:-start-[120px]"
        style={{ background: "var(--pub-blue)", opacity: 0.25 }}
      />
      <PublicHeader showHomeLink showLoginLink />

      <main className="pub-main-center">
        <div className="pub-status-cards" aria-hidden="true">
          <div className="pub-card pub-card-hidden pub-status-card -rotate-[10deg]">
            <div className="pub-status-glyph">!</div>
          </div>
          <div
            className="pub-card pub-status-card rotate-[8deg] mt-6 -ms-2"
            style={{ background: "var(--pub-red)" }}
          >
            <div className="pub-status-glyph">?</div>
          </div>
        </div>
        <h1 className="pub-h1 md:text-[52px]">Something Went Wrong</h1>
        <p className="pub-prose text-base text-muted-foreground">
          Something went wrong loading this page. Try again, or go back home.
        </p>
        {error?.digest ? (
          <p className="pub-digest">
            Error reference: <bdi>{error.digest}</bdi>
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button type="button" onClick={reset} className="pub-btn pub-btn-primary">
            Try Again
          </button>
          <Link href="/" className="pub-btn pub-btn-secondary">
            Back to Home
          </Link>
          <Link href="/login" className="pub-btn pub-btn-secondary">
            Sign In
          </Link>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
