"use client";

import { use } from "react";
import Link from "next/link";
import { Loader2, RotateCcw, Trophy, Users } from "lucide-react";

import { useGetResults, useGetSession } from "@/hooks/generated/game-session/game-session";
import { useGetActiveMembership } from "@/hooks/generated/group-management/group-management";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { RESULTS_GROUP_SEARCH_PARAM } from "@/lib/gameplay-round";
import { readGuestSessionResults } from "@/lib/guest-results";
import { ResultsConfetti } from "./results-confetti";
import { ResultsDownload } from "./results-download";
import { CROWDED_PLAYER_COUNT, ResultsBoardColumns, ResultsBoardTabs } from "./results-leaderboards";
import { buildBoards, winnerSentence, winnerTagText } from "./results-model";
import { ResultsPodium } from "./results-podium";
import { useMediaQuery } from "./use-media-query";

const PHONE_MEDIA_QUERY = "(max-width: 767px)";
const COLUMNS_MEDIA_QUERY = "(min-width: 1024px)";

interface PodiumFit {
  chromeHeight: number;
  rowHeight: number;
  crowdedRowHeight: number;
  scaledHeight: number;
  minimumUnit: number;
  maximumUnit: number;
}

// The podium takes the height that the rest of the screen leaves. Heights are in pixels.
const COLUMN_FIT: PodiumFit = { chromeHeight: 326, rowHeight: 52, crowdedRowHeight: 44, scaledHeight: 332, minimumUnit: 0.56, maximumUnit: 1 };
const TABLET_FIT: PodiumFit = { ...COLUMN_FIT, chromeHeight: 402 };
const PHONE_FIT: PodiumFit = { chromeHeight: 282, rowHeight: 56, crowdedRowHeight: 48, scaledHeight: 238, minimumUnit: 0.6, maximumUnit: 1 };
const VISIBLE_PHONE_ROWS = 4;

function podiumUnit(fit: PodiumFit, playerCount: number, maximumRows: number): string {
  const rowHeight = playerCount >= CROWDED_PLAYER_COUNT ? fit.crowdedRowHeight : fit.rowHeight;
  const reservedHeight = fit.chromeHeight + Math.min(playerCount, maximumRows) * rowHeight;
  return `clamp(${fit.minimumUnit}px, calc((100dvh - ${reservedHeight}px) / ${fit.scaledHeight}), ${fit.maximumUnit}px)`;
}

interface PageProps {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default function SessionResultsPage({ params, searchParams }: PageProps) {
  const { sessionId: sessionIdParam } = use(params);
  const groupSearchValue = use(searchParams)[RESULTS_GROUP_SEARCH_PARAM];
  const sessionId = Number(sessionIdParam);
  const groupFromUrl = Number(Array.isArray(groupSearchValue) ? groupSearchValue.at(0) : groupSearchValue);
  const hasGroupFromUrl = Number.isInteger(groupFromUrl) && groupFromUrl > 0;
  const guestResults = Number.isInteger(sessionId) && sessionId > 0 ? readGuestSessionResults(sessionId) : null;
  const isGuestResultsView = guestResults !== null;
  const sessionQuery = useGetSession(sessionId, { query: { enabled: !isGuestResultsView && !hasGroupFromUrl, retry: false } });
  const activeMembershipQuery = useGetActiveMembership({ query: { enabled: !isGuestResultsView, retry: false } });
  const groupId = hasGroupFromUrl ? groupFromUrl : sessionQuery.data?.groupId ?? 0;
  const resultsQuery = useGetResults(groupId, { query: { enabled: !isGuestResultsView && groupId > 0, retry: false } });
  const isPhone = useMediaQuery(PHONE_MEDIA_QUERY);
  const hasColumns = useMediaQuery(COLUMNS_MEDIA_QUERY);
  const prefersReducedMotion = usePrefersReducedMotion();

  if (!Number.isInteger(sessionId) || sessionId <= 0) return <main className="p-10 text-destructive">This game session link is invalid.</main>;
  if (!isGuestResultsView && (sessionQuery.isLoading || resultsQuery.isLoading)) return <main className="flex h-full items-center justify-center"><Loader2 className="size-8 animate-spin text-primary" aria-label="Loading results" /></main>;
  const results = guestResults ?? resultsQuery.data;
  if ((!isGuestResultsView && resultsQuery.isError) || !results) {
    const lobbyGroupId = activeMembershipQuery.data?.id;
    return <main className="flex h-full flex-col items-center justify-center gap-4 p-10 text-center">
      <p className="text-sm text-muted-foreground">Results are unavailable for this session.</p>
      <Link href={lobbyGroupId ? `/groups/${lobbyGroupId}` : "/playlists"} className="rounded-full bg-primary px-5 py-2.5 font-display text-xs text-primary-foreground">{lobbyGroupId ? "Back to lobby" : "Back to playlists"}</Link>
    </main>;
  }

