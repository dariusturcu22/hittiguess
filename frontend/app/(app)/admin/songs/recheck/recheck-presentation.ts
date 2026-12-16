import type { RecheckMonthDTO } from "@/hooks/models/recheckMonthDTO";
import type { RecheckSongsRequest } from "@/hooks/models/recheckSongsRequest";

export type SelectionState = "none" | "some" | "all";

/** songIds holds the unchecked songs of a whole month, otherwise the checked songs. */
export interface MonthSelection {
  wholeMonth: boolean;
  songIds: ReadonlySet<number>;
}

/** Keyed by month, so a month can be selected before its songs are loaded. */
export type Selection = ReadonlyMap<string, MonthSelection>;

const UNKNOWN_MONTH_KEY = "unknown";
const UNKNOWN_MONTH_LABEL = "Date unknown";
const MONTH_LABEL_LOCALE = "en-US";

export const GROUPING_NOTE =
  "Grouped by month last checked. Songs never checked are grouped by the month they were added.";

export function monthLabel(month: string): string {
  if (month === UNKNOWN_MONTH_KEY) return UNKNOWN_MONTH_LABEL;
  return new Date(`${month}-01T00:00:00Z`).toLocaleString(MONTH_LABEL_LOCALE, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function selectableCount(month: RecheckMonthDTO): number {
  return month.songCount - month.lockedCount;
}

export function selectedCount(month: RecheckMonthDTO, selection: Selection): number {
  const monthSelection = selection.get(month.month);
  if (!monthSelection) return 0;
  return monthSelection.wholeMonth
    ? selectableCount(month) - monthSelection.songIds.size
    : monthSelection.songIds.size;
}

export function selectionState(selected: number, selectable: number): SelectionState {
  if (selected === 0) return "none";
  return selected >= selectable ? "all" : "some";
}

export function isSongSelected(selection: Selection, month: string, songId: number): boolean {
  const monthSelection = selection.get(month);
  if (!monthSelection) return false;
  return monthSelection.wholeMonth !== monthSelection.songIds.has(songId);
}

export function setMonths(
  selection: Selection,
  months: RecheckMonthDTO[],
  selected: boolean,
): Selection {
  const next = new Map(selection);
  for (const month of months) {
    if (selected && selectableCount(month) > 0) {
      next.set(month.month, { wholeMonth: true, songIds: new Set() });
    } else {
      next.delete(month.month);
    }
  }
  return next;
}

export function setSong(
  selection: Selection,
  month: RecheckMonthDTO,
  songId: number,
  selected: boolean,
): Selection {
  const current = selection.get(month.month) ?? { wholeMonth: false, songIds: new Set<number>() };
  const songIds = new Set(current.songIds);
  if (current.wholeMonth === selected) songIds.delete(songId);
  else songIds.add(songId);

  const next = new Map(selection).set(month.month, { wholeMonth: current.wholeMonth, songIds });
  const count = selectedCount(month, next);
  if (count === 0) next.delete(month.month);
  else if (count >= selectableCount(month)) {
    next.set(month.month, { wholeMonth: true, songIds: new Set() });
  }
  return next;
}

export function toRecheckRequest(
  months: RecheckMonthDTO[],
  selection: Selection,
): RecheckSongsRequest {
  const wholeMonths: string[] = [];
  const songIds: number[] = [];
  const excludedSongIds: number[] = [];
  for (const { month } of months) {
    const monthSelection = selection.get(month);
    if (!monthSelection) continue;
    if (monthSelection.wholeMonth) {
      wholeMonths.push(month);
      excludedSongIds.push(...monthSelection.songIds);
    } else {
      songIds.push(...monthSelection.songIds);
    }
  }
  const ascending = (first: number, second: number) => first - second;
  return {
    all: false,
    months: wholeMonths,
    songIds: songIds.sort(ascending),
    excludedSongIds: excludedSongIds.sort(ascending),
  };
}

export function songCountLabel(count: number): string {
  return `${count.toLocaleString()} ${count === 1 ? "song" : "songs"}`;
}
