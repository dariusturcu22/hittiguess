"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { PublicHeader } from "@/components/public-header";
import { safeReturnToPath } from "@/lib/return-to";
import { clearGuestRestoreToken } from "@/hooks/use-guest-join";

export default function OAuth2RedirectHandler() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const error = searchParams.get("error");

    if (error) {
      router.push("/login?error=" + encodeURIComponent(error));
    } else {
      clearGuestRestoreToken();
      router.push(safeReturnToPath(searchParams.get("returnTo")) ?? "/playlists");
    }
  }, [router, searchParams]);

  return (
    <div className="pub-screen min-h-dvh">
      <span
        aria-hidden="true"
        className="pub-blob h-[180px] w-[180px] -top-[90px] -end-[60px] md:h-[460px] md:w-[460px] md:-top-[220px] md:-end-[140px]"
        style={{ background: "var(--pub-pink)", opacity: 0.9 }}
      />
      <PublicHeader />

      <main className="pub-main-center">
        <div
          className="pub-badge-circle"
          style={{ background: "var(--pub-pink)" }}
          aria-hidden="true"
        >
          <svg
            className="animate-spin"
            width="44"
            height="44"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          >
            <circle cx="12" cy="12" r="9" strokeDasharray="34 20" />
          </svg>
        </div>

        <h1 className="pub-h1 text-[28px] md:text-[36px]">
          Signing you in&hellip;
        </h1>
        <p className="pub-prose text-sm text-muted-foreground">
          Finishing up with your account provider. This only takes a second.
        </p>
      </main>
    </div>
  );
}
