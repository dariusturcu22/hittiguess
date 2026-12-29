import { Crown } from "lucide-react";
import type { CSSProperties } from "react";

import { pluralize } from "@/lib/pluralize";
import { ResultAvatar } from "./result-avatar";
import type { ResultRow } from "./results-model";

const PODIUM_SIZE = 3;
const WINNER_PLACE = 1;
const AVATAR_FONT_RATIO = 0.36;
const CROWN_SIZE = 40;
// The second place stands left of the first and the third place right of it.
const SLOT_ORDER_CLASSES = ["order-2", "order-1", "order-3"];

interface PlaceStyle {
  width: string;
  height: number;
  avatar: number;
  rankSize: number;
  borderClass: string;
  textClass: string;
  ringColor: string;
}

const WINNER_RING = "var(--warning)";
const RUNNER_UP_RING = "var(--border)";

const WIDE_PLACES: PlaceStyle[] = [
  { width: "w-[240px]", height: 180, avatar: 112, rankSize: 56, borderClass: "border-warning", textClass: "text-warning-ink", ringColor: WINNER_RING },
  { width: "w-[200px]", height: 124, avatar: 88, rankSize: 42, borderClass: "border-border", textClass: "text-blue", ringColor: RUNNER_UP_RING },
  { width: "w-[200px]", height: 92, avatar: 88, rankSize: 42, borderClass: "border-border", textClass: "text-primary", ringColor: RUNNER_UP_RING },
];

const PHONE_PLACES: PlaceStyle[] = [
  { width: "w-[118px]", height: 118, avatar: 80, rankSize: 42, borderClass: "border-warning", textClass: "text-warning-ink", ringColor: WINNER_RING },
  { width: "w-[104px]", height: 84, avatar: 64, rankSize: 28, borderClass: "border-border", textClass: "text-blue", ringColor: RUNNER_UP_RING },
  { width: "w-[104px]", height: 64, avatar: 64, rankSize: 28, borderClass: "border-border", textClass: "text-primary", ringColor: RUNNER_UP_RING },
];

function scaled(pixels: number): string {
  return `calc(var(--podium-unit) * ${pixels})`;
}

export function ResultsPodium({ rows, isPhone, unit, isAnimated }: {
  rows: ResultRow[];
  isPhone: boolean;
  unit: string;
  isAnimated: boolean;
}) {
  const places = isPhone ? PHONE_PLACES : WIDE_PLACES;

  return (
    <ol
      aria-label="Podium by cards"
      className="flex w-fit max-w-full shrink-0 items-end justify-center gap-3.5 rounded border-b-4 border-border max-md:gap-2"
      style={{ "--podium-unit": unit } as CSSProperties}
    >
      {rows.slice(0, PODIUM_SIZE).map((row, slot) => {
        const place = Math.min(row.rank, PODIUM_SIZE);
        const style = places[place - 1];
        const isWinner = place === WINNER_PLACE;
        return (
          <li key={row.playerId ?? slot} data-place={place} className={`flex min-w-0 shrink flex-col items-center gap-2.5 ${style.width} ${SLOT_ORDER_CLASSES[slot]}`}>
            {isWinner ? (
              <Crown
                aria-hidden="true"
                className={`shrink-0 fill-current text-warning-ink ${isAnimated ? "results-crown-bob" : ""}`}
                style={{ width: scaled(CROWN_SIZE), height: scaled(CROWN_SIZE) }}
              />
            ) : null}
            <ResultAvatar
              row={row}
              className={isWinner && isAnimated ? "results-winner-glow" : ""}
              style={{
                width: scaled(style.avatar),
                height: scaled(style.avatar),
                fontSize: scaled(style.avatar * AVATAR_FONT_RATIO),
                boxShadow: `0 0 0 3px var(--background), 0 0 0 7px ${style.ringColor}`,
              }}
            />
            <strong className="mt-0.5 w-full truncate text-center text-[15px] font-medium leading-[18px] text-foreground" title={row.name}>{row.name}</strong>
            <div
              className={`flex w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-t-[22px] border-[5px] border-b-0 bg-card py-1.5 ${style.borderClass} ${isAnimated ? "results-rise" : ""}`}
              style={{ height: `max(58px, ${scaled(style.height)})` }}
            >
              <span aria-hidden="true" className={`font-display leading-none [text-shadow:3px_3px_0_var(--shadow-color)] ${style.textClass}`} style={{ fontSize: `max(20px, ${scaled(style.rankSize)})` }}>{row.rank}</span>
              <span className="sr-only">Place {row.rank},</span>
              <span className={`text-center text-xs font-bold leading-tight tabular-nums max-[16rem]:text-[9px] max-[16rem]:tracking-tight sm:text-sm ${style.textClass}`}>{pluralize(row.value, "card")}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
