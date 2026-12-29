import type { LeaderboardEntryDTO } from "@/hooks/models/leaderboardEntryDTO";
import type { PlayerResultDTO } from "@/hooks/models/playerResultDTO";
import { pluralize } from "@/lib/pluralize";

const FALLBACK_PLAYER_NAME = "Player";

export interface ResultRow {
  playerId?: number;
  name: string;
  value: number;
  rank: number;
  colorIndex: number;
  avatarUrl?: string;
}

export interface ResultBoards {
  cards: ResultRow[];
  artists: ResultRow[];
  songs: ResultRow[];
}

// A player keeps one color on every board: the turn order of the game, or the
// place in the card ranking for results stored without a turn order.
export function buildBoards(
  ranking: PlayerResultDTO[],
  mostArtistsGuessed: LeaderboardEntryDTO[],
  mostTitlesGuessed: LeaderboardEntryDTO[],
): ResultBoards {
  const cards = ranking.map((player, index) => ({
    playerId: player.playerId,
    name: player.displayName ?? FALLBACK_PLAYER_NAME,
    value: player.cardCount ?? 0,
    rank: player.rank ?? index + 1,
    colorIndex: player.turnOrder ?? index,
    avatarUrl: player.avatarUrl ?? undefined,
  }));
  const guessRows = (entries: LeaderboardEntryDTO[]) =>
    entries.map((entry, index) => {
      const cardRow = cards.find((row) => row.playerId === entry.playerId);
      return {
        playerId: entry.playerId,
        name: entry.displayName ?? FALLBACK_PLAYER_NAME,
        value: entry.value ?? 0,
        rank: entry.rank ?? index + 1,
        colorIndex: entry.turnOrder ?? cardRow?.colorIndex ?? index,
        avatarUrl: entry.avatarUrl ?? cardRow?.avatarUrl,
      };
    });
  return { cards, artists: guessRows(mostArtistsGuessed), songs: guessRows(mostTitlesGuessed) };
}

export const FIRST_PLACE = 1;
export const LAST_PODIUM_PLACE = 3;
const NAMED_WINNERS_LIMIT = 2;
const SHORT_NAME_LENGTH = 14;

export interface ResultPlace {
  place: number;
  value: number;
  rows: ResultRow[];
}

export interface ResultsHeadline {
  text: string;
  // Stands in when the names do not fit the screen.
  shortText?: string;
}

export function leadersOf(rows: ResultRow[]): ResultRow[] {
  const firstPlace = rows.filter((row) => row.rank === FIRST_PLACE);
  return firstPlace.length > 0 ? firstPlace : rows.slice(0, 1);
}

// Each place appears once with every player who shares it. A place that a tie skips is absent.
export function podiumPlaces(rows: ResultRow[]): ResultPlace[] {
  const placesByRank = new Map<number, ResultPlace>();
  for (const row of rows) {
    if (row.rank > LAST_PODIUM_PLACE) continue;
    const place = placesByRank.get(row.rank) ?? { place: row.rank, value: row.value, rows: [] };
    place.rows.push(row);
    placesByRank.set(row.rank, place);
  }
  return [...placesByRank.values()].sort((first, second) => first.place - second.place);
}

export function rowsBelowPodium(rows: ResultRow[]): ResultRow[] {
  return rows.filter((row) => row.rank > LAST_PODIUM_PLACE);
}

export function hasScores(rows: ResultRow[]): boolean {
  return rows.some((row) => row.value > 0);
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export function shortenName(name: string): string {
  const characters = [...name];
  return characters.length > SHORT_NAME_LENGTH ? `${characters.slice(0, SHORT_NAME_LENGTH).join("").trimEnd()}…` : name;
}

export function leaderNames(leaders: ResultRow[]): string {
  return leaders.length <= NAMED_WINNERS_LIMIT
    ? joinNames(leaders.map((row) => row.name))
    : pluralize(leaders.length, "player");
}

export function resultsHeadline(cards: ResultRow[]): ResultsHeadline {
  const winningRows = leadersOf(cards);
  const [firstWinner] = winningRows;
  if (!firstWinner) return { text: "The winner wins" };
  if (winningRows.length === 1) return { text: `${firstWinner.name} wins`, shortText: `${shortenName(firstWinner.name)} wins` };
  if (winningRows.length === cards.length) return { text: "Everybody wins" };
  const countText = `${winningRows.length} winners`;
  return winningRows.length <= NAMED_WINNERS_LIMIT
    ? { text: `${leaderNames(winningRows)} win`, shortText: countText }
    : { text: countText };
}

export function winnerSentence(cards: ResultRow[]): string {
  const winningRows = leadersOf(cards);
  const cardCount = pluralize(winningRows.at(0)?.value ?? 0, "card");
  if (winningRows.length <= 1) return `${winningRows.at(0)?.name ?? "The winner"} wins with ${cardCount}`;
  if (winningRows.length === cards.length) return `Everybody wins with ${cardCount} each`;
  return `${joinNames(winningRows.map((row) => row.name))} share first place with ${cardCount} each`;
}

export interface ResultsSummary {
  winnerLine: string;
  rankingLines: string[];
  artistsLines: string[];
  titlesLines: string[];
}

const NOBODY_GUESSED_LINES = ["Nobody guessed"];

export function summarizeResults({ cards, artists, songs }: ResultBoards): ResultsSummary {
  const guessLines = (rows: ResultRow[]) =>
    hasScores(rows) ? rows.map((row) => `${row.rank}. ${row.name}: ${row.value}`) : NOBODY_GUESSED_LINES;
  return {
    winnerLine: winnerSentence(cards),
    rankingLines: cards.map((row) => `${row.rank}. ${row.name}: ${pluralize(row.value, "card")}`),
    artistsLines: guessLines(artists),
    titlesLines: guessLines(songs),
  };
}
