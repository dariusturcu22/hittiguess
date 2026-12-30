"use client";

import { useState } from "react";
import { Check, Copy, Download, FileSpreadsheet, Printer } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/shadcn/popover";
import { summarizeResults, type ResultBoards } from "@/components/results/results-model";
import { copyText } from "@/lib/clipboard";
import { csvCell, escapeHtml } from "./results-export";

const RESULTS_FILE_PREFIX = "hittiguess-results";
const CSV_MEDIA_TYPE = "text/csv;charset=utf-8";
const COPIED_FEEDBACK_MILLISECONDS = 2000;
const COPIED_OPTION_CLASSES = "!border-green !bg-green !text-green-foreground";
const OPTION_CLASSES = "inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-border bg-background px-4 text-[13px] font-semibold text-card-foreground hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

type CopyOutcome = "copied" | "failed";
const COPY_OUTCOME_LABELS: Record<CopyOutcome, string> = { copied: "Copied", failed: "Couldn't copy" };

export function ResultsDownload({ boards, sessionId }: { boards: ResultBoards; sessionId: number }) {
  const [isOpen, setIsOpen] = useState(false);
  const [copyOutcome, setCopyOutcome] = useState<CopyOutcome | null>(null);

  function downloadCsv() {
    const header = ["Rank", "Player", "Cards"];
    const rows = boards.cards.map((row) => [row.rank, row.name, row.value]);
    const csv = [header, ...rows].map((cells) => cells.map(csvCell).join(",")).join("\n");
    const file = new Blob([csv], { type: CSV_MEDIA_TYPE });
    const downloadUrl = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = `${RESULTS_FILE_PREFIX}-${sessionId}.csv`;
    link.click();
    URL.revokeObjectURL(downloadUrl);
    setIsOpen(false);
  }

  function resultsText(): string {
    const summary = summarizeResults(boards);
    const section = (title: string, lines: string[]) =>
      lines.length > 0 ? `${title}\n${lines.join("\n")}` : null;
    return [
      "hittiguess results",
      summary.winnerLine,
      "",
      section("Ranking", summary.rankingLines),
      section("Most artists guessed", summary.artistsLines),
      section("Most titles guessed", summary.titlesLines),
    ]
      .filter((part) => part !== null)
      .join("\n");
  }

  async function copyResultsText() {
    setCopyOutcome((await copyText(resultsText())) ? "copied" : "failed");
    window.setTimeout(() => setCopyOutcome(null), COPIED_FEEDBACK_MILLISECONDS);
  }

  function printResults() {
    const summary = summarizeResults(boards);
    const listItems = (lines: string[]) => lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("");
    const printWindow = window.open("", "_blank", "width=800,height=600");
    if (!printWindow) {
      return;
    }
    printWindow.document.write(
      `<html><head><title>hittiguess results</title><style>ul{list-style:none;padding:0}</style></head><body style="font-family:sans-serif">`
        + `<h1>hittiguess results</h1><p>${escapeHtml(summary.winnerLine)}</p>`
        + `<h2>Ranking</h2><ul>${listItems(summary.rankingLines)}</ul>`
        + `<h2>Most artists guessed</h2><ul>${listItems(summary.artistsLines)}</ul>`
        + `<h2>Most titles guessed</h2><ul>${listItems(summary.titlesLines)}</ul>`
        + `</body></html>`,
    );
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
    setIsOpen(false);
  }

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Download results" className="flex size-12 shrink-0 items-center justify-center rounded-full border-2 border-border bg-card text-card-foreground shadow-[4px_4px_0_rgba(0,0,0,0.3)] hover:border-primary/60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring">
          <Download aria-hidden="true" className="size-[22px]" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Download options" className="flex w-52 flex-col gap-2 p-3">
        <button type="button" onClick={printResults} className={OPTION_CLASSES}><Printer aria-hidden="true" className="size-4" />Download PDF</button>
        <button type="button" onClick={copyResultsText} className={`${OPTION_CLASSES} ${copyOutcome === "copied" ? COPIED_OPTION_CLASSES : ""}`}>
          {copyOutcome === "copied" ? <Check aria-hidden="true" className="size-4 animate-in zoom-in-50 duration-200" strokeWidth={3} /> : <Copy aria-hidden="true" className="size-4" />}
          {copyOutcome ? COPY_OUTCOME_LABELS[copyOutcome] : "Copy as text"}
        </button>
        <button type="button" onClick={downloadCsv} className={OPTION_CLASSES}><FileSpreadsheet aria-hidden="true" className="size-4" />Download CSV</button>
      </PopoverContent>
    </Popover>
  );
}
