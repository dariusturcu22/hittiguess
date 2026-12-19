const CONFETTI_PIECES = [
  { left: "4%", colorClass: "bg-primary", delay: "-0.2s" },
  { left: "13%", colorClass: "bg-green", delay: "-2.6s" },
  { left: "22%", colorClass: "bg-blue", delay: "-1.1s" },
  { left: "31%", colorClass: "bg-warning", delay: "-3.4s" },
  { left: "40%", colorClass: "bg-accent", delay: "-0.7s" },
  { left: "49%", colorClass: "bg-blue", delay: "-1.9s" },
  { left: "58%", colorClass: "bg-accent", delay: "-3.9s" },
  { left: "67%", colorClass: "bg-pink", delay: "-2.2s" },
  { left: "76%", colorClass: "bg-green", delay: "-1.5s" },
  { left: "85%", colorClass: "bg-primary", delay: "-3.1s" },
  { left: "94%", colorClass: "bg-pink", delay: "-0.4s" },
];

export function ResultsConfetti() {
  return (
    <div aria-hidden="true" data-confetti="" className="pointer-events-none absolute inset-0 overflow-hidden">
      {CONFETTI_PIECES.map((piece, index) => (
        <span
          key={piece.left}
          className={`results-confetti absolute top-0 ${index % 2 === 0 ? "h-4 w-2.5 rounded-[3px]" : "size-[9px] rounded-full"} ${piece.colorClass}`}
          style={{ left: piece.left, animationDelay: piece.delay }}
        />
      ))}
    </div>
  );
}
