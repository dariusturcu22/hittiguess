import Link from "next/link";

import { PublicHeader } from "@/components/public-header";
import { PublicFooter } from "@/components/public-footer";
import { getLegalDocumentSummaries } from "@/lib/legal-documents";

export const metadata = {
  title: "Legal",
  description: "Privacy Policy, Terms of Service, Copyright notice rules, and Credits for hittiguess.",
  alternates: {
    canonical: "/legal",
  },
};

export default function LegalIndexPage() {
  const documents = getLegalDocumentSummaries();

  return (
    <div className="pub-screen min-h-dvh">
      <span
        aria-hidden="true"
        className="pub-blob h-[280px] w-[280px] -top-[140px] -end-[100px] md:h-[520px] md:w-[520px] md:-top-[220px] md:-end-[140px]"
        style={{ background: "var(--pub-lavender)", opacity: 0.9 }}
      />
      <PublicHeader showHomeLink showLoginLink />

      <main className="pub-main-public">
        <section className="flex flex-col gap-4">
          <h1 className="pub-h1 text-[38px] md:text-[60px]">Legal</h1>
          <p className="pub-prose text-lg text-foreground leading-relaxed">
            Policies, terms, copyright rules, and credits for hittiguess.
          </p>
        </section>

        <div className="flex flex-col gap-4">
          {documents.map((document) => (
            <Link
              key={document.href}
              href={document.href}
              className="pub-panel flex flex-col gap-2 transition-transform hover:-translate-y-0.5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="pub-h2 text-[22px]">{document.title}</h2>
                {document.lastUpdated ? (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Updated {document.lastUpdated}
                  </span>
                ) : null}
              </div>
              <p className="pub-prose text-sm text-muted-foreground leading-relaxed">
                {document.description}
              </p>
            </Link>
          ))}
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
