import { AwardPanel } from "./award-panel";
import { ResultRows } from "./result-rows";
import styles from "./results.module.css";
import { podiumPlaces, rowsBelowPodium, type ResultBoards } from "./results-model";
import { SharedPlacesPodium } from "./shared-places-podium";

const TV_AWARD_ROWS = 5;
const ROOMY_PLAYER_COUNT = 8;
const CROWDED_PODIUM_PLAYERS = 8;
const NARROW_PODIUM_WIDTH = 510;
const WIDE_PODIUM_WIDTH = 800;
const ROWS_FOR_TWO_COLUMNS = 4;
const ROWS_FOR_THREE_COLUMNS = 9;

function restColumnCount(rowCount: number, isWide: boolean): number {
  if (isWide && rowCount >= ROWS_FOR_THREE_COLUMNS) return 3;
  return rowCount >= ROWS_FOR_TWO_COLUMNS ? 2 : 1;
}

export function ResultsColumns({ boards, isTv = false, isAnimated }: { boards: ResultBoards; isTv?: boolean; isAnimated: boolean }) {
  const places = podiumPlaces(boards.cards);
  const podiumPlayers = places.reduce((total, place) => total + place.rows.length, 0);
  const isOnlyPlace = places.length === 1 && podiumPlayers === boards.cards.length;
  const isWide = isTv
    ? boards.cards.length > ROOMY_PLAYER_COUNT && !isOnlyPlace
    : places.length > 1 && podiumPlayers > CROWDED_PODIUM_PLAYERS;
  const sizeClass = isTv ? (isWide ? "" : styles.columnsLarge) : (isWide ? styles.columnsCrowded : "");
  const otherRows = rowsBelowPodium(boards.cards);
  const awardRows = isTv ? TV_AWARD_ROWS : undefined;

  return (
    <div className={`${styles.columns} ${sizeClass}`}>
      <section aria-label="Most cards" data-board="cards" className={`${styles.column} ${styles.cardsColumn} ${styles.cardsBoard}`}>
        <SharedPlacesPodium rows={boards.cards} availableWidth={isWide ? WIDE_PODIUM_WIDTH : NARROW_PODIUM_WIDTH} isAnimated={isAnimated} />
        {otherRows.length > 0 ? <ResultRows rows={otherRows} columns={restColumnCount(otherRows.length, isTv && isWide)} /> : null}
      </section>
      <AwardPanel awardKey="artists" rows={boards.artists} maximumRows={awardRows} />
      <AwardPanel awardKey="songs" rows={boards.songs} maximumRows={awardRows} />
    </div>
  );
}