  const boards = buildBoards(results.cardCountRanking ?? [], results.mostArtistsGuessed ?? [], results.mostTitlesGuessed ?? []);
  const lobbyHref = `/groups/${results.groupId}`;
  const unit = isPhone
    ? podiumUnit(PHONE_FIT, boards.cards.length, VISIBLE_PHONE_ROWS)
    : podiumUnit(hasColumns ? COLUMN_FIT : TABLET_FIT, boards.cards.length, boards.cards.length);
  const winnerTag = (
    <span data-winner-tag="" aria-hidden="true" className="inline-flex h-12 min-w-0 max-w-full items-center gap-3 rounded-full border-2 border-warning bg-card px-6 font-display text-[17px] text-warning-ink">
      <Trophy className="size-5 shrink-0" />
      <span className="truncate">{winnerTagText(boards.cards)}</span>
    </span>
  );

  return (
    <main data-results-screen="" className="relative flex h-full min-h-0 flex-col items-center gap-4 overflow-y-auto overflow-x-hidden px-4 pb-6 pt-6 xl:px-6 max-md:gap-3 max-md:pb-3.5 max-md:pt-3.5">
      {prefersReducedMotion ? null : <ResultsConfetti />}
      <header className="relative flex w-full shrink-0 flex-col gap-3">
        <div className="relative flex h-12 items-center justify-between gap-3 max-[16rem]:h-20 max-[16rem]:items-start">
          <h1 className="shrink-0 whitespace-nowrap font-display text-[28px] leading-none text-foreground [text-shadow:3px_3px_0_var(--text-shadow-on-page)] max-xl:ml-[60px] max-md:absolute max-md:inset-x-14 max-md:ml-0 max-md:text-center max-md:text-[clamp(17px,6.6vw,24px)] max-[16rem]:inset-x-0 max-[16rem]:top-[58px]">Game over</h1>
          <p role="status" className="sr-only">{winnerSentence(boards.cards)}</p>
          <div className="relative z-10 ml-auto"><ResultsDownload boards={boards} sessionId={sessionId} /></div>
          {hasColumns ? <div className="pointer-events-none absolute inset-x-[290px] top-0 flex justify-center xl:inset-x-[260px]">{winnerTag}</div> : null}
        </div>
        {!hasColumns && !isPhone ? <div className="flex min-w-0 justify-center">{winnerTag}</div> : null}
      </header>
      <div className="relative flex min-h-0 w-full flex-1 flex-col items-center justify-between gap-4 max-md:justify-start max-md:gap-3">
        <ResultsPodium rows={boards.cards} isPhone={isPhone} unit={unit} isAnimated={!prefersReducedMotion} />
        <div className="flex min-h-[9.5rem] w-full shrink justify-center">
          {hasColumns ? <ResultsBoardColumns boards={boards} /> : <ResultsBoardTabs boards={boards} />}
        </div>
        <footer data-results-footer="" className="flex shrink-0 flex-col items-center gap-3 max-md:mt-auto max-md:w-full max-md:flex-row-reverse max-md:gap-2.5 max-[21.25rem]:flex-col">
          {isGuestResultsView ? (
            <Link href="/join" className="inline-flex h-12 w-[220px] items-center justify-center gap-2 whitespace-nowrap rounded-full bg-primary font-display text-base text-primary-foreground shadow-[0_8px_20px_rgba(0,0,0,0.3)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring max-md:h-14 max-md:w-full">
              Join another game
            </Link>
          ) : <>
            <Link href={lobbyHref} className="inline-flex h-12 w-[200px] items-center justify-center gap-2 whitespace-nowrap rounded-full bg-primary font-display text-base text-primary-foreground shadow-[0_8px_20px_rgba(0,0,0,0.3)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring max-md:h-14 max-md:w-auto max-md:flex-1 max-[21.25rem]:w-full max-[21.25rem]:flex-none">
              <RotateCcw aria-hidden="true" className="size-[18px]" />Play again
            </Link>
            <Link href={lobbyHref} aria-label="Back to lobby" className="inline-flex h-[34px] items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-background px-3.5 text-[13px] font-medium text-foreground hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-xl:h-11 max-md:h-14 max-md:px-5 max-md:text-sm">
              <Users aria-hidden="true" className="size-3.5 max-md:size-4" />{isPhone ? "Lobby" : "Back to lobby"}
            </Link>
          </>}
        </footer>
      </div>
    </main>
  );
}
