export type TileKind = "record" | "bars" | "note" | "dots" | "empty" | "arcs" | "shape" | "character";

export interface Tile {
  key: string;
  kind: TileKind;
  column: number;
  row: number;
  background: string;
  color: string;
  secondColor: string;
  quarterTurns: number;
  corner: number;
  character?: string;
  // One value per moving part, from 0 to 1, for its own speed and start.
  rhythm: number[];
}

const BASE_COLOR = "var(--wall-base)";
const RAISED_COLOR = "var(--wall-raised)";
const TILE_COLORS = [BASE_COLOR, "#fab387", "#89b4fa", "#f9e2af", "#a6e3a1", "#f38ba8", RAISED_COLOR, "#cba6f7", "#7c3aed", "#f5c2e7"];
const QUIET_COLORS = new Set([BASE_COLOR, RAISED_COLOR]);
const PALE_COLORS = new Set(["#f5c2e7", "#cba6f7"]);
// One shape turns into another by its corners: quarter circle, leaf, circle, arch, drop.
export const SHAPE_CORNERS = ["0 0 100% 0", "0 100% 0 100%", "50%", "50% 50% 0 0", "50% 50% 50% 0", "100% 0 0 0", "0 0 50% 50%"];
const CHARACTERS = ["fox", "frog", "panda", "lion", "unicorn"];
const KIND_LIMITS: { kind: TileKind; below: number }[] = [
  { kind: "record", below: 0.11 },
  { kind: "bars", below: 0.21 },
  { kind: "note", below: 0.29 },
  { kind: "dots", below: 0.37 },
  { kind: "empty", below: 0.46 },
  { kind: "arcs", below: 0.58 },
];
const RHYTHM_VALUES_PER_TILE = 8;
const TURNS_IN_A_CIRCLE = 4;
const FEW_COLUMNS = 5;

const SEED = 11;
const GENERATOR_MULTIPLIER = 16_807;
const GENERATOR_MODULUS = 2_147_483_647;

// The same numbers on every render, so a tile keeps its look.
function createChance(seed: number): () => number {
  let value = seed;
  return () => {
    value = (value * GENERATOR_MULTIPLIER) % GENERATOR_MODULUS;
    return value / GENERATOR_MODULUS;
  };
}

function tileKey(column: number, row: number): string {
  return `${column}-${row}`;
}

function areTooClose(first: string, second: string): boolean {
  return first === second || (QUIET_COLORS.has(first) && QUIET_COLORS.has(second)) || (PALE_COLORS.has(first) && PALE_COLORS.has(second));
}

// The characters stand at the edges, where the panel does not cover them.
function characterSpots(columns: number, rows: number): string[] {
  if (columns <= FEW_COLUMNS) return [tileKey(columns - 2, 1), tileKey(1, rows - 2)];
  return [tileKey(1, 2), tileKey(columns - 2, 1), tileKey(0, rows - 3), tileKey(columns - 1, rows - 3)];
}

export function buildTiles(columns: number, rows: number): Tile[] {
  const chance = createChance(SEED);
  const pick = <Value,>(values: Value[]): Value => values[Math.floor(chance() * values.length)];
  const tiles: Tile[] = [];
  const spots = characterSpots(columns, rows);
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const neighbors = [column > 0 ? tiles.at(-1) : undefined, row > 0 ? tiles[tiles.length - columns] : undefined];
      const background = pick(TILE_COLORS.filter((color) => !neighbors.some((neighbor) => neighbor?.background === color)));
      const color = pick(TILE_COLORS.filter((candidate) => !areTooClose(candidate, background)));
      const secondColor = pick(TILE_COLORS.filter((candidate) => candidate !== color && !areTooClose(candidate, background)));
      const roll = chance();
      let kind = KIND_LIMITS.find((limit) => roll < limit.below)?.kind ?? "shape";
      if (kind === "empty" && neighbors.some((neighbor) => neighbor?.kind === "empty")) kind = "shape";
      let character: string | undefined;
      const spotIndex = spots.indexOf(tileKey(column, row));
      if (spotIndex >= 0) {
        kind = "character";
        character = CHARACTERS[spotIndex % CHARACTERS.length];
      }
      tiles.push({
        key: tileKey(column, row),
        kind,
        column,
        row,
        background: kind === "empty" ? BASE_COLOR : background,
        color,
        secondColor,
        quarterTurns: Math.floor(chance() * TURNS_IN_A_CIRCLE),
        corner: Math.floor(chance() * SHAPE_CORNERS.length),
        character,
        rhythm: Array.from({ length: RHYTHM_VALUES_PER_TILE }, () => chance()),
      });
    }
  }
  return tiles;
}
