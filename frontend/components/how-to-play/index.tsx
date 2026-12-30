"use client";

import { useState, type ReactNode } from "react";
import dynamic from "next/dynamic";

import { ModalSurface } from "@/components/modal-surface";

const POP_UP_WIDTH_PIXELS = 1000;
const TITLE = "How to play";

// The game parts in the pictures load when the pop-up opens, so no page gets heavier.
const HowToPlay = dynamic(() => import("./how-to-play").then((module) => module.HowToPlay), {
  ssr: false,
  loading: () => <p role="status" className="py-16 text-center text-sm text-muted-foreground">Loading…</p>,
});

export function HowToPlayPopUp({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <ModalSurface
      open={open}
      onOpenChange={onOpenChange}
      title={TITLE}
      width={POP_UP_WIDTH_PIXELS}
      showCloseOnPhone
      showCloseOnComputer
      closeLabel="Close how to play"
      className="how-to-play-pop-up"
    >
      <HowToPlay />
    </ModalSurface>
  );
}

export function HowToPlayButton({ className, children }: { className?: string; children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" aria-label={TITLE} className={className} onClick={() => setIsOpen(true)}>
        {children}
      </button>
      <HowToPlayPopUp open={isOpen} onOpenChange={setIsOpen} />
    </>
  );
}
