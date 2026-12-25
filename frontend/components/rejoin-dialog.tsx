"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/shadcn/alert-dialog";
import type { HeldSeat } from "@/hooks/use-held-seat";

interface RejoinDialogProps {
  seat: HeldSeat | null;
  onRejoin: (groupId: number) => void;
  // Left out for a guest, who has no other place to go.
  onDismiss?: () => void;
}

export function RejoinDialog({ seat, onRejoin, onDismiss }: RejoinDialogProps) {
  if (!seat) return null;
  return (
    <AlertDialog open onOpenChange={(isOpen) => { if (!isOpen) onDismiss?.(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>You left the {seat.isInGame ? "game" : "lobby"}. Rejoin?</AlertDialogTitle>
          <AlertDialogDescription>Your seat is still there.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          {onDismiss ? <AlertDialogCancel>Not now</AlertDialogCancel> : null}
          <AlertDialogAction onClick={() => onRejoin(seat.groupId)}>Rejoin</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
