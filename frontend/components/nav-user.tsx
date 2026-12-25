"use client";

import * as React from "react";
import { IconLogout, IconSettings } from "@tabler/icons-react";
import { ChevronRight, CircleHelp, LogOut, Moon, Shield, Sun, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useQueryClient } from "@tanstack/react-query";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/shadcn/dropdown-menu";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/shadcn/sheet";
import { HowToPlaySheet } from "@/components/how-to-play";
import { useLogout } from "@/hooks/generated/authentication-management/authentication-management";
import { getGetCurrentUserQueryKey, useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import { useUploadOwnAvatar } from "@/hooks/generated/pixel-art-images/pixel-art-images";
import { PixelImageInput } from "@/components/pixel-image-input";
import { useHistoryStatistics, PERCENT_SCALE } from "@/hooks/game-history";
import { useIsMobile } from "@/hooks/use-mobile";
import { UserDetailDTORole } from "@/hooks/models";
import { stopSongCapture } from "@/lib/song-capture";
import { clearGuestRestoreToken } from "@/hooks/use-guest-join";
import { hasPlayedAsGuest } from "@/lib/guest-restore";

const ACCOUNT_ROW_CLASSES =
  "flex min-h-12 w-full items-center gap-3 border-b-2 border-border px-1 py-3 text-left font-semibold text-card-foreground";

export function NavUser() {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();
  const { resolvedTheme, setTheme } = useTheme();
  const [isAccountSheetOpen, setIsAccountSheetOpen] = React.useState(false);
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

  const { data: statistics } = useHistoryStatistics(Boolean(user?.id));
  const winRate = statistics && statistics.gamesPlayed > 0 ? Math.round(statistics.wins / statistics.gamesPlayed * PERCENT_SCALE) : 0;

  function handleLogout() {
    logout();
  }

  const avatarInitial = user?.username?.trim().charAt(0).toUpperCase() ?? "";
  const [avatarFailed, setAvatarFailed] = React.useState(false);
  const [avatarVersion, setAvatarVersion] = React.useState(0);
  const uploadAvatar = useUploadOwnAvatar();
  const showAvatarImage = Boolean(user?.id) && !avatarFailed;
  const avatarImageUrl = user?.id
    ? `${process.env.NEXT_PUBLIC_API_URL}/api/users/${user.id}/avatar?version=${avatarVersion}`
    : undefined;
  const isAdmin = user?.role === UserDetailDTORole.ADMIN;

  function uploadAvatarImage(pixelBlob: Blob) {
    uploadAvatar.mutate(
      { data: { avatar: pixelBlob } },
      {
        onSuccess: () => {
          setAvatarFailed(false);
          setAvatarVersion((currentVersion) => currentVersion + 1);
          void queryClient.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() });
        },
      },
    );
  }

  const avatar = (
    <div className="group relative h-11 w-11 shrink-0">
      <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full bg-primary font-display text-base text-primary-foreground">
        {showAvatarImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={avatarImageUrl}
            alt=""
            onError={() => setAvatarFailed(true)}
            className="size-full object-cover [image-rendering:pixelated]"
          />
        ) : (
          avatarInitial
        )}
      </div>
      <PixelImageInput
        label="Change profile picture"
        disabled={uploadAvatar.isPending}
        buttonClassName="absolute inset-0 flex items-center justify-center rounded-full bg-background/55 text-card-foreground opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 disabled:opacity-0"
        onPixelized={(pixelBlob) => uploadAvatarImage(pixelBlob)}
      >
        <span className="text-[9px] font-bold uppercase">Edit</span>
      </PixelImageInput>
    </div>
  );

  const statisticsGrid = (
    <div className="grid grid-cols-3 divide-x-2 divide-secondary px-3 py-4 text-center">
      <div>
        <div className="font-display text-base text-card-foreground">{statistics?.gamesPlayed ?? "Unavailable"}</div>
        <div className="mt-1 text-[9px] uppercase tracking-wide text-muted-foreground">Games</div>
      </div>
      <div>
        <div className="font-display text-base text-card-foreground">{statistics?.wins ?? "Unavailable"}</div>
        <div className="mt-1 text-[9px] uppercase tracking-wide text-muted-foreground">Wins</div>
      </div>
      <div>
        <div className="font-display text-base text-green">{statistics ? `${winRate}%` : "Unavailable"}</div>
        <div className="mt-1 text-[9px] uppercase tracking-wide text-muted-foreground">Win rate</div>
      </div>
    </div>
  );

  if (isMobile) {
    const isAccountActive = isAccountSheetOpen || pathname.startsWith("/settings") || pathname.startsWith("/admin");
    return (
      <>
        <button
          type="button"
          onClick={() => setIsAccountSheetOpen(true)}
          aria-expanded={isAccountSheetOpen}
          className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-[10px] font-semibold ${isAccountActive ? "bg-accent text-accent-foreground" : "text-sidebar-foreground"}`}
        >
          <UserRound className="size-5" aria-hidden="true" />
          Account
        </button>
        <Sheet open={isAccountSheetOpen} onOpenChange={setIsAccountSheetOpen}>
          <SheetContent
            side="bottom"
            showCloseButton={false}
            className="rounded-t-[28px] border-t-0 bg-card px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-6 text-card-foreground"
          >
            <div className="flex items-center gap-3">
              {avatar}
              <SheetTitle className="min-w-0 flex-1 truncate font-display text-xl uppercase text-card-foreground">
                {user?.username}
              </SheetTitle>
              <SheetClose asChild>
                <button type="button" aria-label="Close account menu" className="flex size-10 items-center justify-center rounded-full border-2 border-border text-card-foreground">
                  <span aria-hidden="true">×</span>
                </button>
              </SheetClose>
            </div>
            {statisticsGrid}
            <Link
              href="/settings"
              onClick={() => setIsAccountSheetOpen(false)}
              className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary font-display text-sm text-primary-foreground shadow-xs"
            >
              <IconSettings className="size-4" aria-hidden="true" />
              Profile settings
            </Link>
            <div className="mt-3 flex flex-col">
              <button
                type="button"
                onClick={() => {
                  setIsAccountSheetOpen(false);
                  setIsHelpOpen(true);
                }}
                className={ACCOUNT_ROW_CLASSES}
              >
                <CircleHelp className="size-5 text-muted-foreground" aria-hidden="true" />
                <span className="flex-1">How to play</span>
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
                className={ACCOUNT_ROW_CLASSES}
              >
                {mounted && resolvedTheme === "dark" ? (
                  <Sun className="size-5 text-muted-foreground" aria-hidden="true" />
                ) : (
                  <Moon className="size-5 text-muted-foreground" aria-hidden="true" />
                )}
                <span className="flex-1">{mounted && resolvedTheme === "dark" ? "Light theme" : "Dark theme"}</span>
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              </button>
              {isAdmin ? (
                <Link href="/admin" onClick={() => setIsAccountSheetOpen(false)} className={ACCOUNT_ROW_CLASSES}>
                  <Shield className="size-5 text-muted-foreground" aria-hidden="true" />
                  <span className="flex-1">Admin</span>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                </Link>
              ) : null}
              <button type="button" onClick={handleLogout} className="flex min-h-12 w-full items-center gap-3 px-1 py-3 text-left font-semibold text-destructive">
                <LogOut className="size-5" aria-hidden="true" />
                <span className="flex-1">Log out</span>
                <ChevronRight className="size-4" aria-hidden="true" />
              </button>
              <Link href="/legal" onClick={() => setIsAccountSheetOpen(false)} className={ACCOUNT_ROW_CLASSES}>
                <span className="flex-1 text-sm text-muted-foreground">Legal</span>
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              </Link>
            </div>
          </SheetContent>
        </Sheet>
        <HowToPlaySheet open={isHelpOpen} onOpenChange={setIsHelpOpen} />
      </>
    );
  }

  return (
    <div className="flex flex-col items-center gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="avatar-initial flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-sidebar-border bg-primary font-display text-base text-primary-foreground"
          >
            {avatarInitial}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          className="w-[min(290px,calc(100vw-96px))] overflow-hidden rounded-[18px] border-[3px] border-border-strong bg-card p-0 shadow-lg"
          side="right"
          align="end"
          sideOffset={12}
        >
          <div className="flex items-start gap-3 bg-primary/20 p-4">
            {avatar}
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 pt-0.5">
              <span className="truncate font-display text-base text-card-foreground">
                {user?.username}
              </span>
            </div>
          </div>
          {statisticsGrid}
          <div className="flex flex-col gap-2 px-4 pb-4">
            <Link
              href="/settings"
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary font-display text-sm text-primary-foreground shadow-xs"
            >
              <IconSettings className="size-4" aria-hidden="true" />
              Profile settings
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-full font-semibold text-destructive"
            >
              <IconLogout className="size-4" aria-hidden="true" />
              Log out
            </button>
            <Link
              href="/legal"
              className="text-center text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
            >
              Legal
            </Link>
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="text-[10px] text-sidebar-foreground">Profile</span>
    </div>
  );
}
