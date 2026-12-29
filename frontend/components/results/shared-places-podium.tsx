import { Crown } from "lucide-react";
import type { CSSProperties } from "react";

import { pluralize } from "@/lib/pluralize";
import { ResultAvatar } from "./result-avatar";
import styles from "./results.module.css";
import { FIRST_PLACE, podiumPlaces, type ResultPlace, type ResultRow } from "./results-model";

const AVATAR_FONT_RATIO = 0.55;
const STACKED_FACES = 3;
const STACKED_FACE_SIZE = 40;
const CROWDED_GROUP_SIZE = 3;
const CROWDED_BLOCK_RATIO = 0.8;
const SINGLE_CELL_RATIO = 1.7;
const STEP_SIDE_SPACE = 20;
const STACKED_STEP_EXTRA_WIDTH = 22;
const PLACE_ORDER_CLASSES: Record<number, string> = { 1: "order-2", 2: "order-1", 3: "order-3" };

interface FaceSize {
  maximumPlayers: number;
  avatar: number;
  name: number;
}

interface PodiumStyle {
  winnerFaces: FaceSize[];
  otherFaces: FaceSize[];
  blockHeights: Record<number, number>;
  winnerWidth: number;
  otherWidth: number;
  cellRatio: number;
  cellGap: number;
  stepGap: number;
  areGroupsStacked: boolean;
}

// All sizes are in layout units. The CSS variable --unit turns a unit into pixels.
const LARGE_PODIUM: PodiumStyle = {
  winnerFaces: [
    { maximumPlayers: 1, avatar: 176, name: 32 },
    { maximumPlayers: 2, avatar: 140, name: 28 },
    { maximumPlayers: 3, avatar: 116, name: 25 },
    { maximumPlayers: 6, avatar: 100, name: 23 },
    { maximumPlayers: Infinity, avatar: 74, name: 20 },
  ],
  otherFaces: [
    { maximumPlayers: 1, avatar: 104, name: 26 },
    { maximumPlayers: 2, avatar: 82, name: 23 },
    { maximumPlayers: 4, avatar: 70, name: 21 },
    { maximumPlayers: Infinity, avatar: 56, name: 19 },
  ],
  blockHeights: { 1: 184, 2: 146, 3: 122 },
  winnerWidth: 270,
  otherWidth: 210,
  cellRatio: 1.42,
  cellGap: 12,
  stepGap: 16,
  areGroupsStacked: false,
};

const COMPACT_PODIUM: PodiumStyle = {
  winnerFaces: [
    { maximumPlayers: 1, avatar: 92, name: 16 },
    { maximumPlayers: 2, avatar: 76, name: 15 },
    { maximumPlayers: 3, avatar: 66, name: 14 },
    { maximumPlayers: 6, avatar: 58, name: 13 },
    { maximumPlayers: Infinity, avatar: 44, name: 12 },
  ],
  otherFaces: [
    { maximumPlayers: 1, avatar: 60, name: 14 },
    { maximumPlayers: 2, avatar: 46, name: 13 },
    { maximumPlayers: Infinity, avatar: 42, name: 12 },
  ],
  blockHeights: { 1: 82, 2: 68, 3: 60 },
  winnerWidth: 128,
  otherWidth: 104,
  cellRatio: 1.25,
  cellGap: 4,
  stepGap: 8,
  areGroupsStacked: true,
};

function columnCount(playerCount: number, isWinner: boolean, isOnlyPlace: boolean, areGroupsStacked: boolean): number {
  if (playerCount < 3 || (playerCount === 3 && isWinner)) return playerCount;
  if (playerCount <= 4) return 2;
  if (playerCount <= 6) return 3;
  if (areGroupsStacked) return isOnlyPlace ? 6 : 4;
  if (playerCount <= 8) return 4;
  return isOnlyPlace ? 6 : 5;
}

interface StepLayout {
  place: ResultPlace;
  isWinner: boolean;
  isStacked: boolean;
  columns: number;
  avatar: number;
  name: number;
  cell: number;
  width: number;
  blockHeight: number;
}

