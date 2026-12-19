import Link from "next/link";
import { PublicHeader } from "@/components/public-header";
import { PublicFooter } from "@/components/public-footer";

export const metadata = {
  title: "404: Page Not Found | hittiguess",
  description: "The page you are looking for does not exist or has been moved.",
};

export default function NotFound() {
  return (
    <div className="pub-screen min-h-dvh">
      <span
        aria-hidden="true"
        className="pub-blob h-[260px] w-[260px] -top-[120px] -end-[90px] md:h-[520px] md:w-[520px] md:-top-[240px] md:-end-[150px]"
        style={{ background: "var(--pub-lavender)", opacity: 0.9 }}
      />
      <span
        aria-hidden="true"
        className="pub-blob h-[200px] w-[200px] -bottom-[110px] -start-[80px] md:h-[360px] md:w-[360px] md:-bottom-[200px] md:-start-[120px]"
        style={{ background: "var(--pub-blue)", opacity: 0.25 }}
      />
      <PublicHeader showHomeLink showLoginLink />

      <main className="pub-main-center">
        <span className="sr-only">404</span>
        <div className="pub-status-cards" aria-hidden="true">
          <div
            className="pub-card pub-status-card -rotate-[8deg]"
            style={{ background: "var(--pub-green)" }}
          >
            <div className="pub-status-glyph">4</div>
          </div>
          <div className="pub-card pub-card-hidden pub-status-card rotate-[5deg] mt-5">
            <div className="pub-status-glyph">0</div>
          </div>
          <div
            className="pub-card pub-status-card -rotate-[4deg]"
            style={{ background: "var(--pub-yellow)" }}
          >
            <div className="pub-status-glyph">4</div>
          </div>
        </div>
        <h1 className="pub-h1 md:text-[52px]">Page Not Found</h1>
        <p className="pub-prose text-base text-muted-foreground">
          This page doesn&rsquo;t exist or may have moved.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <Link href="/" className="pub-btn pub-btn-primary">
            Back to Home
          </Link>
          <Link href="/login" className="pub-btn pub-btn-secondary">
            Sign In
          </Link>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
