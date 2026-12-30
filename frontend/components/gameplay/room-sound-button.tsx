"use client";

import { useState, type ReactNode } from "react";
import { Mic } from "lucide-react";

import { ModalSurface } from "@/components/modal-surface";
import type { RoomMicrophone } from "@/hooks/use-room-microphone";

const BUTTON_LABEL = "Move the bars with the music";

interface RoomSoundCardProps {
  // Null where the bars cannot listen, and then only the card shows.
  microphone: RoomMicrophone | null;
  children: ReactNode;
}

// The hidden card with a small microphone on its corner.
export function RoomSoundCard({ microphone, children }: RoomSoundCardProps) {
  return <div className="relative">
    {children}
    {microphone ? <RoomSoundButton microphone={microphone} /> : null}
  </div>;
}

function RoomSoundButton({ microphone }: { microphone: RoomMicrophone }) {
  const [isAsking, setIsAsking] = useState(false);
  const isQuestionOpen = isAsking && microphone.stream === null;

  function press() {
    if (microphone.isOn) {
      setIsAsking(false);
      microphone.turnOff();
    } else if (microphone.hasAgreed) {
      microphone.turnOn();
    } else {
      setIsAsking(true);
    }
  }

  function close() {
    setIsAsking(false);
    if (microphone.stream === null) microphone.turnOff();
  }

  return <>
    <button
      type="button"
      onClick={press}
      aria-label={BUTTON_LABEL}
      title={BUTTON_LABEL}
      aria-pressed={microphone.stream !== null}
      className={`game-press absolute -bottom-3 left-[calc(100%-1.125rem)] z-10 [[data-game-layout=compact]_&]:bottom-0 [[data-game-layout=compact]_&]:left-[calc(100%-0.375rem)] flex size-10 items-center justify-center rounded-full border-2 before:absolute before:-inset-1 before:content-[''] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring ${microphone.stream ? "border-green bg-green text-green-foreground" : "border-border-strong bg-card text-card-foreground hover:border-primary"}`}
    >
      <Mic className="size-[18px]" strokeWidth={2.4} aria-hidden="true" />
    </button>
    <ModalSurface open={isQuestionOpen} onOpenChange={(isOpen) => { if (!isOpen) close(); }} title="Move with the music?" showHandleOnPhone>
      <p className="text-base leading-relaxed text-muted-foreground">The bars listen through your microphone. The sound stays on your phone.</p>
      {microphone.isBlocked ? <p role="alert" className="text-sm font-semibold text-destructive">The microphone is blocked. Allow it in your browser settings.</p> : null}
      <div className="flex gap-3">
        <button type="button" onClick={close} className="lib-btn lib-btn-secondary min-h-12 flex-1">Not now</button>
        <button type="button" onClick={microphone.turnOn} disabled={microphone.isOn} className="lib-btn lib-btn-primary min-h-12 flex-1">Turn on</button>
      </div>
    </ModalSurface>
  </>;
}
