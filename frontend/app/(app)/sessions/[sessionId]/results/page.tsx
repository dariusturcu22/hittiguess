"use client";

import { use } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";

import { ResultsColumns } from "@/components/results/results-columns";
import { ResultsCompact } from "@/components/results/results-compact";
import { buildBoards, resultsHeadline, winnerSentence } from "@/components/results/results-model";
import { ResultsTitle } from "@/components/results/results-title";
import styles from "@/components/results/results.module.css";
import { useGetResults, useGetSession } from "@/hooks/generated/game-session/game-session";
import { useGetActiveMembership } from "@/hooks/generated/group-management/group-management";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { PLAY_ROUTE } from "@/lib/app-routes";
import { RESULTS_GROUP_SEARCH_PARAM } from "@/lib/gameplay-round";
import { readGuestSessionResults } from "@/lib/guest-results";
import { ResultsConfetti } from "./results-confetti";
import { ResultsDownload } from "./results-download";
import { useMediaQuery } from "./use-media-query";

// A short window, such as one at 200% zoom, has no room for three columns.
const COLUMNS_MEDIA_QUERY = "(min-width: 1024px) and (min-height: 480px)";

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
  const hasColumns = useMediaQuery(COLUMNS_MEDIA_QUERY);
  const prefersReducedMotion = usePrefersReducedMotion();

  if (!Number.isInteger(sessionId) || sessionId <= 0) return <main className="p-10 text-destructive">This game link is invalid.</main>;
  if (!isGuestResultsView && (sessionQuery.isLoading || resultsQuery.isLoading)) return <main className="flex h-full items-center justify-center"><Loader2 className="size-8 animate-spin text-primary" aria-label="Loading results" /></main>;
  const results = guestResults ?? resultsQuery.data;
  if ((!isGuestResultsView && resultsQuery.isError) || !results) {
    const lobbyGroupId = activeMembershipQuery.data?.id;
    return <main className="flex h-full flex-col items-center justify-center gap-4 p-10 text-center">
      <p className="text-sm text-muted-foreground">Results are unavailable for this game.</p>
      <Link href={lobbyGroupId ? `/groups/${lobbyGroupId}` : PLAY_ROUTE} className="rounded-full bg-primary px-5 py-2.5 font-display text-xs text-primary-foreground">{lobbyGroupId ? "Back to lobby" : "Back to Play"}</Link>
    </main>;
  }

  const boards = buildBoards(results.cardCountRanking ?? [], results.mostArtistsGuessed ?? [], results.mostTitlesGuessed ?? []);
  const lobbyHref = `/groups/${results.groupId}`;
  const isAnimated = !prefersReducedMotion;

  return (
    <main data-results-screen="" className="relative h-full min-h-0 overflow-hidden [container-type:size]">
      {isAnimated ? <ResultsConfetti /> : null}
      <div className={`relative flex h-full flex-col ${hasColumns ? styles.scene : styles.compactScene}`}>
        <div className={hasColumns ? "grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] gap-[calc(var(--unit)*22)] px-[calc(var(--unit)*70)] pt-[calc(var(--unit)*44)]" : "flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-3.5 pb-3 pt-4 scrollbar-hidden"}>
          <header className={hasColumns ? "px-16" : "grid min-h-11 shrink-0 grid-cols-[48px_minmax(0,1fr)_48px] items-center gap-1.5"}>
            <div className={hasColumns ? "" : "col-start-2 max-[300px]:col-span-3 max-[300px]:col-start-1 max-[300px]:row-start-2"}><ResultsTitle headline={resultsHeadline(boards.cards)} /></div>
            <p role="status" className="sr-only">{winnerSentence(boards.cards)}</p>
            <div className={hasColumns ? "absolute right-[calc(var(--unit)*70)] top-[calc(var(--unit)*44)]" : "col-start-3 justify-self-end"}><ResultsDownload boards={boards} sessionId={sessionId} /></div>
          </header>
          {hasColumns ? <ResultsColumns boards={boards} isAnimated={isAnimated} /> : <ResultsCompact boards={boards} isAnimated={isAnimated} />}
        </div>
        <footer data-results-footer="" className={`flex shrink-0 items-center justify-center gap-3.5 ${hasColumns ? "pb-[calc(var(--unit)*44)] pt-[calc(var(--unit)*22)]" : "mx-auto w-full max-w-[620px] px-3.5 pb-4 pt-3 max-[300px]:flex-col max-[300px]:gap-2"}`}>
          <Link href={lobbyHref} className={`inline-flex min-w-0 items-center justify-center whitespace-nowrap rounded-full bg-primary px-2 font-display text-base text-primary-foreground shadow-[3px_3px_0_var(--shadow-color)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring ${hasColumns ? "h-12 w-[200px]" : "h-[54px] flex-[2] max-[340px]:text-sm max-[300px]:h-11 max-[300px]:w-full max-[300px]:flex-none max-[300px]:text-xs"}`}>
            Play again
          </Link>
          <Link href={lobbyHref} aria-label="Back to lobby" className={`inline-flex min-w-0 items-center justify-center whitespace-nowrap rounded-full border-2 border-border bg-card px-2 text-base font-semibold text-foreground hover:border-primary/60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring ${hasColumns ? "h-12 w-[200px]" : "h-[54px] flex-1 max-[300px]:h-11 max-[300px]:w-full max-[300px]:flex-none max-[300px]:text-sm"}`}>
            Lobby
          </Link>
        </footer>
      </div>
    </main>
  );
}
