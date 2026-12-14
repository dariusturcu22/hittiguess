import Link from "next/link";
import { LogoBars } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { PublicFooter, GITHUB_REPOSITORY_URL } from "@/components/public-footer";

export const metadata = {
  title: "About",
  description:
    "Learn about hittiguess, how rounds work, our open-source philosophy, and who builds the game.",
  alternates: {
    canonical: "/about",
  },
};

const LOGO_BAR_WIDTH_PIXELS = 4;

const ROUND_RULES_SENTENCES = [
  "The DJ plays the song on YouTube without showing the title or artist.",
  "The active player listens and places the card on their timeline where they think the release year fits.",
  "Other players can bet a token on a different spot before the year is revealed.",
  "The release year is revealed. Correct placements and winning bets earn cards, and the turn passes to the next player.",
];

const CORE_VALUES = [
  {
    title: "100% Free Forever",
    description:
      "No paywalls, subscriptions, or paid tiers. Every feature is free for everyone.",
  },
  {
    title: "Fully Open Source",
    description:
      "Both backend services and the web app are open source under the MIT licence. You can read the code or host your own instance.",
  },
  {
    title: "No Ads or Trackers",
    description:
      "No ads, no analytics trackers, and no third-party profiling cookies. Browser storage holds only your session and preferences.",
  },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="border-b border-border bg-card/60 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" aria-label="hittiguess home" className="flex items-center gap-2.5">
            <LogoBars
              barWidthPx={LOGO_BAR_WIDTH_PIXELS}
              colorClassName="bg-primary"
              containerClassName="h-[18px]"
            />
            <span className="font-display font-extrabold text-lg text-foreground">hittiguess</span>
          </Link>
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              Home
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-12 flex-1 w-full space-y-12">
        <section className="space-y-4">
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-primary">
            About hittiguess
          </h1>
          <p className="text-lg text-foreground font-medium leading-relaxed">
            hittiguess is a multiplayer music guessing game inspired by Hitster. Listen to tracks
            from any era or genre, guess when each one came out, and build a timeline.
          </p>
          <p className="text-muted-foreground leading-relaxed">
            Play with friends around a table or online using built-in voice and text chat.
          </p>
        </section>

        <section className="space-y-6">
          <div className="border-b border-border pb-3">
            <h2 className="font-display text-2xl font-bold text-foreground">
              How a Round Works
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-4">
            {ROUND_RULES_SENTENCES.map((sentence, index) => {
              const stepNumber = index + 1;
              return (
                <div
                  key={stepNumber}
                  className="p-5 rounded-2xl border border-border bg-card shadow-sm flex items-start gap-4"
                >
                  <span className="flex-shrink-0 w-8 h-8 rounded-full bg-primary/10 text-primary font-display font-bold flex items-center justify-center text-sm">
                    {stepNumber}
                  </span>
                  <p className="text-foreground leading-relaxed pt-1">{sentence}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section className="space-y-6">
          <div className="border-b border-border pb-3">
            <h2 className="font-display text-2xl font-bold text-foreground">
              Free, Open Source, and Private
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              A free party game with no data harvesting.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {CORE_VALUES.map((value) => (
              <div
                key={value.title}
                className="p-6 rounded-2xl border border-border bg-card shadow-sm space-y-2.5"
              >
                <h3 className="font-display text-base font-bold text-foreground">{value.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {value.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-6">
          <div className="border-b border-border pb-3">
            <h2 className="font-display text-2xl font-bold text-foreground">
              Who Builds hittiguess
            </h2>
          </div>
          <div className="p-6 rounded-2xl border border-border bg-card shadow-sm space-y-4">
            <p className="text-foreground leading-relaxed">
              Darius Turcu and open-source contributors build hittiguess on GitHub. It brings music
              timeline board games online so friends can play together from anywhere.
            </p>
            <p className="text-muted-foreground leading-relaxed text-sm">
              You can read the code, check the docs, report bugs, or suggest playlists on GitHub.
            </p>
            <div className="pt-2 flex flex-wrap gap-4">
              <a
                href={GITHUB_REPOSITORY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center px-4 py-2 rounded-xl text-sm font-semibold bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
              >
                View on GitHub
              </a>
              <Link
                href="/credits"
                className="inline-flex items-center justify-center px-4 py-2 rounded-xl text-sm font-semibold border border-border bg-background text-foreground hover:bg-muted transition-colors"
              >
                Credits &amp; Licences
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
