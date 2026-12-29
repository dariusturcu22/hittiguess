"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useQueryClient } from "@tanstack/react-query";

import { HowToPlaySheet } from "@/components/how-to-play";
import { ProfileMenu } from "@/components/profile-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shadcn/popover";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/shadcn/sheet";
import { UserAvatar } from "@/components/user-avatar";
import { useLogout } from "@/hooks/generated/authentication-management/authentication-management";
import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import { useIsMobile } from "@/hooks/use-mobile";
import { stopSongCapture } from "@/lib/song-capture";
import { clearGuestRestoreToken } from "@/hooks/use-guest-join";
import { hasPlayedAsGuest } from "@/lib/guest-restore";

const DARK_THEME = "dark";
const LIGHT_THEME = "light";
const POPUP_TITLE_ID = "profile-popup-title";
// The popup stands clear of the 76px side menu, and the alignment offset lets it reach the screen edge.
const POPUP_SIDE_OFFSET_PIXELS = 34;
const POPUP_EDGE_GAP_PIXELS = 16;
const POPUP_ALIGN_OFFSET_PIXELS = -64;

// Focus goes to the surface itself, so opening it with a tap marks no control.
function focusSurface(event: Event) {
  event.preventDefault();
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
}

export function NavUser() {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();
  const { resolvedTheme, setTheme } = useTheme();
  const [isProfileOpen, setIsProfileOpen] = React.useState(false);
  const [isHelpOpen, setIsHelpOpen] = React.useState(false);
  const mounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const { mutate: logout } = useLogout({
    mutation: {
      onSuccess: () => {
        stopSongCapture();
        clearGuestRestoreToken();
        queryClient.clear();
        router.push(hasPlayedAsGuest() ? "/" : "/login");
      },
    },
  });

  const { data: user } = useGetCurrentUser({
    query: {
      enabled:
        typeof window !== "undefined" &&
        window.location.pathname !== "/login" &&
        window.location.pathname !== "/register",
    },
  });

  const closeProfile = () => setIsProfileOpen(false);
  const isAccountPage = pathname.startsWith("/settings") || (isMobile && pathname.startsWith("/admin"));
  const isActive = isProfileOpen || isAccountPage;

  if (isMobile) {
    const isDarkTheme = mounted && resolvedTheme === DARK_THEME;
    return (
      <>
        <button
          type="button"
          onClick={() => setIsProfileOpen(true)}
          aria-label="Account"
          aria-expanded={isProfileOpen}
          className={`flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-[10px] font-semibold ${isActive ? "bg-accent text-accent-foreground" : "text-sidebar-foreground"}`}
        >
          <span aria-hidden="true" className={`rounded-full ${isActive ? "outline-2 outline-accent-foreground" : ""}`}>
            <UserAvatar user={user} className="size-[26px] text-[11px]" />
          </span>
          <span className="app-bottom-bar-label">Account</span>
        </button>
        <Sheet open={isProfileOpen} onOpenChange={setIsProfileOpen}>
          <SheetContent
            side="bottom"
            showCloseButton={false}
            aria-describedby={undefined}
            onOpenAutoFocus={focusSurface}
            className="profile-surface profile-sheet"
          >
            <span aria-hidden="true" className="profile-sheet-handle" />
            <SheetClose className="profile-sheet-close">Close</SheetClose>
            <ProfileMenu
              user={user}
              renderName={(name) => <SheetTitle className="profile-name">{name}</SheetTitle>}
              onNavigate={closeProfile}
              onLogout={() => logout()}
              phoneActions={{
                onOpenHelp: () => {
                  closeProfile();
                  setIsHelpOpen(true);
                },
                isDarkTheme,
                onToggleTheme: () => setTheme(isDarkTheme ? LIGHT_THEME : DARK_THEME),
              }}
            />
          </SheetContent>
        </Sheet>
        <HowToPlaySheet open={isHelpOpen} onOpenChange={setIsHelpOpen} />
      </>
    );
  }

  return (
    <Popover open={isProfileOpen} onOpenChange={setIsProfileOpen}>
      <PopoverTrigger
        aria-label="Account"
        title="Account"
        className={`profile-trigger ${isActive ? "is-active" : ""}`}
      >
        <UserAvatar user={user} className="size-full text-base" />
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="end"
        sideOffset={POPUP_SIDE_OFFSET_PIXELS}
        alignOffset={POPUP_ALIGN_OFFSET_PIXELS}
        collisionPadding={POPUP_EDGE_GAP_PIXELS}
        aria-labelledby={POPUP_TITLE_ID}
        onOpenAutoFocus={focusSurface}
        className="profile-surface profile-popup origin-(--radix-popover-content-transform-origin) data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95"
      >
        <ProfileMenu
          user={user}
          renderName={(name) => <h2 id={POPUP_TITLE_ID} className="profile-name">{name}</h2>}
          onNavigate={closeProfile}
          onLogout={() => logout()}
        />
      </PopoverContent>
    </Popover>
  );
}
