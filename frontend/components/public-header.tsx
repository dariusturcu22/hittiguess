"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { LogoLink } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";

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
      <LogoLink />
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
