"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import "./globals.css";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en" dir="ltr" translate="no">
      <body className="pub-screen min-h-dvh antialiased">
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
        <header className="pub-top">
          {/* global-error replaces the root layout, so plain anchors do a full navigation. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className="pub-brand">
            <span>hittiguess</span>
          </a>
        </header>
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
          <h1 className="pub-h1 md:text-[52px]">Something went wrong</h1>
          <p className="pub-prose text-base text-muted-foreground">
            Something went wrong loading the app. An error report was sent automatically.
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
            {/* global-error replaces the root layout, so plain anchors do a full navigation. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="pub-btn pub-btn-secondary">
              Home
            </a>
            <a href="/login" className="pub-btn pub-btn-secondary">
              Sign In
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
