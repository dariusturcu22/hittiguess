"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useQueryClient } from "@tanstack/react-query";
import { CircleHelp, History, Menu, Moon, Shield, Sun, X } from "lucide-react";

import { BackClosesPopUp } from "@/components/back-closes-pop-up";
import { LogoLink } from "@/components/logo";
import { NavUser } from "@/components/nav-user";
import { ROUND_BUTTON_CLASSES } from "@/components/gameplay/turn-controls";
import { HowToPlayPopUp } from "@/components/how-to-play";
import { useGetActiveMembership } from "@/hooks/generated/group-management/group-management";
import { getGetPlaylistQueryKey } from "@/hooks/generated/playlist-management/playlist-management";
import { useActiveImport } from "@/hooks/generated/playlist-import-jobs/playlist-import-jobs";
import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import { UserDetailDTORole } from "@/hooks/models";
import { ADMIN_ROOT_HREF, isAdminRoute } from "@/lib/admin-navigation";
import { PLAY_ROUTE } from "@/lib/app-routes";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSlideDownToClose } from "@/hooks/use-slide-down-to-close";
import {
  clearActiveImportJob,
  countImportItems,
  useActiveImportJob,
} from "@/lib/playlist-import-job";
import { pluralize } from "@/lib/pluralize";

const ACTIVE_IMPORT_REFRESH_MILLISECONDS = 5_000;

function subscribeToNothing() {
  return () => {};
}

function getMountedSnapshot() {
  return true;
}

function getServerMountedSnapshot() {
  return false;
}

// Height steps keep rail controls reachable before scrolling is needed.
const RAIL_DIVIDER_CLASSES =
  "w-[26px] h-0.5 my-3 short:my-2.5 very-short:my-1.5 shrink-0 rounded-full bg-sidebar-border";

const RAIL_GROUP_GAP_CLASSES = "gap-3 short:gap-2 very-short:gap-1";

const RAIL_ITEM_SHAPE_CLASSES =
  "flex h-[50px] w-16 short:h-12 very-short:h-11 shrink-0 flex-col items-center justify-center gap-1 rounded-[15px]";

const ADMIN_RAIL_ITEM_BASE_CLASSES = `${RAIL_ITEM_SHAPE_CLASSES} text-destructive-ink transition-colors`;

const ADMIN_RAIL_ITEM_ACTIVE_CLASSES = "bg-destructive/15 ring-2 ring-destructive";

const ADMIN_RAIL_ITEM_INACTIVE_CLASSES = "hover:bg-destructive/10";

const RAIL_ITEM_ACTIVE_CLASSES = "bg-accent text-accent-foreground";

// Keep text-icon-muted out of the shape classes so stylesheet order does not override active text-accent-foreground.
const RAIL_ITEM_INTERACTIVE_CLASSES =
  "text-icon-muted cursor-pointer transition-colors hover:text-sidebar-foreground";

const RAIL_LABEL_CLASSES = "max-w-full truncate text-[11px] font-semibold leading-[1.2]";

const NAVIGATION_ICON_CLASSES = "size-[22px] shrink-0";

const NAVIGATION_ICON_STROKE_WIDTH = 2.2;


function railItemClasses(isActive: boolean): string {
  return `${RAIL_ITEM_SHAPE_CLASSES} ${isActive ? RAIL_ITEM_ACTIVE_CLASSES : RAIL_ITEM_INTERACTIVE_CLASSES}`;
}

function PlayIcon() {
  return (
    <svg className={NAVIGATION_ICON_CLASSES} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={NAVIGATION_ICON_STROKE_WIDTH} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 4.5v15l12-7.5z" />
    </svg>
  );
}

function PlaylistsIcon() {
  return (
    <svg
      className={NAVIGATION_ICON_CLASSES}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={NAVIGATION_ICON_STROKE_WIDTH}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="4" y1="6" x2="13" y2="6" />
      <line x1="4" y1="12" x2="13" y2="12" />
      <line x1="4" y1="18" x2="9" y2="18" />
      <circle cx="18" cy="16" r="2.3" />
      <path d="M20.3 16V6.5l-2.8 1" />
    </svg>
  );
}

