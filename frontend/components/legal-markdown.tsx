import Link from "next/link";
import type { ReactNode } from "react";

import type { LegalBlock } from "@/lib/legal-documents";

const INTERNAL_DOC_ROUTES: Record<string, string> = {
  "privacy-policy.md": "/privacy",
  "terms-of-service.md": "/terms",
};

const INLINE_TOKEN_PATTERN =
  /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|https?:\/\/[^\s)>,]+|contact@hittiguess\.com)/g;

function parseMarkdownLink(token: string): { label: string; href: string } {
  const separatorIndex = token.indexOf("](");
  if (separatorIndex === -1) {
    return { label: token, href: "#" };
  }
  return {
    label: token.slice(1, separatorIndex),
    href: token.slice(separatorIndex + 2, -1),
  };
}

function renderLink(label: string, rawHref: string, key: string): ReactNode {
  const internalRoute = INTERNAL_DOC_ROUTES[rawHref];
  if (internalRoute) {
    return (
      <Link key={key} href={internalRoute} className="underline underline-offset-2 hover:text-primary">
        {label}
      </Link>
    );
  }
  if (rawHref.startsWith("https://hittiguess.com/")) {
    const relativePath = rawHref.slice("https://hittiguess.com".length);
    return (
      <Link key={key} href={relativePath} className="underline underline-offset-2 hover:text-primary">
        {label}
      </Link>
    );
  }
  return (
    <a
      key={key}
      href={rawHref}
      target="_blank"
      rel="noopener noreferrer"
      className="underline underline-offset-2 break-words hover:text-primary"
    >
      {label}
    </a>
  );
}

function renderInline(text: string): ReactNode[] {
  const segments: ReactNode[] = [];
  let cursor = 0;

  for (const match of text.matchAll(INLINE_TOKEN_PATTERN)) {
    const token = match.at(0) ?? "";
    const matchIndex = match.index ?? 0;
    if (matchIndex > cursor) {
      segments.push(text.slice(cursor, matchIndex));
    }

    const key = `${matchIndex}-${token}`;
    if (token.startsWith("**") && token.endsWith("**")) {
      segments.push(
        <strong key={key} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      segments.push(
        <code key={key} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em] text-foreground break-words">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token === "contact@hittiguess.com") {
      segments.push(
        <a key={key} href={`mailto:${token}`} className="underline underline-offset-2 hover:text-primary">
          <bdi>{token}</bdi>
        </a>,
      );
    } else if (token.startsWith("[")) {
      const { label, href } = parseMarkdownLink(token);
      segments.push(renderLink(label, href, key));
    } else {
      const trimmedUrl = token.replace(/[.,;]+$/, "");
      const trailingPunctuation = token.slice(trimmedUrl.length);
      segments.push(renderLink(trimmedUrl, trimmedUrl, key));
      if (trailingPunctuation) {
        segments.push(trailingPunctuation);
      }
    }

    cursor = matchIndex + token.length;
  }

  if (cursor < text.length) {
    segments.push(text.slice(cursor));
  }
  return segments;
}

function groupIntoSections(blocks: LegalBlock[]): { heading: LegalBlock | null; body: LegalBlock[] }[] {
  const sections: { heading: LegalBlock | null; body: LegalBlock[] }[] = [];
  let current: { heading: LegalBlock | null; body: LegalBlock[] } = { heading: null, body: [] };

  for (const block of blocks) {
    if (block.kind === "heading" && block.level === 2) {
      if (current.heading || current.body.length > 0) {
        sections.push(current);
      }
      current = { heading: block, body: [] };
      continue;
    }
    current.body.push(block);
  }

  if (current.heading || current.body.length > 0) {
    sections.push(current);
  }
  return sections;
}

function renderBlock(block: LegalBlock, key: string): ReactNode {
  switch (block.kind) {
    case "heading":
      return (
        <h3 key={key} className="font-display text-base text-foreground pt-2">
          {block.text}
        </h3>
      );
    case "paragraph":
      return (
        <p key={key} className="pub-prose text-sm text-muted-foreground leading-relaxed text-pretty">
          {renderInline(block.text)}
        </p>
      );
    case "list":
      return (
        <ul key={key} className="pub-prose list-disc ps-5 space-y-1.5 text-sm text-muted-foreground leading-relaxed">
          {block.items.map((item, itemIndex) => (
            <li key={`${key}-${itemIndex}`}>{renderInline(item)}</li>
          ))}
        </ul>
      );
    case "table":
      // A phone has no room for columns, so each row stacks and each cell repeats its column name.
      // The explicit roles keep the table semantics that a changed display value can remove.
      return (
        <div key={key} className="w-full rounded-lg border border-border">
          <table role="table" className="w-full border-collapse text-start text-sm max-sm:block">
            <thead role="rowgroup" className="max-sm:sr-only">
              <tr role="row" className="border-b border-border bg-muted/50">
                {block.headers.map((header, headerIndex) => (
                  <th key={`${key}-h-${headerIndex}`} role="columnheader" className="px-3 py-2 font-semibold text-foreground text-start">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup" className="max-sm:block">
              {block.rows.map((row, rowIndex) => (
                <tr key={`${key}-r-${rowIndex}`} role="row" className="border-b border-border last:border-b-0 max-sm:block max-sm:py-1">
                  {row.map((cell, cellIndex) => (
                    <td key={`${key}-c-${rowIndex}-${cellIndex}`} role="cell" className="px-3 py-2 text-muted-foreground align-top break-words max-sm:block max-sm:py-1">
                      <span aria-hidden="true" className="block text-xs font-semibold text-foreground sm:hidden">{block.headers.at(cellIndex)}</span>
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

export function LegalMarkdown({ blocks }: { blocks: LegalBlock[] }) {
  const sections = groupIntoSections(blocks);

  return (
    <div className="flex flex-col gap-5">
      {sections.map((section, sectionIndex) => (
        <section key={`section-${sectionIndex}`} className="pub-panel flex flex-col gap-3 min-w-0">
          {section.heading && section.heading.kind === "heading" ? (
            <h2 className="pub-h2 text-[22px]">{section.heading.text}</h2>
          ) : null}
          {section.body.map((block, blockIndex) => renderBlock(block, `block-${sectionIndex}-${blockIndex}`))}
        </section>
      ))}
    </div>
  );
}
