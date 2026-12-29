"use client";

import { useEffect, useImperativeHandle, useMemo, useRef, type CSSProperties, type Ref } from "react";

import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { useViewportSize } from "@/hooks/use-viewport-size";
import { readyMadeArtworkPath } from "@/lib/ready-made-pictures";
import { SHAPE_CORNERS, buildTiles, type Tile } from "./shape-tiles";
import styles from "./waiting-screen.module.css";

const WIDE_SCREEN_PIXELS = 768;
const COLUMNS_ON_PHONE = 5;
const WIDE_TILE_PIXELS = 120;
const QUARTER_TURN_DEGREES = 90;
const SHAPE_CHANGE_CHANCE = 0.65;
const HALF_CHANCE = 0.5;
const RIPPLE_CHANCE = 0.8;
const RIPPLE_MILLISECONDS_PER_TILE = 80;
const RIPPLE_JITTER_MILLISECONDS = 260;
const MOVE_SECONDS = { from: 1.1, to: 2.6 };
const NEXT_MOVE_MILLISECONDS = { from: 60, to: 420 };
const NOTE_PATH = "M39 72V26L84 16V64H76V36L47 42V72Z";
const DOT_CENTERS = [[27, 27], [73, 27], [27, 73], [73, 73]];
const SOUND_BAR_OFFSETS = [12, 32, 52, 72];

export interface ShapeWallHandle {
  ripple: () => void;
}

interface Mover {
  element: HTMLElement;
  tile: Tile;
  quarterTurns: number;
  corner: number;
}

function between({ from, to }: { from: number; to: number }): number {
  return from + Math.random() * (to - from);
}

function ownRhythm(value: number, start: number, from: number, to: number): CSSProperties {
  const seconds = from + value * (to - from);
  return { animationDuration: `${seconds.toFixed(2)}s`, animationDelay: `-${(start * seconds).toFixed(2)}s` };
}

// One tile takes a new form or turns, at its own speed.
function moveTile(mover: Mover, delayMilliseconds = 0) {
  const { style } = mover.element;
  style.transitionDuration = `${between(MOVE_SECONDS).toFixed(2)}s`;
  style.transitionDelay = `${Math.round(delayMilliseconds)}ms`;
  if (mover.tile.kind === "shape" && Math.random() < SHAPE_CHANGE_CHANCE) {
    mover.corner = (mover.corner + 1 + Math.floor(Math.random() * (SHAPE_CORNERS.length - 1))) % SHAPE_CORNERS.length;
    style.borderRadius = SHAPE_CORNERS[mover.corner];
    if (Math.random() < HALF_CHANCE) return;
  }
  mover.quarterTurns += Math.random() < HALF_CHANCE ? 1 : -1;
  style.transform = `rotate(${mover.quarterTurns * QUARTER_TURN_DEGREES}deg)`;
}

