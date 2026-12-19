"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import { UserDetailDTORole } from "@/hooks/models";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  ADMIN_NAVIGATION_ITEMS,
  isAdminNavigationItemActive,
} from "@/lib/admin-navigation";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isMobile = useIsMobile();
  const { data: currentUser, isLoading } = useGetCurrentUser({
    query: { retry: false },
  });

  if (isLoading) {
    return (
      <div className="flex h-full flex-1 min-w-0 bg-dotted items-center justify-center">
        <span className="text-muted-foreground">Checking admin access...</span>
      </div>
    );
  }

  if (currentUser?.role !== UserDetailDTORole.ADMIN) {
    return (
      <div className="flex h-full flex-1 min-w-0 bg-dotted flex items-center justify-center px-14">
        <div className="max-w-[420px] text-center">
          <h1 className="font-display text-2xl text-accent mb-3 [text-shadow:3px_3px_0_var(--text-shadow-on-page)]">
            Admins only
          </h1>
          <p className="text-[13px] text-muted-foreground leading-[1.6]">
            This area is restricted to admin accounts. If you believe you should
            have access, ask an administrator to grant your account the admin
            role.
          </p>
        </div>
      </div>
    );
  }

  if (currentUser.twoFactorEnabled === false) {
    return (
      <div className="flex h-full flex-1 min-w-0 bg-dotted flex items-center justify-center px-14">
        <div className="max-w-[420px] text-center">
          <h1 className="font-display text-2xl text-accent mb-3 [text-shadow:3px_3px_0_var(--text-shadow-on-page)]">
            Turn on two-factor
          </h1>
          <p className="text-[13px] text-muted-foreground leading-[1.6]">
            Admin pages need two-factor authentication on this account.{" "}
            <Link href="/settings" className="font-semibold text-accent underline">
              Set it up in settings
            </Link>
            .
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-dotted max-md:h-auto max-md:min-h-full max-md:overflow-visible">
      <nav
        aria-label="Admin sections"
        className="flex shrink-0 flex-wrap items-center gap-1.5 border-b-2 border-border bg-background/80 px-14 pt-4 pb-3 max-xl:px-4 sm:max-xl:px-8"
      >
        {ADMIN_NAVIGATION_ITEMS.map((item) => {
          const isActive = isAdminNavigationItemActive(item, pathname);
          const TabIcon = item.icon;
          const label = isMobile ? item.shortLabel : item.label;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1.5 text-xs font-semibold transition-colors max-sm:px-2.5 max-sm:text-[11px] ${
                isActive
                  ? "border-accent bg-accent text-accent-foreground shadow-xs"
                  : "border-transparent bg-card text-muted-foreground hover:text-card-foreground"
              }`}
            >
              <TabIcon className="size-3.5 shrink-0 sm:size-4" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col max-md:flex-none">
        {children}
      </div>
    </div>
  );
}
