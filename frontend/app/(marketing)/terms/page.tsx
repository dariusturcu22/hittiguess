import { PublicHeader } from "@/components/public-header";
import { PublicFooter } from "@/components/public-footer";
import { LegalMarkdown } from "@/components/legal-markdown";
import { readTermsOfService } from "@/lib/legal-documents";

export const metadata = {
  title: "Terms of Service",
  description: "The rules for using hittiguess, content rules, moderation, copyright notices, and governing law.",
  alternates: {
    canonical: "/terms",
  },
};

export default function TermsOfServicePage() {
  const terms = readTermsOfService();

  return (
    <div className="pub-screen min-h-dvh">
      <span
        aria-hidden="true"
        className="pub-blob h-[280px] w-[280px] -top-[140px] -end-[100px] md:h-[520px] md:w-[520px] md:-top-[220px] md:-end-[140px]"
        style={{ background: "var(--pub-peach)", opacity: 0.9 }}
      />
      <PublicHeader showHomeLink showLoginLink />

      <main className="pub-main-public">
        <section className="flex flex-col gap-3">
          <h1 className="pub-h1 text-[38px] md:text-[60px]">{terms.title || "Terms of Service"}</h1>
          {terms.lastUpdated ? (
            <p className="text-sm text-muted-foreground tabular-nums">Last updated: {terms.lastUpdated}</p>
          ) : null}
        </section>

        <LegalMarkdown blocks={terms.blocks} />
      </main>

      <PublicFooter />
    </div>
  );
}
