"use client";

import { Tabs } from "radix-ui";

import { ResultAvatar } from "./result-avatar";
import { ResultRows } from "./result-rows";
import styles from "./results.module.css";
import { hasScores, leaderNames, leadersOf, type ResultBoards, type ResultRow } from "./results-model";
import { SharedPlacesPodium } from "./shared-places-podium";

type BoardKey = keyof ResultBoards;

const COMPACT_PODIUM_WIDTH = 350;
const MAXIMUM_TAB_FACES = 4;
const CROWDED_TAB_FACES = 3;
const BOARDS: { key: BoardKey; title: string; boardClass: string }[] = [
  { key: "cards", title: "Most cards", boardClass: styles.cardsBoard },
  { key: "artists", title: "Most artists", boardClass: styles.artistsBoard },
  { key: "songs", title: "Most songs", boardClass: styles.songsBoard },
];

function hasLeaders(key: BoardKey, rows: ResultRow[]): boolean {
  return key === "cards" || hasScores(rows);
}

function tabLeaderText(leaders: ResultRow[]): string {
  const [onlyLeader] = leaders;
  return leaders.length === 1 && onlyLeader ? onlyLeader.name : `${leaders.length} players`;
}

export function ResultsCompact({ boards, isAnimated }: { boards: ResultBoards; isAnimated: boolean }) {
  return (
    <div className={styles.compact}>
      <SharedPlacesPodium rows={boards.cards} availableWidth={COMPACT_PODIUM_WIDTH} isCompact isAnimated={isAnimated} />
      <Tabs.Root defaultValue="cards" className={styles.compact}>
        <Tabs.List aria-label="Leaderboards" className={styles.tabs}>
          {BOARDS.map(({ key, title, boardClass }) => {
            const leaders = hasLeaders(key, boards[key]) ? leadersOf(boards[key]) : [];
            const visibleFaces = leaders.slice(0, leaders.length > MAXIMUM_TAB_FACES ? CROWDED_TAB_FACES : MAXIMUM_TAB_FACES);
            return (
              <Tabs.Trigger key={key} value={key} className={`${styles.tab} ${boardClass}`} aria-label={`${title}: ${leaders.length > 0 ? leaderNames(leaders) : "Nobody"}`}>
                <span className={styles.tabTitle}>{title}</span>
                <span className={styles.tabFaces}>
                  {visibleFaces.map((row, index) => <ResultAvatar key={row.playerId ?? index} row={row} className="size-[34px] text-lg" />)}
                </span>
                <span className={styles.tabLeaders}>{leaders.length > 0 ? tabLeaderText(leaders) : "Nobody"}</span>
              </Tabs.Trigger>
            );
          })}
        </Tabs.List>
        {BOARDS.map(({ key, boardClass }) => (
          <Tabs.Content key={key} value={key} data-board={key} className={`${styles.tabPanel} ${boardClass}`}>
            {hasLeaders(key, boards[key]) ? <ResultRows rows={boards[key]} isCompact /> : <p className={styles.tabNobody}>Nobody guessed</p>}
          </Tabs.Content>
        ))}
      </Tabs.Root>
    </div>
  );
}
