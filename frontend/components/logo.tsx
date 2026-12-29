import Link from "next/link";

import { Waveform } from "@/components/waveform";

const LOGO_BAR_WIDTH_PIXELS = 4;
const LOGO_BAR_GAP_PIXELS = 3;
const LOGO_HEIGHT_PIXELS = 24;
const DRAWING_PERCENT = 100;
// The proxy sends a signed-in visitor on to the Play page and shows everyone else the landing page.
const HOME_ROUTE = "/";

export const LOGO_LINK_LABEL = "hittiguess home";

interface LogoLinkProps {
  className?: string;
  isNameShown?: boolean;
  // The global error page replaces the root layout, so it needs a full page load.
  isFullPageLoad?: boolean;
  onClick?: () => void;
}

// The one logo of the app. It always moves and always leads home.
export function LogoLink({ className = "pub-brand", isNameShown = true, isFullPageLoad = false, onClick }: LogoLinkProps) {
  const content = <>
    <span className="pub-brand-bars flex shrink-0 items-center">
      <Waveform
        barWidth={(LOGO_BAR_WIDTH_PIXELS / LOGO_HEIGHT_PIXELS) * DRAWING_PERCENT}
        barGap={(LOGO_BAR_GAP_PIXELS / LOGO_HEIGHT_PIXELS) * DRAWING_PERCENT}
        className="h-full w-auto text-[#499f36] dark:text-[#a6e3a1]"
      />
    </span>
    {isNameShown ? <span>hittiguess</span> : null}
  </>;
  // eslint-disable-next-line @next/next/no-html-link-for-pages
  if (isFullPageLoad) return <a href={HOME_ROUTE} aria-label={LOGO_LINK_LABEL} onClick={onClick} className={className}>{content}</a>;
  return <Link href={HOME_ROUTE} aria-label={LOGO_LINK_LABEL} onClick={onClick} className={className}>{content}</Link>;
}
