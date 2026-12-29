import { Waveform } from "@/components/waveform";

const DEFAULT_LOGO_BAR_WIDTH_PIXELS = 5;
const LOGO_BAR_GAP_PIXELS = 3;
const LOGO_HEIGHT_PIXELS = 24;
const DRAWING_PERCENT = 100;

type LogoBarsProps = {
  barWidthPx?: number;
  colorClassName?: string;
  containerClassName?: string;
  animated?: boolean;
};

export const LogoBars = ({
  barWidthPx = DEFAULT_LOGO_BAR_WIDTH_PIXELS,
  colorClassName = "text-[#499f36] dark:text-[#a6e3a1]",
  containerClassName = "h-6",
  animated = true,
}: LogoBarsProps = {}) => (
  <div className={`flex shrink-0 items-center ${containerClassName}`}>
    <Waveform
      isCalmMotionOn={animated}
      barWidth={(barWidthPx / LOGO_HEIGHT_PIXELS) * DRAWING_PERCENT}
      barGap={(LOGO_BAR_GAP_PIXELS / LOGO_HEIGHT_PIXELS) * DRAWING_PERCENT}
      className={`h-full w-auto ${colorClassName}`}
    />
  </div>
);

type LogoIconProps = {
  size?: "default" | "lg";
};

export const LogoIcon = ({ size = "default" }: LogoIconProps = {}) => {
  const wordmarkSizeClassName = size === "lg" ? "text-[26px]" : "text-lg";

  return (
    <div className="flex items-center gap-2">
      <LogoBars />
      <span
        className={`font-wordmark font-extrabold ${wordmarkSizeClassName} text-foreground`}
      >
        hittiguess
      </span>
    </div>
  );
};
