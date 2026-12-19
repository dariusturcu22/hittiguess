import { Database, Flag, Layers, LayoutDashboard, ScrollText, type LucideIcon } from "lucide-react";

export interface AdminNavigationItem {
  label: string;
  shortLabel: string;
  href: string;
  icon: LucideIcon;
}

export const ADMIN_ROOT_HREF = "/admin";

export const ADMIN_NAVIGATION_ITEMS: AdminNavigationItem[] = [
  { label: "Dashboard", shortLabel: "Dashboard", href: ADMIN_ROOT_HREF, icon: LayoutDashboard },
  { label: "Backfill queue", shortLabel: "Queue", href: "/admin/backfill-queue", icon: Layers },
  { label: "Song catalog", shortLabel: "Songs", href: "/admin/songs", icon: Database },
  { label: "Reports", shortLabel: "Reports", href: "/admin/reports", icon: Flag },
  { label: "Audit log", shortLabel: "Audit", href: "/admin/audit", icon: ScrollText },
];

export function isAdminRoute(pathname: string | null): boolean {
  return pathname === ADMIN_ROOT_HREF || (pathname?.startsWith(`${ADMIN_ROOT_HREF}/`) ?? false);
}

export function isAdminNavigationItemActive(item: AdminNavigationItem, pathname: string | null) {
  if (item.href === ADMIN_ROOT_HREF) {
    return pathname === ADMIN_ROOT_HREF;
  }
  return pathname?.startsWith(item.href) ?? false;
}
