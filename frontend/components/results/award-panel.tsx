import { MicVocal, Music, type LucideIcon } from "lucide-react";

import { ResultAvatar } from "./result-avatar";
import { ResultRows } from "./result-rows";
import styles from "./results.module.css";
import { FIRST_PLACE, hasScores, leaderNames, leadersOf, type ResultRow } from "./results-model";

export type AwardKey = "artists" | "songs";

const AVATAR_FONT_RATIO = 0.55;
const AWARD_STYLES: Record<AwardKey, { title: string; Icon: LucideIcon; boardClass: string; columnClass: string }> = {
  artists: { title: "Most artists", Icon: MicVocal, boardClass: styles.artistsBoard, columnClass: styles.artistsColumn },
  songs: { title: "Most songs", Icon: Music, boardClass: styles.songsBoard, columnClass: styles.songsColumn },
};
const LEADER_FACE_SIZES = [
  { maximumPlayers: 1, avatar: 124 },
  { maximumPlayers: 2, avatar: 100 },
  { maximumPlayers: 4, avatar: 78 },
  { maximumPlayers: 8, avatar: 62 },
  { maximumPlayers: Infinity, avatar: 50 },
];
const FEW_LEADERS = 3;
const ROWS_LOST_TO_MANY_LEADERS = 2;

export function AwardPanel({ awardKey, rows, maximumRows }: {
  awardKey: AwardKey;
  rows: ResultRow[];
  // A screen that cannot scroll shows only this many rows below the leaders.
  maximumRows?: number;
}) {
  const { title, Icon, boardClass, columnClass } = AWARD_STYLES[awardKey];
  const isScored = hasScores(rows);
  const leaders = leadersOf(rows);
  const [firstLeader] = leaders;
  const avatarSize = LEADER_FACE_SIZES.find((size) => leaders.length <= size.maximumPlayers)!.avatar;
  const otherRows = isScored ? rows.filter((row) => row.rank > FIRST_PLACE) : [];
  const rowLimit = maximumRows === undefined
    ? otherRows.length
    : Math.max(0, maximumRows - (leaders.length > FEW_LEADERS ? ROWS_LOST_TO_MANY_LEADERS : 0));
  const visibleRows = otherRows.slice(0, rowLimit);

  return (
    <section aria-label={title} data-board={awardKey} className={`${styles.column} ${columnClass} ${boardClass}`}>
      <div className={styles.award} data-award="">
        <h2 className={styles.awardTitle}><Icon aria-hidden="true" />{title}</h2>
        {isScored && firstLeader ? (
          <>
            <div className={styles.awardFaces}>
              {leaders.map((row, index) => (
                <ResultAvatar
                  key={row.playerId ?? index}
                  row={row}
                  style={{ width: `calc(var(--unit) * ${avatarSize})`, height: `calc(var(--unit) * ${avatarSize})`, fontSize: `calc(var(--unit) * ${avatarSize * AVATAR_FONT_RATIO})` }}
                />
              ))}
            </div>
            <p className={styles.awardNames} title={leaders.map((row) => row.name).join(", ")}>{leaderNames(leaders)}</p>
            <span className={styles.awardValue}>{firstLeader.value}</span>
          </>
        ) : <p className={styles.awardNobody}>Nobody guessed</p>}
      </div>
      {visibleRows.length > 0 ? <ResultRows rows={visibleRows} /> : null}
    </section>
  );
}
