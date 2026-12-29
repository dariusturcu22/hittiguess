import { QuestionCard, SongCard } from "@/components/gameplay/song-card";

export const EXAMPLE_CARD_COLORS = { green: "#a6e3a1", yellow: "#f9e2af", blue: "#89b4fa", red: "#e78284" };

interface ExampleTimelineProps {
  className?: string;
  label?: string;
}

// Two songs with a hidden card between them, for pages outside the game. The caller sets the size with --card-size.
export function ExampleTimeline({ className = "", label }: ExampleTimelineProps) {
  return <div className={`flex items-center justify-center ${className}`} aria-label={label} role={label ? "group" : undefined}>
    <SongCard artist="Radiohead" title="Creep" year={1994} color={EXAMPLE_CARD_COLORS.green} className="-rotate-[8deg]" />
    <QuestionCard label="Hidden card" className="z-[1] -ms-3 mt-8 rotate-[4deg]" />
    <SongCard artist="Snow Patrol" title="Chasing Cars" year={2006} color={EXAMPLE_CARD_COLORS.yellow} className="z-[2] -ms-3 -mt-5 -rotate-[4deg]" />
  </div>;
}
