"use client";

import { useRef, useState, type CSSProperties } from "react";
import { Crown } from "lucide-react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/shadcn/dropdown-menu";
import { PictureWithFallback } from "@/components/user-avatar";
import type { MemberDTO } from "@/hooks/models/memberDTO";
import type { LobbyArrangement } from "@/hooks/use-lobby-orbit";
import { useMovingItems } from "@/hooks/use-moving-items";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { memberColorClass, memberInitial, memberName, memberNumber } from "@/lib/lobby-model";
import { COMPACT_SEAT, seatFraction } from "@/lib/lobby-orbit";

const INITIAL_SIZE_SHARE_OF_AVATAR = 0.36;
// A lobby with more places than this gets more columns, so every place fits without scrolling.
const ROOMY_GRID_PLACES = 9;
const ROOMY_GRID = { phoneColumns: 3, wideColumns: 4, classes: "grid-cols-3 md:grid-cols-4" };
const CROWDED_GRID = { phoneColumns: 4, wideColumns: 8, classes: "grid-cols-4 md:grid-cols-8" };
// On a phone the seat follows the window, and gives a little of its height to each row of names.
// From the tablet size it follows the height that the rest of the lobby leaves.
const GRID_SEAT_SIZE_CLASSES = "size-[clamp(24px,var(--seat-size),72px)] text-[length:clamp(11px,calc(var(--seat-size)*0.36),26px)] [--seat-size:max(min(40px,17vw),min(17vw,calc(8dvh-var(--named-rows)*2px)))] md:[--seat-size:calc((100cqh-22px-var(--named-rows)*20px)/var(--seat-rows)-8px)]";

interface LobbyPlayersProps {
  capacity: number;
  members: MemberDTO[];
  currentUserId: number | undefined;
  arrangement: LobbyArrangement;
  /** Present only for the admin, whose avatars of other players open a menu. */
  onRemove?: (member: MemberDTO) => void;
  onPromote?: (member: MemberDTO) => void;
  /** Absent for a guest, who cannot report. */
  onReport?: (member: MemberDTO) => void;
}

function Avatar({ member }: { member: MemberDTO }) {
  const ringClass = member.isConnected
    ? "shadow-[0_0_0_3px_var(--background),0_0_0_5px_var(--green)]"
    : "shadow-[0_0_0_3px_var(--background),0_0_0_5px_var(--border)] opacity-45";
  return (
    <>
      <span aria-hidden="true" className={`avatar-initial flex size-full items-center justify-center rounded-full font-display ${memberColorClass(member)} ${ringClass}`}>
        <PictureWithFallback pictureUrls={[member.avatarUrl]} fallback={memberInitial(member)} />
      </span>
      {member.isAdmin ? <Crown aria-hidden="true" className="absolute -right-[3px] -top-[9px] size-[clamp(14px,50%,24px)] fill-warning text-warning-ink" /> : null}
    </>
  );
}

function memberFacts(member: MemberDTO): string {
  return [member.isAdmin ? "admin" : null, member.isConnected ? null : "away"].filter(Boolean).join(", ");
}