function ExploreIcon() {
  return (
    <svg
      className={NAVIGATION_ICON_CLASSES}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={NAVIGATION_ICON_STROKE_WIDTH}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <polygon
        points="15.5 8.5 13 13 8.5 15.5 11 11"
        fill="currentColor"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AppSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = React.useSyncExternalStore(
    subscribeToNothing,
    getMountedSnapshot,
    getServerMountedSnapshot,
  );
  const activeImport = useActiveImportJob();
  const { data: activeGroup } = useGetActiveMembership({
    query: { retry: false },
  });
  const { data: currentUser } = useGetCurrentUser({ query: { retry: false } });
  const isAdmin = currentUser?.role === UserDetailDTORole.ADMIN;
  const [isHelpOpen, setIsHelpOpen] = React.useState(false);
  const [navigationOpenPathname, setNavigationOpenPathname] = React.useState<string | null>(null);
  const isNavigationOpen = navigationOpenPathname !== null && navigationOpenPathname === pathname;
  const activeImportQuery = useActiveImport(activeImport?.playlistId ?? 0, {
    query: {
      enabled: activeImport !== null,
      retry: false,
      refetchInterval: ACTIVE_IMPORT_REFRESH_MILLISECONDS,
    },
  });

  React.useEffect(() => {
    const isImportGone = activeImportQuery.isError || (!activeImportQuery.isLoading && !activeImportQuery.data);
    if (activeImport && isImportGone) {
      clearActiveImportJob();
      if (activeImport.playlistId) {
        void queryClient.invalidateQueries({ queryKey: getGetPlaylistQueryKey(activeImport.playlistId) });
      }
    }
  }, [activeImport, activeImportQuery.data, activeImportQuery.isError, activeImportQuery.isLoading, queryClient]);

  const importItems = activeImportQuery.data?.items ?? [];
  const importCounts = countImportItems(importItems);
  const importProcessedCount = importCounts.settled;
  const importTotalCount = importCounts.total;
  const importResolvedCount = importItems.filter((item) => item.status === "RESOLVED").length;
  const importKnownCount = importItems.filter((item) => item.status === "ALREADY_KNOWN").length;

  React.useEffect(() => {
    if (!isNavigationOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      // A sheet that opened from the menu handles its own Escape first.
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      setNavigationOpenPathname(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isNavigationOpen]);

  const slideReference = useSlideDownToClose(isNavigationOpen, () => setNavigationOpenPathname(null));

  const lobbyHref = activeGroup?.id ? `/groups/${activeGroup.id}` : null;
  const isGroupPage = pathname?.startsWith("/groups/") ?? false;
  const isSessionPage = pathname?.startsWith("/sessions/") ?? false;
  const isResultsPage = isSessionPage && (pathname?.endsWith("/results") ?? false);
  const isTvPage = isSessionPage && (pathname?.endsWith("/tv") ?? false);
  const playItem = {
    href: lobbyHref ?? PLAY_ROUTE,
    label: lobbyHref ? "Lobby" : "Play",
    title: lobbyHref ? "Go to your lobby" : "Join or start a game",
    icon: <PlayIcon />,
    isActive: pathname === PLAY_ROUTE || isGroupPage,
  };
  const playlistsItem = {
    href: "/playlists",
    label: "Playlists",
    title: "Your playlists",
    icon: <PlaylistsIcon />,
    isActive: pathname?.startsWith("/playlists") ?? false,
  };
  const exploreItem = {
    href: "/explore",
    label: "Explore",
    title: "Explore public playlists",
    icon: <ExploreIcon />,
    isActive: pathname?.startsWith("/explore") ?? false,
  };
  const historyItem = {
    href: "/history",
    label: "History",
    title: "Game history",
    icon: <History className={NAVIGATION_ICON_CLASSES} strokeWidth={NAVIGATION_ICON_STROKE_WIDTH} aria-hidden="true" />,
    isActive: pathname?.startsWith("/history") ?? false,
  };

  // The game screens use the full window, so their menu stays closed until the player asks for it.
  const menuToggle = isSessionPage ? (
    <>
      <button
        type="button"
        onClick={() => setNavigationOpenPathname((openPathname) => (openPathname === pathname ? null : pathname ?? null))}
        aria-label={isNavigationOpen ? "Close navigation" : "Open navigation"}
        aria-expanded={isNavigationOpen}
        data-menu-button={isTvPage ? undefined : ""}
        className={`fixed left-4 top-6 z-[60] size-12 shrink-0 ${ROUND_BUTTON_CLASSES} border-border text-card-foreground shadow-[4px_4px_0_rgba(0,0,0,0.3)] xl:hidden ${isResultsPage ? "max-md:top-3.5" : ""}`}
      >
        {isNavigationOpen ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
      </button>
      {isNavigationOpen ? <BackClosesPopUp /> : null}
      {isNavigationOpen ? (
        <button type="button" aria-label="Close navigation overlay" onClick={() => setNavigationOpenPathname(null)} className="fixed inset-0 z-40 cursor-default bg-black/60 animate-in fade-in-0 duration-200 xl:hidden" />
      ) : null}
    </>
  ) : null;

  if (isMobile) {
    return (
      <>
        {menuToggle}
        <nav
          ref={slideReference}
          aria-label="Primary"
          className="app-bottom-bar"
          data-overlay={isSessionPage || undefined}
          data-open={isSessionPage ? isNavigationOpen : undefined}
          inert={isSessionPage && !isNavigationOpen}
        >
          {[playItem, playlistsItem, exploreItem, historyItem].map((item) => (
            <Link
              key={item.label}
              href={item.href}
              title={item.title}
              aria-label={item.label}
              aria-current={item.isActive ? "page" : undefined}
            >
              {item.icon}
              <span className="app-bottom-bar-label">{item.label}</span>
            </Link>
          ))}
          <NavUser />
        </nav>
      </>
    );
  }

  function railLink(item: typeof playItem) {
    return (
      <Link href={item.href} title={item.title} aria-current={item.isActive ? "page" : undefined} className={railItemClasses(item.isActive)}>
        {item.icon}
        <span className={RAIL_LABEL_CLASSES}>{item.label}</span>
      </Link>
    );
  }

  return (
    <>
      {menuToggle}
      <aside data-open={isNavigationOpen} className={`flex h-full min-h-0 w-[76px] shrink-0 flex-col items-center border-r-2 border-sidebar-border bg-sidebar py-4 very-short:py-3 ${isSessionPage ? `max-xl:fixed max-xl:inset-y-0 max-xl:left-0 max-xl:z-50 max-xl:!pt-[88px] max-xl:transition-transform max-xl:duration-200 max-xl:ease-out ${isNavigationOpen ? "max-xl:visible max-xl:translate-x-0" : "max-xl:invisible max-xl:-translate-x-full"}` : ""}`}>
      <LogoLink isNameShown={false} className="flex h-6 shrink-0 items-center justify-center rounded focus-visible:ring-2 focus-visible:ring-ring" />

      <div className={RAIL_DIVIDER_CLASSES} />

      <nav aria-label="Primary" className="flex min-h-0 w-full flex-1 flex-col items-center">
        {railLink(playItem)}

        <div className={RAIL_DIVIDER_CLASSES} />

        <div data-testid="rail-scroll-area" className="rail-scroll-area flex min-h-0 w-full flex-1 flex-col items-center overflow-y-auto overflow-x-hidden py-0.5">
          <div className={`flex flex-col items-center ${RAIL_GROUP_GAP_CLASSES}`}>
            {railLink(playlistsItem)}
            {railLink(exploreItem)}
          </div>

          <div className={RAIL_DIVIDER_CLASSES} />

          {railLink(historyItem)}

          {isAdmin ? (
            <>
              <div className={RAIL_DIVIDER_CLASSES} />
              <Link
                href={ADMIN_ROOT_HREF}
                aria-label="Admin"
                aria-current={isAdminRoute(pathname) ? "page" : undefined}
                title="Admin"
                className={`${ADMIN_RAIL_ITEM_BASE_CLASSES} ${
                  isAdminRoute(pathname)
                    ? ADMIN_RAIL_ITEM_ACTIVE_CLASSES
                    : ADMIN_RAIL_ITEM_INACTIVE_CLASSES
                }`}
              >
                <Shield className={NAVIGATION_ICON_CLASSES} strokeWidth={NAVIGATION_ICON_STROKE_WIDTH} aria-hidden="true" />
                <span className={RAIL_LABEL_CLASSES}>Admin</span>
              </Link>
            </>
          ) : null}
        </div>
      </nav>

      {activeImport && activeImportQuery.data && !activeImportQuery.isError ? (
        <div className="group relative mt-3 mb-3 shrink-0 short:mt-2 short:mb-2">
          <button type="button" onClick={() => router.push(`/playlists/${activeImport.playlistId}/import/youtube`)} className="flex size-[30px] cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground" title="Import in progress" aria-describedby="import-progress-popup">
            <span className="size-3 rounded-full border-2 border-current border-t-transparent animate-spin" />
          </button>
          <div id="import-progress-popup" role="status" className="pointer-events-none absolute left-full top-1/2 z-30 ml-3 hidden w-52 -translate-y-1/2 rounded-2xl border-[3px] border-border-strong bg-card p-4 shadow-lg group-hover:block">
            <p className="font-display text-xs text-card-foreground">Importing playlist</p>
            <p className="mt-1 text-[11px] text-muted-foreground" aria-live="polite">
              {importTotalCount > 0 ? `${importProcessedCount} of ${pluralize(importTotalCount, "song")} processed so far.` : "Starting..."}
            </p>
            <div className="mt-2 flex gap-1" aria-hidden="true">
              <span className="flex-1 rounded-full bg-secondary py-1 text-center text-[10px] font-bold text-muted-foreground">{importResolvedCount} added</span>
              <span className="flex-1 rounded-full bg-secondary py-1 text-center text-[10px] font-bold text-muted-foreground">{importKnownCount} known</span>
            </div>
          </div>
        </div>
      ) : null}

      <div className={`mb-2 flex shrink-0 flex-col items-center ${RAIL_GROUP_GAP_CLASSES}`}>
        <button
          type="button"
          onClick={() => setIsHelpOpen(true)}
          title="How to play"
          className={railItemClasses(false)}
        >
          <CircleHelp className={NAVIGATION_ICON_CLASSES} strokeWidth={NAVIGATION_ICON_STROKE_WIDTH} aria-hidden="true" />
          <span className={`${RAIL_LABEL_CLASSES} tracking-tight`}>How to play</span>
        </button>

        <button
          type="button"
          onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          className={railItemClasses(false)}
          title="Toggle theme"
        >
          {mounted && resolvedTheme === "dark" ? (
            <Sun className={NAVIGATION_ICON_CLASSES} strokeWidth={NAVIGATION_ICON_STROKE_WIDTH} aria-hidden="true" />
          ) : (
            <Moon className={NAVIGATION_ICON_CLASSES} strokeWidth={NAVIGATION_ICON_STROKE_WIDTH} aria-hidden="true" />
          )}
          <span className={RAIL_LABEL_CLASSES}>Theme</span>
        </button>
      </div>

      <NavUser />
      <HowToPlayPopUp open={isHelpOpen} onOpenChange={setIsHelpOpen} />
    </aside>
    </>
  );
}
