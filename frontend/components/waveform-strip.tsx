const BAR_WIDTH = 8;
const BAR_GAP = 5;
const STRIP_HEIGHT = 140;
const MINIMUM_BAR_HEIGHT = 12;
const EVEN_BAR_SHARE = 0.55;
const VARIATION_STEP = 2.4;
const EDGE_SOFTNESS = 0.6;

function barHeight(position: number, barCount: number): number {
  const envelope = Math.sin((Math.PI * (position + 0.5)) / barCount) ** EDGE_SOFTNESS;
  const variation = EVEN_BAR_SHARE + (1 - EVEN_BAR_SHARE) * Math.abs(Math.sin(position * VARIATION_STEP));
  return Math.round(Math.max(MINIMUM_BAR_HEIGHT, STRIP_HEIGHT * envelope * variation));
}

interface WaveformStripProps {
  barCount: number;
  playedBarCount: number;
  className?: string;
}

/** A still drawing of a song that is part way through. It is decoration only. */
export function WaveformStrip({ barCount, playedBarCount, className }: WaveformStripProps) {
  const stripWidth = barCount * (BAR_WIDTH + BAR_GAP) - BAR_GAP;
  return (
    <svg viewBox={`0 0 ${stripWidth} ${STRIP_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true" className={className}>
      {Array.from({ length: barCount }, (_, position) => {
        const height = barHeight(position, barCount);
        return (
          <rect
            key={position}
            x={position * (BAR_WIDTH + BAR_GAP)}
            y={(STRIP_HEIGHT - height) / 2}
            width={BAR_WIDTH}
            height={height}
            rx={BAR_WIDTH / 2}
            fill={position < playedBarCount ? "var(--green)" : "var(--border)"}
          />
        );
      })}
    </svg>
  );
}
