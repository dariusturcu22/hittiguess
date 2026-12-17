import type { LeaderboardEntryDTO } from "@/hooks/models/leaderboardEntryDTO";
import type { PlayerResultDTO } from "@/hooks/models/playerResultDTO";
import { pluralize } from "@/lib/pluralize";

const FIRST_PLACE = 1;
const TIED_NAMES_IN_TAG = 2;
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

function winners(cards: ResultRow[]): ResultRow[] {
  const firstPlace = cards.filter((row) => row.rank === FIRST_PLACE);
  return firstPlace.length > 0 ? firstPlace : cards.slice(0, 1);
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export function winnerSentence(cards: ResultRow[]): string {
  const winningRows = winners(cards);
  const cardCount = winningRows.at(0)?.value ?? 0;
  const names = joinNames(winningRows.map((row) => row.name));
  return winningRows.length > 1
    ? `${names} tie for first with ${pluralize(cardCount, "card")}`
    : `${names || "The winner"} wins with ${pluralize(cardCount, "card")}`;
}

export function winnerTagText(cards: ResultRow[]): string {
  const winningRows = winners(cards);
  if (winningRows.length > TIED_NAMES_IN_TAG) return `${winningRows.length}-way tie`;
  const names = joinNames(winningRows.map((row) => row.name));
  return winningRows.length > 1 ? `${names} tie` : `${names || "The winner"} wins`;
}

export interface ResultsSummary {
  winnerLine: string;
  rankingLines: string[];
  artistsLines: string[];
  titlesLines: string[];
}

export function summarizeResults({ cards, artists, songs }: ResultBoards): ResultsSummary {
  const line = (row: ResultRow) => `${row.rank}. ${row.name}: ${row.value}`;
  return {
    winnerLine: winnerSentence(cards),
    rankingLines: cards.map((row) => `${row.rank}. ${row.name}: ${pluralize(row.value, "card")}`),
    artistsLines: artists.map(line),
    titlesLines: songs.map(line),
  };
}