function layoutStep(place: ResultPlace, podium: PodiumStyle, isOnlyPlace: boolean): StepLayout {
  const playerCount = place.rows.length;
  const isWinner = place.place === FIRST_PLACE;
  const isStacked = podium.areGroupsStacked && !isWinner && playerCount > STACKED_FACES;
  const minimumWidth = isWinner ? podium.winnerWidth : podium.otherWidth;
  const sizes = isWinner ? podium.winnerFaces : podium.otherFaces;
  const { avatar, name } = sizes.find((size) => playerCount <= size.maximumPlayers)!;
  const columns = columnCount(playerCount, isWinner, isOnlyPlace, podium.areGroupsStacked);
  const cell = avatar * (playerCount === 1 ? SINGLE_CELL_RATIO : podium.cellRatio);
  const isLowered = playerCount > CROWDED_GROUP_SIZE && !isOnlyPlace && !podium.areGroupsStacked;
  return {
    place,
    isWinner,
    isStacked,
    columns,
    avatar,
    name,
    cell,
    width: isStacked
      ? minimumWidth + STACKED_STEP_EXTRA_WIDTH
      : Math.max(minimumWidth, columns * cell + (columns - 1) * podium.cellGap + STEP_SIDE_SPACE),
    blockHeight: podium.blockHeights[place.place] * (isLowered ? CROWDED_BLOCK_RATIO : 1),
  };
}

function units(amount: number): string {
  return `calc(var(--unit) * ${Math.round(amount * 10) / 10})`;
}

function avatarStyle(size: number): CSSProperties {
  return { width: units(size), height: units(size), fontSize: units(size * AVATAR_FONT_RATIO) };
}

function PodiumStep({ step, fitRatio, isAnimated }: { step: StepLayout; fitRatio: number; isAnimated: boolean }) {
  const { place, isWinner, isStacked } = step;
  const hiddenPlayers = place.rows.length - STACKED_FACES;
  return (
    <li
      data-place={place.place}
      className={`${styles.step} ${isWinner ? styles.winnerStep : ""} ${PLACE_ORDER_CLASSES[place.place]}`}
      style={{ width: units(step.width * fitRatio) }}
    >
      {isWinner ? <Crown aria-hidden="true" className={`${styles.crown} ${isAnimated ? "results-crown-bob" : ""}`} /> : null}
      {isStacked ? (
        <div className={styles.faceStack} data-face-stack="">
          {place.rows.slice(0, STACKED_FACES).map((row, index) => <ResultAvatar key={row.playerId ?? index} row={row} className={styles.stackedFace} style={avatarStyle(STACKED_FACE_SIZE)} />)}
          <span aria-hidden="true" className={styles.stackCount}>+{hiddenPlayers}</span>
          <span className="sr-only">{place.rows.map((row) => row.name).join(", ")}</span>
        </div>
      ) : (
        <ul className={styles.faces} style={{ gridTemplateColumns: `repeat(${step.columns}, minmax(0, ${units(step.cell * fitRatio)}))` }}>
          {place.rows.map((row, index) => (
            <li key={row.playerId ?? index} data-podium-player="" className={styles.face}>
              <ResultAvatar row={row} className={isWinner ? `${styles.winnerFace} ${isAnimated ? "results-winner-glow" : ""}` : ""} style={avatarStyle(step.avatar * fitRatio)} />
              <strong className={styles.faceName} style={{ fontSize: `max(12px, ${units(step.name * fitRatio)})` }} title={row.name}>{row.name}</strong>
            </li>
          ))}
        </ul>
      )}
      <div className={`${styles.block} ${isAnimated ? "results-rise" : ""}`} style={{ height: units(step.blockHeight), minHeight: "max-content" }}>
        <span aria-hidden="true" className={styles.blockPlace}>{place.place}</span>
        <span className="sr-only">Place {place.place},</span>
        <span className={styles.blockValue}>{pluralize(place.value, "card")}{place.rows.length > 1 ? " each" : ""}</span>
      </div>
    </li>
  );
}

export function SharedPlacesPodium({ rows, availableWidth, isCompact = false, isAnimated }: {
  rows: ResultRow[];
  // The width in layout units that the podium may use. Faces shrink together to fit it.
  availableWidth: number;
  isCompact?: boolean;
  isAnimated: boolean;
}) {
  const podium = isCompact ? COMPACT_PODIUM : LARGE_PODIUM;
  const places = podiumPlaces(rows);
  const steps = places.map((place) => layoutStep(place, podium, places.length === 1));
  const wantedWidth = steps.reduce((total, step) => total + step.width, 0);
  const gapsWidth = (steps.length - 1) * podium.stepGap;
  const fitRatio = Math.min(1, (availableWidth - gapsWidth) / wantedWidth);
  return (
    <ol aria-label="Podium by cards" className={styles.podium}>
      {steps.map((step) => <PodiumStep key={step.place.place} step={step} fitRatio={fitRatio} isAnimated={isAnimated} />)}
    </ol>
  );
}
