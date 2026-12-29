"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  Check,
  Crown,
  Eye,
  Flag,
  MoreVertical,
  Plus,
  Trash2,
  UserX,
} from "lucide-react";
import { toast } from "sonner";

import { PictureWithFallback } from "@/components/user-avatar";
import { ModalSurface } from "@/components/modal-surface";
import { ReportDialog, type ReportTarget } from "@/components/report-dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shadcn/popover";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  getGetMembersQueryKey,
  getGetPlaylistQueryKey,
  useBanMember,
  useKickMember,
  useUpdateMemberGrants,
} from "@/hooks/generated/playlist-management/playlist-management";
import type { PlaylistMemberDTO } from "@/hooks/models/playlistMemberDTO";

const VISIBLE_STACK_MEMBER_COUNT = 3;
const MEMBER_AVATAR_COLORS = [
  "var(--primary)",
  "var(--blue)",
  "var(--warning)",
  "var(--pink)",
  "var(--green)",
  "var(--accent)",
];

type GrantKey = "canRead" | "canWrite" | "canDelete";

const GRANT_DEFINITIONS: Array<{ key: GrantKey; label: string; icon: React.ReactNode }> = [
  { key: "canRead", label: "Read", icon: <Eye className="size-[14px]" aria-hidden="true" /> },
  { key: "canWrite", label: "Add songs", icon: <Plus className="size-[14px]" aria-hidden="true" /> },
  { key: "canDelete", label: "Remove songs", icon: <Trash2 className="size-[14px]" aria-hidden="true" /> },
];

function memberName(member: PlaylistMemberDTO): string {
  return member.displayName || member.username || "Member";
}

function memberInitial(member: PlaylistMemberDTO): string {
  return memberName(member).charAt(0).toUpperCase();
}

function joinedLabel(joinedAt?: string): string {
  if (!joinedAt) {
    return "Member";
  }
  return `Joined ${new Intl.DateTimeFormat("en", { month: "short", year: "numeric" }).format(new Date(joinedAt))}`;
}

function avatarColor(index: number): string {
  return MEMBER_AVATAR_COLORS[index % MEMBER_AVATAR_COLORS.length];
}

function MemberAvatar({ member, index, className }: { member: PlaylistMemberDTO; index: number; className?: string }) {
  return (
    <span
      className={`lib-avatar ${className ?? ""}`}
      style={{ backgroundColor: avatarColor(index) }}
      aria-hidden="true"
    >
      <PictureWithFallback pictureUrls={[member.avatarUrl]} fallback={memberInitial(member)} />
    </span>
  );
}

interface PlaylistMembersProps {
  playlistId: number;
  members: PlaylistMemberDTO[];
  isOwnerViewer: boolean;
  /** Set where members can report each other. */
  currentUserId?: number;
}

