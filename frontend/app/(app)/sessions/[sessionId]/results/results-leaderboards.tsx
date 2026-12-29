"use client";

import { MicVocal, Music, Square, type LucideIcon } from "lucide-react";
import { Tabs } from "radix-ui";

import { ResultAvatar } from "./result-avatar";
import type { ResultBoards, ResultRow } from "./results-model";

export const CROWDED_PLAYER_COUNT = 5;
const LEADING_RANK = 1;

type BoardKey = keyof ResultBoards;

interface BoardStyle {
  title: string;
  tabLabel: string;
  Icon: LucideIcon;
  textClass: string;
  borderClass: string;
  activeTabClass: string;
  orderClass: string;
}

const BOARD_STYLES: Record<BoardKey, BoardStyle> = {
  cards: { title: "Most cards", tabLabel: "Cards", Icon: Square, textClass: "text-warning-ink", borderClass: "border-warning", activeTabClass: "data-[state=active]:bg-warning data-[state=active]:text-warning-foreground", orderClass: "order-2" },
  artists: { title: "Most artists guessed", tabLabel: "Artists", Icon: MicVocal, textClass: "text-green", borderClass: "border-green", activeTabClass: "data-[state=active]:bg-green data-[state=active]:text-green-foreground", orderClass: "order-1" },
  songs: { title: "Most songs guessed", tabLabel: "Songs", Icon: Music, textClass: "text-blue", borderClass: "border-blue", activeTabClass: "data-[state=active]:bg-blue data-[state=active]:text-blue-foreground", orderClass: "order-3" },
};

// The card ranking is the final ranking, so it comes first in the document.
const COLUMN_BOARDS: BoardKey[] = ["cards", "artists", "songs"];
const TAB_BOARDS: BoardKey[] = ["songs", "artists", "cards"];

function BoardRows({ boardKey, rows, rowClassName }: { boardKey: BoardKey; rows: ResultRow[]; rowClassName: string }) {
  const style = BOARD_STYLES[boardKey];
  if (boardKey !== "cards" && rows.every((row) => row.value === 0)) {
    return <p className="flex h-12 items-center justify-center text-sm text-muted-foreground">Nobody guessed</p>;
  }
  return (
    <ol className="scrollbar-thin-visible flex min-h-0 flex-col gap-1 overflow-y-auto pb-1 pr-1">
      {rows.map((row, index) => {
        const isLeader = row.rank === LEADING_RANK;
        return (
          <li
            key={row.playerId ?? index}
            data-leader={isLeader ? "" : undefined}
            className={`flex shrink-0 items-center gap-3 rounded-full border-2 pl-2 pr-3.5 max-lg:md:gap-4 ${rowClassName} ${isLeader ? `bg-card shadow-[3px_3px_0_var(--shadow-color)] ${style.borderClass}` : "border-transparent"}`}
          >
            <span className={`w-[18px] shrink-0 text-center font-display text-sm tabular-nums ${isLeader ? style.textClass : "text-muted-foreground"}`}>{row.rank}</span>
            <ResultAvatar row={row} className="size-8 text-xs" />
            <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-foreground" title={row.name}>{row.name}</span>
            <span className={`shrink-0 font-display tabular-nums ${isLeader ? "text-[22px]" : "text-[17px]"} ${style.textClass}`}>{row.value}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function ResultsBoardColumns({ boards }: { boards: ResultBoards }) {
  const rowClassName = boards.cards.length >= CROWDED_PLAYER_COUNT ? "h-10" : "h-12";
  return (
    <div className="flex min-h-0 w-full items-stretch justify-center gap-[clamp(16px,4vw,56px)]">
      {COLUMN_BOARDS.map((boardKey) => {
        const { title, Icon, textClass, orderClass } = BOARD_STYLES[boardKey];
        return (
          <section key={boardKey} aria-label={title} data-board={boardKey} className={`flex min-h-0 w-[300px] min-w-0 shrink flex-col ${orderClass}`}>
            <h2 className={`mb-2.5 flex shrink-0 items-center justify-center gap-2 text-center font-display text-[15px] leading-tight max-xl:text-[13px] ${textClass}`}>
              <Icon aria-hidden="true" className="size-[18px] shrink-0" />{title}
            </h2>
            <BoardRows boardKey={boardKey} rows={boards[boardKey]} rowClassName={rowClassName} />
          </section>
        );
      })}
    </div>
  );
}

export function ResultsBoardTabs({ boards }: { boards: ResultBoards }) {
  const rowClassName = boards.cards.length >= CROWDED_PLAYER_COUNT ? "h-11" : "h-[52px] [@media(max-height:700px)]:h-11";
  return (
    <Tabs.Root defaultValue={TAB_BOARDS.at(0)} className="flex min-h-0 w-full max-w-[460px] flex-col gap-3">
      <Tabs.List aria-label="Leaderboards" className="flex shrink-0 gap-1 rounded-full bg-surface-sunken p-1">
        {TAB_BOARDS.map((boardKey) => {
          const { tabLabel, Icon, activeTabClass } = BOARD_STYLES[boardKey];
          return (
            <Tabs.Trigger key={boardKey} value={boardKey} className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full text-sm font-bold text-muted-foreground max-[21.25rem]:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${activeTabClass}`}>
              <Icon aria-hidden="true" className="size-4 max-[21.25rem]:hidden" />{tabLabel}
            </Tabs.Trigger>
          );
        })}
      </Tabs.List>
      {TAB_BOARDS.map((boardKey) => (
        <Tabs.Content key={boardKey} value={boardKey} data-board={boardKey} className="flex min-h-0 flex-col data-[state=inactive]:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <BoardRows boardKey={boardKey} rows={boards[boardKey]} rowClassName={rowClassName} />
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