export function LobbyPlayers({ capacity, members, currentUserId, arrangement, onRemove, onPromote, onReport }: LobbyPlayersProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [openMenuMemberNumber, setOpenMenuMemberNumber] = useState<number | null>(null);
  const isOrbit = arrangement.kind === "orbit";
  const listReference = useRef<HTMLUListElement>(null);
  // The seats of the ellipse move by their own offset, so only the grid needs this.
  useMovingItems(listReference, !isOrbit && !prefersReducedMotion);
  const avatarSize = isOrbit ? arrangement.orbit.seat.avatar : null;
  const isCompact = avatarSize === COMPACT_SEAT.avatar;
  const freeSeatCount = isOrbit ? 0 : Math.max(0, capacity - members.length);
  const avatarStyle: CSSProperties | undefined = avatarSize === null
    ? undefined
    : { width: avatarSize, height: avatarSize, fontSize: Math.round(avatarSize * INITIAL_SIZE_SHARE_OF_AVATAR) };
  const avatarSizeClass = isOrbit ? "" : GRID_SEAT_SIZE_CLASSES;
  const grid = capacity > ROOMY_GRID_PLACES ? CROWDED_GRID : ROOMY_GRID;
  const gridStyle: CSSProperties | undefined = isOrbit ? undefined : {
    ["--phone-seat-rows" as string]: Math.ceil(capacity / grid.phoneColumns),
    ["--wide-seat-rows" as string]: Math.ceil(capacity / grid.wideColumns),
    ["--phone-named-rows" as string]: Math.ceil(members.length / grid.phoneColumns),
    ["--wide-named-rows" as string]: Math.ceil(members.length / grid.wideColumns),
  };

  return (
    <ul
      ref={listReference}
      aria-label={`Players, ${members.length} of ${capacity}`}
      data-arrangement={arrangement.kind}
      data-paused={openMenuMemberNumber !== null || undefined}
      style={gridStyle}
      className={isOrbit
        ? `pointer-events-none absolute inset-0 z-10 ${prefersReducedMotion ? "" : "lobby-orbit-turning"}`
        : `grid w-full max-w-[420px] shrink-0 gap-y-2 [--named-rows:var(--phone-named-rows)] [--seat-rows:var(--phone-seat-rows)] md:min-h-[calc(var(--seat-rows)*40px+var(--named-rows)*20px+22px)] md:max-w-[960px] md:flex-1 md:basis-0 md:content-center md:gap-y-1.5 md:px-4 md:pt-3 md:[container-type:size] md:[--named-rows:var(--wide-named-rows)] md:[--seat-rows:var(--wide-seat-rows)] ${grid.classes}`}
    >
      {members.map((member, memberIndex) => {
        const name = memberName(member);
        const number = memberNumber(member);
        const isCurrentUser = member.userId === currentUserId;
        const facts = memberFacts(member);
        const canManage = Boolean(onRemove && onPromote);
        const hasMenu = !isCurrentUser && (canManage || Boolean(onReport));
        const seatStyle: CSSProperties | undefined = arrangement.kind === "orbit"
          ? {
            width: arrangement.orbit.seat.nameWidth,
            offsetPath: `path('${arrangement.path}')`,
            offsetRotate: "0deg",
            offsetAnchor: `${arrangement.orbit.seat.nameWidth / 2}px ${arrangement.orbit.seat.avatar / 2}px`,
            ["--lobby-seat-offset" as string]: `${(seatFraction(memberIndex, members.length) * 100).toFixed(3)}%`,
          }
          : undefined;
        return (
          <li
            key={member.id ?? number}
            data-moving-key={member.id ?? number}
            style={seatStyle}
            className={`flex min-w-0 flex-col items-center ${isOrbit ? `lobby-seat absolute left-0 top-0 ${isCompact ? "gap-2" : "gap-3 max-md:gap-2"}` : "gap-1 px-1"}`}
          >
            {hasMenu ? (
              <DropdownMenu open={openMenuMemberNumber === number} onOpenChange={(isOpen) => setOpenMenuMemberNumber(isOpen ? number : null)}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={[name, facts, "options"].filter(Boolean).join(", ")}
                    style={avatarStyle}
                    className={`pointer-events-auto relative cursor-pointer rounded-full outline-none focus-visible:ring-4 focus-visible:ring-ring ${avatarSizeClass}`}
                  >
                    <Avatar member={member} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="min-w-[190px] rounded-2xl border-2 border-border p-1.5">
                  {canManage ? (
                    <>
                      <DropdownMenuItem className="min-h-11 rounded-xl px-3 font-semibold" onSelect={() => onPromote?.(member)}>Make host</DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" className="min-h-11 rounded-xl px-3 font-semibold" onSelect={() => onRemove?.(member)}>Remove</DropdownMenuItem>
                    </>
                  ) : null}
                  {onReport ? (
                    <DropdownMenuItem className="min-h-11 rounded-xl px-3 font-semibold" onSelect={() => onReport(member)}>Report</DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <span style={avatarStyle} className={`pointer-events-auto relative block rounded-full ${avatarSizeClass}`}>
                <Avatar member={member} />
              </span>
            )}
            <strong title={name} className={`pointer-events-auto block max-w-full truncate font-medium text-foreground ${isOrbit ? "text-[15px] leading-[18px]" : "text-xs leading-4 md:text-[15px]"}`}>
              {name}
              {isCurrentUser ? <span className={isOrbit ? "sr-only" : "text-primary"}> (you)</span> : null}
              {facts ? <span className="sr-only">, {facts}</span> : null}
            </strong>
          </li>
        );
      })}
      {Array.from({ length: freeSeatCount }, (_, seatIndex) => (
        // The key is the seat itself, so a new player takes one seat and the other seats stay.
        <li key={`seat-${members.length + seatIndex}`} aria-hidden="true" className="flex justify-center">
          <span className={`${GRID_SEAT_SIZE_CLASSES} rounded-full border-2 border-dashed border-border`} />
        </li>
      ))}
    </ul>
  );
}
