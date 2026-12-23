import fs from "node:fs";
import path from "node:path";

export type LegalBlock =
  | { kind: "heading"; level: 2 | 3; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "table"; headers: string[]; rows: string[][] };

export interface LegalDocument {
  title: string;
  lastUpdated: string;
  blocks: LegalBlock[];
}

export interface LegalDocumentSummary {
  href: string;
  title: string;
  description: string;
  lastUpdated?: string;
}

const LAST_UPDATED_PREFIX = "Last updated:";
const PRIVACY_FILE = "privacy-policy.md";
const TERMS_FILE = "terms-of-service.md";

function resolveLegalFilePath(fileName: string): string {
  const fromFrontendDirectory = path.resolve(process.cwd(), "../docs/legal", fileName);
  if (fs.existsSync(fromFrontendDirectory)) {
    return fromFrontendDirectory;
  }
  return path.resolve(process.cwd(), "docs/legal", fileName);
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{1,}:?$/.test(cell));
}

function parseLegalMarkdown(markdown: string): LegalDocument {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  let title = "";
  let lastUpdated = "";
  const blocks: LegalBlock[] = [];
  let lineIndex = 0;

  while (lineIndex < lines.length) {
    const rawLine = lines.at(lineIndex) ?? "";
    const trimmed = rawLine.trim();

    if (!trimmed) {
      lineIndex += 1;
      continue;
    }

    if (trimmed.startsWith("# ")) {
      title = trimmed.slice(2).trim();
      lineIndex += 1;
      continue;
    }

    if (!lastUpdated && trimmed.startsWith(LAST_UPDATED_PREFIX)) {
      lastUpdated = trimmed.slice(LAST_UPDATED_PREFIX.length).trim();
      lineIndex += 1;
      continue;
    }

    if (trimmed.startsWith("## ")) {
      blocks.push({ kind: "heading", level: 2, text: trimmed.slice(3).trim() });
      lineIndex += 1;
      continue;
    }

    if (trimmed.startsWith("### ")) {
      blocks.push({ kind: "heading", level: 3, text: trimmed.slice(4).trim() });
      lineIndex += 1;
      continue;
    }

    if (trimmed.startsWith("- ")) {
      const items: string[] = [];
      while (lineIndex < lines.length) {
        const listLine = (lines.at(lineIndex) ?? "").trim();
        if (!listLine.startsWith("- ")) {
          break;
        }
        items.push(listLine.slice(2).trim());
        lineIndex += 1;
      }
      blocks.push({ kind: "list", items });
      continue;
    }

    const nextLine = (lines.at(lineIndex + 1) ?? "").trim();
    if (trimmed.startsWith("|") && nextLine.startsWith("|") && isTableSeparator(nextLine)) {
      const headers = splitTableRow(trimmed);
      lineIndex += 2;
      const rows: string[][] = [];
      while (lineIndex < lines.length) {
        const rowLine = (lines.at(lineIndex) ?? "").trim();
        if (!rowLine.startsWith("|")) {
          break;
        }
        rows.push(splitTableRow(rowLine));
        lineIndex += 1;
      }
      blocks.push({ kind: "table", headers, rows });
      continue;
    }

    const paragraphLines: string[] = [];
    while (lineIndex < lines.length) {
      const candidate = (lines.at(lineIndex) ?? "").trim();
      if (
        !candidate ||
        candidate.startsWith("# ") ||
        candidate.startsWith("## ") ||
        candidate.startsWith("### ") ||
        candidate.startsWith("- ") ||
        candidate.startsWith("|")
      ) {
        break;
      }
      paragraphLines.push(candidate);
      lineIndex += 1;
    }
    blocks.push({ kind: "paragraph", text: paragraphLines.join(" ") });
  }

  return { title, lastUpdated, blocks };
}

export function readPrivacyPolicy(): LegalDocument {
  return parseLegalMarkdown(fs.readFileSync(resolveLegalFilePath(PRIVACY_FILE), "utf-8"));
}

export function readTermsOfService(): LegalDocument {
  return parseLegalMarkdown(fs.readFileSync(resolveLegalFilePath(TERMS_FILE), "utf-8"));
}

export function getLegalDocumentSummaries(): LegalDocumentSummary[] {
  const privacy = readPrivacyPolicy();
  const terms = readTermsOfService();

  return [
    {
      href: "/privacy",
      title: privacy.title || "Privacy Policy",
      description: "What hittiguess stores, why it is used, who receives it, how long it stays, and your rights.",
      lastUpdated: privacy.lastUpdated,
    },
    {
      href: "/terms",
      title: terms.title || "Terms of Service",
      description: "Rules for using hittiguess, content rules, moderation, copyright notices, and governing law.",
      lastUpdated: terms.lastUpdated,
    },
    {
      href: "/copyright",
      title: "Copyright",
      description: "What a copyright notice must contain, where to send it, and how takedowns work.",
    },
    {
      href: "/credits",
      title: "Credits & Licences",
      description: "Open-source software, data sources, and third-party attributions used by hittiguess.",
    },
  ];
}
