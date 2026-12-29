import type { CSSProperties } from "react";

import { ResultAvatar } from "./result-avatar";
import styles from "./results.module.css";
import { FIRST_PLACE, type ResultRow } from "./results-model";

const ROW_AVATAR_STYLE: CSSProperties = {
  width: "max(22px, calc(var(--unit) * 38))",
  height: "max(22px, calc(var(--unit) * 38))",
  fontSize: "max(12px, calc(var(--unit) * 21))",
};
const COMPACT_ROW_AVATAR_STYLE: CSSProperties = { width: "34px", height: "34px", fontSize: "19px" };

export function ResultRows({ rows, columns = 1, isCompact = false }: { rows: ResultRow[]; columns?: number; isCompact?: boolean }) {
  return (
    <ol className={styles.rows} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {rows.map((row, index) => {
        const isLeader = row.rank === FIRST_PLACE;
        return (
          <li key={row.playerId ?? index} data-leader={isLeader ? "" : undefined} className={`${styles.row} ${isLeader ? styles.leaderRow : ""}`}>
            <span className={styles.rowPlace}>{row.rank}</span>
            <ResultAvatar row={row} style={isCompact ? COMPACT_ROW_AVATAR_STYLE : ROW_AVATAR_STYLE} />
            <span className={styles.rowName} title={row.name}>{row.name}</span>
            <span className={styles.rowValue}>{row.value}</span>
          </li>
        );
      })}
    </ol>
  );
}
