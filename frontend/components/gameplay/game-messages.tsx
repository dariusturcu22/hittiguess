"use client";

import { Check } from "lucide-react";

import type { PlayerDTO } from "@/hooks/models/playerDTO";
import type { VisibleGameMessage } from "@/hooks/use-game-messages";
import { useLeavingValue } from "@/hooks/use-leaving-value";
import type { GameLayoutKind } from "@/lib/game-screen-layout";
import { PlayerAvatar } from "./game-pieces";

const STACK_CLASSES: Record<GameLayoutKind, string> = {
  // The row between the menu and the Leave button is the only place on a phone that covers no card, field or clock.
  phone: "inset-x-[76px] top-6 [--message-shift-y:-8px]",
  wide: "right-6 top-[84px] items-end [--message-shift-x:12px]",
  compact: "inset-x-2 bottom-2 items-center [--message-shift-y:8px]",
};
const COMPACT_HEADER_CLASSES = "inset-x-[56px] top-2 [--message-shift-y:-8px]";

const NOTICE_KEY = -1;

interface GameMessagesProps {
  messages: VisibleGameMessage[];
  // A notice of the game itself, shown as the newest line.
  noticeText?: string | null;
  players: PlayerDTO[];
  layoutKind: GameLayoutKind;
  // A compact screen with the turn title on its own row has a free header row above it.
  hasFreeHeaderRow?: boolean;
}

// A player can guess two things in a round, so two messages of one player mean both.
function newestMessage(messages: VisibleGameMessage[]): VisibleGameMessage[] {
  const newest = messages.at(-1);
  if (!newest) return [];
  const hasGuessedBoth = newest.playerId !== undefined && messages.filter((message) => message.playerId === newest.playerId).length > 1;
  return [hasGuessedBoth ? { ...newest, text: `${newest.playerName ?? "A player"} guessed both` } : newest];
}

// A long name is cut, so what the player guessed always stays readable.
function MessageText({ message, isNarrow }: { message: VisibleGameMessage; isNarrow: boolean }) {
  const { playerName, text } = message;
  if (!isNarrow || !playerName || !text.startsWith(`${playerName} `)) return <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>;
  return <span className="flex min-w-0 flex-1 flex-col"><span className="truncate">{playerName} </span><span className="font-medium">{text.slice(playerName.length + 1)}</span></span>;
}

// Messages never take a tap, so they can lie over a control for a moment without blocking it.
export function GameMessages({ messages, noticeText = null, players, layoutKind, hasFreeHeaderRow = false }: GameMessagesProps) {
  const { shownValue: shownNotice, isLeaving: isNoticeLeaving } = useLeavingValue(noticeText);
  const allMessages = shownNotice === null ? messages : [...messages, { key: NOTICE_KEY, text: shownNotice, isLeaving: isNoticeLeaving }];
  const isNarrow = layoutKind !== "wide";
  const shownMessages = isNarrow ? newestMessage(allMessages) : allMessages;
  const stackClasses = layoutKind === "compact" && hasFreeHeaderRow ? COMPACT_HEADER_CLASSES : STACK_CLASSES[layoutKind];
  return <div aria-hidden="true" data-game-messages="" className={`pointer-events-none absolute z-30 flex flex-col gap-1.5 ${stackClasses}`}>
    {shownMessages.map((message) => {
      const playerIndex = players.findIndex((player) => player.id === message.playerId);
      return <div key={message.key} data-game-message="" data-leaving={message.isLeaving || undefined} className={`gameplay-message flex ${layoutKind === "phone" ? "min-h-12" : "min-h-10"} max-w-[min(340px,calc(100vw-2rem))] items-center gap-2 rounded-[20px] border-2 border-border bg-card ${isNarrow ? "py-0" : "py-1"} text-[13px] font-semibold leading-tight text-card-foreground ${playerIndex >= 0 ? "pl-1.5" : "pl-3.5"} pr-3.5`}>
        {playerIndex >= 0 ? <PlayerAvatar name={message.playerName} avatarUrl={players.at(playerIndex)?.avatarUrl} colorIndex={playerIndex} className="size-7 text-xs" /> : null}
        <MessageText message={message} isNarrow={isNarrow} />
        {playerIndex >= 0 ? <Check className="size-4 shrink-0 text-green" strokeWidth={3} /> : null}
      </div>;
    })}
  </div>;
}