export function PlaylistMembers({ playlistId, members, isOwnerViewer, currentUserId }: PlaylistMembersProps) {
  const isMobile = useIsMobile();
  const [popoverOpen, setPopoverOpen] = React.useState(false);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const memberCount = members.length;
  const visibleMembers = members.slice(0, VISIBLE_STACK_MEMBER_COUNT);
  const overflowCount = memberCount - VISIBLE_STACK_MEMBER_COUNT;

  const stack = (
    <>
      {visibleMembers.map((member, index) => (
        <MemberAvatar key={member.userId ?? index} member={member} index={index} />
      ))}
      {overflowCount > 0 ? <span className="lib-member-more">+{overflowCount}</span> : null}
    </>
  );
  const ariaLabel = `Members (${memberCount})`;

  if (isMobile) {
    return (
      <>
        <button
          type="button"
          className="lib-member-stack"
          aria-label={ariaLabel}
          aria-haspopup="dialog"
          aria-expanded={sheetOpen}
          onClick={() => setSheetOpen(true)}
        >
          {stack}
        </button>
        <ModalSurface
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          title={`Members (${memberCount})`}
          showCloseOnPhone
        >
          <div>
            <MembersList
              playlistId={playlistId}
              members={members}
              isOwnerViewer={isOwnerViewer}
              currentUserId={currentUserId}
            />
          </div>
        </ModalSurface>
      </>
    );
  }

  return (
    <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="lib-member-stack" aria-label={ariaLabel} aria-haspopup="dialog">
          {stack}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="lib-member-pop" aria-label="Members">
        <h3 className="lib-member-pop-title">Members ({memberCount})</h3>
        <div>
          <MembersList
            playlistId={playlistId}
            members={members}
            isOwnerViewer={isOwnerViewer}
            currentUserId={currentUserId}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}

function MembersList({
  playlistId,
  members,
  isOwnerViewer,
  currentUserId,
}: {
  playlistId: number;
  members: PlaylistMemberDTO[];
  isOwnerViewer: boolean;
  currentUserId: number | undefined;
}) {
  const queryClient = useQueryClient();
  const updateGrants = useUpdateMemberGrants();
  const kickMember = useKickMember();
  const banMember = useBanMember();
  const [openPermissionsUserId, setOpenPermissionsUserId] = React.useState<number | null>(null);
  const [banTarget, setBanTarget] = React.useState<PlaylistMemberDTO | null>(null);
  const [reportTarget, setReportTarget] = React.useState<ReportTarget | null>(null);

  React.useEffect(() => {
    if (openPermissionsUserId === null) {
      return;
    }
    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      if (target.closest("[data-permission-menu]") || target.closest("[data-permission-trigger]")) {
        return;
      }
      setOpenPermissionsUserId(null);
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [openPermissionsUserId]);

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: getGetMembersQueryKey(playlistId) });
    void queryClient.invalidateQueries({ queryKey: getGetPlaylistQueryKey(playlistId) });
  }

  function toggleGrant(member: PlaylistMemberDTO, key: GrantKey) {
    if (member.userId == null) {
      return;
    }
    updateGrants.mutate(
      {
        playlistId,
        userId: member.userId,
        data: {
          canRead: member.canRead,
          canWrite: member.canWrite,
          canDelete: member.canDelete,
          [key]: !member[key],
        },
      },
      {
        onSuccess: () => {
          invalidate();
          toast.success("Member access updated");
        },
        onError: () => toast.error("Couldn't update that member's access. Try again."),
      },
    );
  }

  function kick(member: PlaylistMemberDTO) {
    if (member.userId == null) {
      return;
    }
    kickMember.mutate(
      { playlistId, userId: member.userId },
      {
        onSuccess: () => {
          invalidate();
          toast.success("Member kicked");
        },
        onError: () => toast.error("Couldn't kick that member. Try again."),
      },
    );
  }

  function confirmBan() {
    if (!banTarget || banTarget.userId == null) {
      return;
    }
    const targeted = banTarget;
    banMember.mutate(
      { playlistId, userId: targeted.userId as number },
      {
        onSuccess: () => {
          setBanTarget(null);
          invalidate();
          toast.success("Member banned");
        },
        onError: () => toast.error("Couldn't ban that member. Try again."),
      },
    );
  }

  const banName = banTarget ? memberName(banTarget) : "";

  return (
    <>
      {members.map((member, index) => {
        const name = memberName(member);
        const canManage = isOwnerViewer && !member.owner && member.userId != null;
        const permissionsOpen = canManage && openPermissionsUserId === member.userId;
        return (
          <div key={member.userId ?? index} className="lib-member-entry">
            <MemberAvatar member={member} index={index} className="lib-member-avatar" />
            <div className="lib-grow">
              <strong className="lib-member-name lib-one-line">{name}</strong>
              <span className="lib-member-sub">
                {member.owner ? "Playlist admin" : joinedLabel(member.joinedAt)}
              </span>
            </div>
            {member.owner ? (
              <span className="lib-owner-crown" role="img" aria-label="Owner">
                <Crown className="size-4" aria-hidden="true" />
              </span>
            ) : null}
            {currentUserId !== undefined && member.userId != null && member.userId !== currentUserId ? (
              <button
                type="button"
                className="lib-icon-btn lib-icon-btn-small"
                aria-label={`Report ${name}`}
                onClick={() => setReportTarget({ type: "user", userId: member.userId as number, name })}
              >
                <Flag className="size-4" aria-hidden="true" />
              </button>
            ) : null}
            {canManage ? (
              <div className="lib-member-actions">
                <button
                  type="button"
                  className={`lib-icon-btn lib-icon-btn-small ${permissionsOpen ? "lib-icon-btn-open" : ""}`}
                  aria-label={`Permissions for ${name}`}
                  aria-haspopup="menu"
                  aria-expanded={permissionsOpen}
                  data-permission-trigger
                  onClick={() =>
                    setOpenPermissionsUserId((current) =>
                      current === member.userId ? null : (member.userId as number),
                    )
                  }
                >
                  <MoreVertical className="size-4" aria-hidden="true" />
                </button>
                <span className="lib-hint-wrap">
                  <button
                    type="button"
                    className="lib-icon-btn lib-icon-btn-small"
                    aria-label={`Kick ${name}`}
                    onClick={() => kick(member)}
                  >
                    <UserX className="size-4" aria-hidden="true" />
                  </button>
                  <span className="lib-hint" aria-hidden="true">Kick, can rejoin</span>
                </span>
                <span className="lib-hint-wrap">
                  <button
                    type="button"
                    className="lib-icon-btn lib-icon-btn-small lib-icon-btn-danger"
                    aria-label={`Ban ${name}`}
                    onClick={() => setBanTarget(member)}
                  >
                    <Ban className="size-4" aria-hidden="true" />
                  </button>
                  <span className="lib-hint" aria-hidden="true">Ban, can&apos;t rejoin</span>
                </span>
              </div>
            ) : null}
            {permissionsOpen ? (
              <div
                className="lib-permission-menu"
                role="menu"
                aria-label={`Permissions for ${name}`}
                data-permission-menu
              >
                {GRANT_DEFINITIONS.map((grant) => {
                  const isOn = Boolean(member[grant.key]);
                  return (
                    <button
                      key={grant.key}
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={isOn}
                      className="lib-permission"
                      onClick={() => toggleGrant(member, grant.key)}
                    >
                      {grant.icon}
                      <span className="lib-grow">{grant.label}</span>
                      <span className="lib-permission-box" aria-hidden="true">
                        {isOn ? <Check className="size-3.5" /> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        );
      })}
      {reportTarget ? <ReportDialog target={reportTarget} onClose={() => setReportTarget(null)} /> : null}
      <ModalSurface
        open={banTarget !== null}
        onOpenChange={(open) => {
          if (!open) setBanTarget(null);
        }}
        title={`Ban ${banName}?`}
        footer={
          <>
            <button type="button" className="lib-btn lib-btn-secondary" onClick={() => setBanTarget(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="lib-btn lib-btn-danger-solid"
              disabled={banMember.isPending}
              onClick={confirmBan}
            >
              Ban
            </button>
          </>
        }
      >
        <p className="lib-dialog-text">{banName} can&apos;t rejoin this playlist.</p>
      </ModalSurface>
    </>
  );
}
