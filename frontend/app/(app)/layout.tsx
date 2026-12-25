import type { Metadata } from "next";
import { AppSidebar } from "@/components/app-sidebar";
import { AppVoiceSidebar } from "@/components/app-voice-sidebar";
import { ActiveSessionWidget } from "@/components/active-session-widget";
import { RealtimeReconnectBanner } from "@/components/realtime-reconnect-banner";
import { FirstRunHowToPlay } from "@/components/first-run-how-to-play";
import { GuestRouteGuard } from "@/components/guest-route-guard";
import { LeftGamePrompt } from "@/components/left-game-prompt";
import { TermsConsentGate } from "@/components/terms-consent-gate";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div data-app-shell className="flex h-dvh overflow-hidden">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:border-2 focus:border-primary focus:bg-card focus:px-4 focus:py-2 focus:font-display focus:text-sm focus:text-card-foreground">Skip to content</a>
      <AppSidebar />
      <div id="main" tabIndex={-1} className="bg-dotted h-full min-w-0 flex-1 overflow-y-auto focus:outline-none">
        {children}
      </div>
      <AppVoiceSidebar />
      <ActiveSessionWidget />
      <RealtimeReconnectBanner />
      <TermsConsentGate />
      <GuestRouteGuard />
      <LeftGamePrompt />
      <FirstRunHowToPlay />
    </div>
  );
}
