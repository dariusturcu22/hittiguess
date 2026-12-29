"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, CircleHelp, FileText, LogOut, Moon, Settings, Shield, type LucideIcon } from "lucide-react";

import { ProfilePictureEditor } from "@/components/profile-picture-editor";
import { GUEST_AUTH_PROVIDER } from "@/components/report-dialog";
import { ProfileStatistics } from "@/components/profile-statistics";
import { UserDetailDTORole, type UserDetailDTO } from "@/hooks/models";

const EMPTY_LINE = "\u00a0";
// The server adds this to the username of a guest whose name is already taken.
const GUEST_NAME_SUFFIX = /#[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function shownName(user: UserDetailDTO | undefined): string {
  if (!user?.username) return EMPTY_LINE;
  return user.provider === GUEST_AUTH_PROVIDER ? user.username.replace(GUEST_NAME_SUFFIX, "") : user.username;
}

interface ProfileMenuProps {
  user: UserDetailDTO | undefined;
  /** The dialog title element of the surface around the menu. */
  renderName: (name: string) => ReactNode;
  onNavigate: () => void;
  onLogout: () => void;
  /** The phone sheet carries the two actions that a computer has in its side menu. */
  phoneActions?: {
    onOpenHelp: () => void;
    isDarkTheme: boolean;
    onToggleTheme: () => void;
  };
}

function RowContent({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <>
      <Icon className="profile-row-icon" aria-hidden="true" />
      <span className="profile-row-label">{label}</span>
    </>
  );
}

function RowChevron() {
  return <ChevronRight className="profile-row-chevron" aria-hidden="true" />;
}

export function ProfileMenu({ user, renderName, onNavigate, onLogout, phoneActions }: ProfileMenuProps) {
  const isGuest = user?.provider === GUEST_AUTH_PROVIDER;
  return (
    <>
      <div className="profile-head">
        <ProfilePictureEditor user={user} />
        <div className="profile-identity">
          {renderName(shownName(user))}
          <p className="profile-email">{user?.email ?? EMPTY_LINE}</p>
        </div>
      </div>

      {isGuest ? null : (
        <>
          <ProfileStatistics userId={user?.id} />
          <Link href="/settings" onClick={onNavigate} className="profile-row">
            <RowContent icon={Settings} label="Settings" />
            <RowChevron />
          </Link>
        </>
      )}
      {phoneActions ? (
        <>
          <button type="button" onClick={phoneActions.onOpenHelp} className="profile-row">
            <RowContent icon={CircleHelp} label="How to play" />
            <RowChevron />
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={phoneActions.isDarkTheme}
            onClick={phoneActions.onToggleTheme}
            className="profile-row"
          >
            <RowContent icon={Moon} label="Dark theme" />
            <span className="profile-switch" aria-hidden="true" />
          </button>
        </>
      ) : null}
      <Link href="/legal" onClick={onNavigate} className="profile-row">
        <RowContent icon={FileText} label="Legal" />
        <RowChevron />
      </Link>
      {user?.role === UserDetailDTORole.ADMIN ? (
        <Link href="/admin" onClick={onNavigate} className="profile-row">
          <RowContent icon={Shield} label="Admin" />
          <RowChevron />
        </Link>
      ) : null}
      <hr className="profile-divider" />
      <button type="button" onClick={onLogout} className="profile-row is-danger">
        <RowContent icon={LogOut} label="Log out" />
      </button>
    </>
  );
}
