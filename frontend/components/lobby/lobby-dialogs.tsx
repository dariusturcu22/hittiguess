"use client";

import { Loader2, LogOut } from "lucide-react";

import { DialogError } from "@/components/dialog-error";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/shadcn/alert-dialog";
import type { MemberDTO } from "@/hooks/models/memberDTO";
import { MINIMUM_PLAYERS_TO_START } from "@/lib/lobby-model";

const LOBBY_REMOVAL_DESCRIPTION = "They leave now and can't come back.";

export function RemoveMemberDialog({ member, onConfirm, onClose, description = LOBBY_REMOVAL_DESCRIPTION }: { member: MemberDTO | null; onConfirm: () => void; onClose: () => void; description?: string }) {
  return (
    <AlertDialog open={member !== null} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {member?.displayName || "this player"}?</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>Remove</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

interface PromoteDialogProps {
  member: MemberDTO | null;
  isPending: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}

export function PromoteMemberDialog({ member, isPending, error, onConfirm, onClose }: PromoteDialogProps) {
  return (
    <AlertDialog open={member !== null} onOpenChange={(isOpen) => { if (!isOpen && !isPending) onClose(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Make {member?.displayName || "this player"} the host?</AlertDialogTitle>
          <AlertDialogDescription>They become the host. You stop being the host.</AlertDialogDescription>
        </AlertDialogHeader>
        <DialogError message={error} />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <button type="button" onClick={onConfirm} disabled={isPending} className="cursor-pointer rounded-full bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-60">
            {isPending ? "Changing..." : "Make host"}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function MinimumPlayersDialog({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  return (
    <AlertDialog open={isOpen} onOpenChange={(nextOpen) => { if (!nextOpen) onClose(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Not enough players</AlertDialogTitle>
          <AlertDialogDescription>Need at least {MINIMUM_PLAYERS_TO_START} players to start. Invite someone first.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction onClick={onClose}>Got it</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function LeaveLobbyButton({ isPending, onConfirm }: { isPending: boolean; onConfirm: () => void }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <button
          type="button"
          data-orbit-obstacle=""
          aria-label="Leave lobby"
          disabled={isPending}
          className="inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border-2 border-destructive px-[18px] text-sm max-md:flex-1 max-md:bg-background max-md:px-2 max-md:text-[15px] font-semibold text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-60 md:absolute md:bottom-6 md:right-6 md:z-20"
        >
          {isPending ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4 max-md:hidden" />}
          <span>Leave<span className="max-md:hidden"> lobby</span></span>
        </button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Leave the lobby?</AlertDialogTitle>
          <AlertDialogDescription>You can come back with the code while the lobby is open.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>Leave</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
