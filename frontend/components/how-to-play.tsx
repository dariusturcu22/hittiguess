// The five steps of a round, shown in the How to play panel. The wording matches
// docs/design/UI_STRINGS.md.
const HOW_TO_PLAY_STEPS: { heading: string; text: string }[] = [
  { heading: "Listen", text: "The DJ plays a song on YouTube." },
  { heading: "Place", text: "Put it on your timeline by release year, then lock it in." },
  { heading: "Guess", text: "Name the song and artist on your turn to earn a token." },
  { heading: "Bet", text: "Spend a token on another spot. If you are right and they are wrong, you take the card." },
  { heading: "Win", text: "Reach the target. After that round, most cards wins." },
];

export function HowToPlay() {
  return (
    <ol className="flex flex-col gap-4">
      {HOW_TO_PLAY_STEPS.map((step, index) => (
        <li key={step.heading} className="flex items-start gap-3.5">
          <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-border font-display text-sm text-accent">{index + 1}</span>
          <div>
            <h3 className="font-display text-sm uppercase text-accent">{step.heading}</h3>
            <p className="text-sm text-muted-foreground">{step.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
