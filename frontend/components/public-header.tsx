"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { LogoBars } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";

const DESKTOP_LOGO_BAR_WIDTH_PIXELS = 4;

interface PublicHeaderProps {
  showHomeLink?: boolean;
  showLoginLink?: boolean;
  showThemeToggle?: boolean;
  rightSlot?: ReactNode;
}

export function PublicHeader({
  showHomeLink = false,
  showLoginLink = false,
  showThemeToggle = true,
  rightSlot,
}: PublicHeaderProps) {
  return (
    <header className="pub-top">
      <Link href="/" aria-label="hittiguess home" className="pub-brand">
        <LogoBars
          barWidthPx={DESKTOP_LOGO_BAR_WIDTH_PIXELS}
          colorClassName="text-green"
          containerClassName="pub-brand-bars"
        />
        <span>hittiguess</span>
      </Link>
      <nav aria-label="Page navigation" className="pub-nav">
        {showHomeLink ? (
          <Link href="/" className="pub-btn pub-btn-secondary pub-btn-sm pub-nav-home">
            Home
          </Link>
        ) : null}
        {showThemeToggle ? <ThemeToggle className="pub-theme-toggle" /> : null}
        {showLoginLink ? (
          <Link href="/login" className="pub-btn pub-btn-secondary pub-btn-sm">
            Log in
          </Link>
        ) : null}
        {rightSlot}
      </nav>
    </header>
  );
}
