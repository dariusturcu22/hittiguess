"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { PublicHeader } from "@/components/public-header";

// Shared shell keeps the tab switcher mounted across login and register transitions.
export default function CredentialsAuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isRegisterActive = pathname === "/register";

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
          <div className="relative flex w-full rounded-full border-2 border-border bg-background/80 p-1">
            <div
              aria-hidden="true"
              className={`absolute inset-y-1 start-1 w-[calc(50%-4px)] rounded-full bg-primary shadow-[3px_3px_0_var(--shadow-color)] transition-transform duration-300 ease-out ${
                isRegisterActive ? "translate-x-full rtl:-translate-x-full" : "translate-x-0"
              }`}
            />
            <Link
              href="/login"
              className={`relative z-10 flex-1 py-2.5 text-center font-display text-xs transition-colors duration-300 ${
                isRegisterActive ? "text-muted-foreground" : "text-primary-foreground"
              }`}
            >
              Log in
            </Link>
            <Link
              href="/register"
              className={`relative z-10 flex-1 py-2.5 text-center font-display text-xs transition-colors duration-300 ${
                isRegisterActive ? "text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              Create account
            </Link>
          </div>

          {children}
        </div>
      </main>
    </div>
  );
}
