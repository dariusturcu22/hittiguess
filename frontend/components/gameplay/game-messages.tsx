"use client";

import { Check } from "lucide-react";

import type { PlayerDTO } from "@/hooks/models/playerDTO";
import type { VisibleGameMessage } from "@/hooks/use-game-messages";
import { useLeavingValue } from "@/hooks/use-leaving-value";
import type { GameLayoutKind } from "@/lib/game-screen-layout";
import { PlayerAvatar } from "./game-pieces";

const STACK_CLASSES: Record<GameLayoutKind, string> = {
  phone: "right-4 top-[156px] items-end [--message-shift-x:12px]",
  wide: "right-6 top-[84px] items-end [--message-shift-x:12px]",
  // The bottom row is the only place on a compact screen that covers no card, field or clock.
  compact: "inset-x-2 bottom-2 items-center [--message-shift-y:8px]",
};

const NOTICE_KEY = -1;

interface GameMessagesProps {
  messages: VisibleGameMessage[];
  // A notice of the game itself, shown as the newest line.
  noticeText?: string | null;
  players: PlayerDTO[];
  layoutKind: GameLayoutKind;
}

// Messages never take a tap, so they can lie over a control for a moment without blocking it.
export function GameMessages({ messages, noticeText = null, players, layoutKind }: GameMessagesProps) {
  const { shownValue: shownNotice, isLeaving: isNoticeLeaving } = useLeavingValue(noticeText);
  const allMessages = shownNotice === null ? messages : [...messages, { key: NOTICE_KEY, text: shownNotice, isLeaving: isNoticeLeaving }];
  const shownMessages = layoutKind === "compact" ? allMessages.slice(-1) : allMessages;
  return <div aria-hidden="true" data-game-messages="" className={`pointer-events-none absolute z-30 flex flex-col gap-1.5 ${STACK_CLASSES[layoutKind]}`}>
    {shownMessages.map((message) => {
      const playerIndex = players.findIndex((player) => player.id === message.playerId);
      return <div key={message.key} data-game-message="" data-leaving={message.isLeaving || undefined} className={`gameplay-message flex min-h-10 max-w-[min(340px,calc(100vw-2rem))] items-center gap-2 rounded-[20px] border-2 border-border bg-card py-1 text-[13px] font-semibold leading-tight text-card-foreground ${playerIndex >= 0 ? "pl-1.5" : "pl-3.5"} pr-3.5`}>
        {playerIndex >= 0 ? <PlayerAvatar name={message.playerName} avatarUrl={players.at(playerIndex)?.avatarUrl} colorIndex={playerIndex} className="size-7 text-xs" /> : null}
        <span className="min-w-0 [overflow-wrap:anywhere]">{message.text}</span>
        {playerIndex >= 0 ? <Check className="size-4 shrink-0 text-green" strokeWidth={3} /> : null}
      </div>;
    })}
  </div>;
}
