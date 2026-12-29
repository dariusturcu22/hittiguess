"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { PublicHeader } from "@/components/public-header";
import { WaveformStrip } from "@/components/waveform-strip";

const WAVEFORM_BAR_COUNT = 60;
const WAVEFORM_PLAYED_BAR_COUNT = 25;

function AuthCards() {
  return (
    <div className="auth-cards">
      <div className="auth-card auth-card-first"><span>Radiohead</span><b>1994</b><span>Creep</span></div>
      <div className="auth-card auth-card-hidden"><b>?</b></div>
      <div className="auth-card auth-card-last"><span>Snow Patrol</span><b>2006</b><span>Chasing Cars</span></div>
    </div>
  );
}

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
          <AuthCards />
          <WaveformStrip barCount={WAVEFORM_BAR_COUNT} playedBarCount={WAVEFORM_PLAYED_BAR_COUNT} className="auth-waveform" />
        </div>

        <div className="auth-column">
          {isRegisterActive ? null : (
            <div className="auth-mini-cards" aria-hidden="true">
              <AuthCards />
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
