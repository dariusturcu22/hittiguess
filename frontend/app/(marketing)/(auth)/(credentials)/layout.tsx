"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ExampleTimeline } from "@/components/example-timeline";
import { PublicHeader } from "@/components/public-header";
import { WaveformStrip } from "@/components/waveform-strip";

const WAVEFORM_BAR_COUNT = 60;
const WAVEFORM_PLAYED_BAR_COUNT = 25;

// Shared shell keeps the tab switcher mounted across login and register transitions.
export default function CredentialsAuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isRegisterActive = pathname === "/register";

  return (
    <div className="pub-screen auth-surface auth-credentials">
      <span aria-hidden="true" className="pub-blob auth-blob-top" />
      <span aria-hidden="true" className="pub-blob auth-blob-bottom" />
      <PublicHeader />

      <main className="auth-main">
        <div className="auth-hero" aria-hidden="true">
          <div className="auth-hero-title">
            Place it.
            <br />
            Guess it.
          </div>
          <ExampleTimeline className="[--card-size:138px]" />
          <WaveformStrip barCount={WAVEFORM_BAR_COUNT} playedBarCount={WAVEFORM_PLAYED_BAR_COUNT} className="auth-waveform" />
        </div>

        <div className="auth-column">
          {isRegisterActive ? null : (
            <div className="auth-mini-cards" aria-hidden="true">
              <ExampleTimeline className="[--card-size:94px]" />
            </div>
          )}

          <nav aria-label="Log in or sign up" className="auth-tabs" data-active={isRegisterActive ? "register" : "login"}>
            <Link href="/login" aria-current={isRegisterActive ? undefined : "page"}>Log in</Link>
            <Link href="/register" aria-current={isRegisterActive ? "page" : undefined}>Create account</Link>
          </nav>

          {children}
        </div>
      </main>
    </div>
  );
}
