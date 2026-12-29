import type { ReactNode } from "react";

import { ResultsColumns } from "@/components/results/results-columns";
import { buildBoards, resultsHeadline, winnerSentence } from "@/components/results/results-model";
import { ResultsTitle } from "@/components/results/results-title";
import resultStyles from "@/components/results/results.module.css";
import type { SessionResultsDTO } from "@/hooks/models/sessionResultsDTO";
import { TvStage } from "./tv-stage";
import styles from "./tv.module.css";

export function TvResults({ groupId, results, isAnimated, decoration }: { groupId?: number; results: SessionResultsDTO; isAnimated: boolean; decoration?: ReactNode }) {
  const boards = buildBoards(results.cardCountRanking ?? [], results.mostArtistsGuessed ?? [], results.mostTitlesGuessed ?? []);
  return (
    <TvStage groupId={groupId} sceneKey="results">
      {isAnimated ? decoration : null}
      <div className={`${resultStyles.tvScene} ${styles.results}`}>
        <header>
          <ResultsTitle headline={resultsHeadline(boards.cards)} />
          <p role="status" className="sr-only">{winnerSentence(boards.cards)}</p>
        </header>
        <ResultsColumns boards={boards} isTv isAnimated={isAnimated} />
      </div>
    </TvStage>
  );
}