function TileArt({ tile }: { tile: Tile }) {
  const { kind, color, secondColor, quarterTurns, corner, character, rhythm } = tile;
  const [firstRhythm, secondRhythm] = rhythm;
  const turned: CSSProperties = { transform: `rotate(${quarterTurns * QUARTER_TURN_DEGREES}deg)` };
  if (kind === "character" && character) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={readyMadeArtworkPath(character)} alt="" className={`${styles.character} ${styles.sway}`} style={ownRhythm(firstRhythm, secondRhythm, 3.5, 6)} />;
  }
  if (kind === "empty") return <span className={styles.dotted} />;
  if (kind === "shape") return <span data-mover="" className={styles.shape} style={{ ...turned, background: color, borderRadius: SHAPE_CORNERS[corner] }} />;
  if (kind === "arcs") {
    return <svg data-mover="" viewBox="0 0 100 100" className={styles.turning} style={turned}>
      <g fill="none" strokeWidth="17"><circle r="91" stroke={color} /><circle r="57" stroke={secondColor} /><circle r="23" stroke={color} /></g>
    </svg>;
  }
  if (kind === "record") {
    return <svg viewBox="0 0 100 100" className={styles.record} style={ownRhythm(firstRhythm, secondRhythm, 5, 13)}>
      <circle cx="50" cy="50" r="46" fill="#11111b" />
      <path d="M50 14A36 36 0 0 1 86 50M50 86A36 36 0 0 1 14 50M50 23A27 27 0 0 1 77 50M50 77A27 27 0 0 1 23 50" fill="none" stroke="#585b70" strokeWidth="2.5" />
      <circle cx="50" cy="50" r="17" fill={color} /><circle cx="50" cy="41" r="3.5" fill="#11111b" /><circle cx="50" cy="50" r="3.5" fill="#11111b" />
    </svg>;
  }
  if (kind === "note") {
    return <svg viewBox="0 0 100 100" className={styles.sway} style={{ ...ownRhythm(firstRhythm, secondRhythm, 3, 6), fill: color }}>
      <ellipse cx="33" cy="72" rx="14" ry="11" /><ellipse cx="70" cy="64" rx="14" ry="11" /><path d={NOTE_PATH} />
    </svg>;
  }
  if (kind === "dots") {
    return <svg viewBox="0 0 100 100">{DOT_CENTERS.map(([centerX, centerY], dotIndex) => <circle key={dotIndex} cx={centerX} cy={centerY} r="17" fill={dotIndex % 3 ? secondColor : color} className={styles.dot} style={ownRhythm(rhythm[dotIndex], rhythm[dotIndex + DOT_CENTERS.length], 2.4, 5)} />)}</svg>;
  }
  return <svg viewBox="0 0 100 100">{SOUND_BAR_OFFSETS.map((offset, barIndex) => <rect key={offset} x={offset} y="14" width="14" height="86" rx="6" fill={color} className={styles.soundBar} style={ownRhythm(rhythm[barIndex], rhythm[barIndex + SOUND_BAR_OFFSETS.length], 1.5, 3.4)} />)}</svg>;
}

export function ShapeWall({ ref }: { ref?: Ref<ShapeWallHandle> }) {
  const wallReference = useRef<HTMLDivElement>(null);
  const moversReference = useRef<Mover[]>([]);
  const prefersReducedMotion = usePrefersReducedMotion();
  const viewport = useViewportSize();
  const isWide = viewport.width >= WIDE_SCREEN_PIXELS;
  const columns = isWide ? Math.ceil(viewport.width / WIDE_TILE_PIXELS) : COLUMNS_ON_PHONE;
  const rows = Math.ceil(viewport.height / (viewport.width / columns)) + 1;
  const tiles = useMemo(() => buildTiles(columns, rows), [columns, rows]);

  useEffect(() => {
    const elements = Array.from(wallReference.current?.querySelectorAll<HTMLElement>("[data-mover]") ?? []);
    const movingTiles = tiles.filter((tile) => tile.kind === "shape" || tile.kind === "arcs");
    moversReference.current = elements.map((element, elementIndex) => {
      const tile = movingTiles[elementIndex];
      return { element, tile, quarterTurns: tile.quarterTurns, corner: tile.corner };
    });
    if (prefersReducedMotion || elements.length === 0) return;
    let timer: ReturnType<typeof setTimeout>;
    // Tiles move alone at random moments. No clock moves them together.
    const moveNext = () => {
      const { current: movers } = moversReference;
      moveTile(movers[Math.floor(Math.random() * movers.length)]);
      timer = setTimeout(moveNext, between(NEXT_MOVE_MILLISECONDS));
    };
    moveNext();
    return () => clearTimeout(timer);
  }, [tiles, prefersReducedMotion]);

  useImperativeHandle(ref, () => ({
    ripple() {
      if (prefersReducedMotion) return;
      const middleColumn = (columns - 1) / 2;
      const middleRow = (rows - 1) / 2;
      for (const mover of moversReference.current) {
        if (Math.random() > RIPPLE_CHANCE) continue;
        const distance = Math.hypot(mover.tile.column - middleColumn, mover.tile.row - middleRow);
        moveTile(mover, distance * RIPPLE_MILLISECONDS_PER_TILE + Math.random() * RIPPLE_JITTER_MILLISECONDS);
      }
    },
  }), [columns, rows, prefersReducedMotion]);

  return <div ref={wallReference} aria-hidden="true" className={styles.wall} style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
    {tiles.map((tile) => <div key={tile.key} className={styles.tile} style={{ background: tile.background }}><TileArt tile={tile} /></div>)}
  </div>;
}
