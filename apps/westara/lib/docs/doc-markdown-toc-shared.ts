/**
 * Pure markdown heading helpers for in-app doc readers (TOC + anchor ids).
 * Slugs approximate GitHub/GFM so in-doc `#anchors` keep working.
 */

export type DocTocEntry = {
  id: string;
  text: string;
  level: 1 | 2 | 3 | 4;
};

/** Strip GFM link/emphasis noise from a heading line for display + slug. */
export function plainDocHeadingText(raw: string): string {
  return raw
    .replace(/\s+#+\s*$/, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`~]/g, "")
    .trim();
}

/**
 * GitHub-like slug: lowercase, drop punctuation (keep word chars / hyphen),
 * each space → hyphen (so "A & B" → "a--b").
 */
export function slugifyDocHeading(text: string): string {
  return plainDocHeadingText(text)
    .toLowerCase()
    .replace(
      /[\u2000-\u206F\u2E00-\u2E7F\\'!"#$%&()*+,./:;<=>?@[\]^`{|}~]/g,
      "",
    )
    .replace(/\s/g, "-");
}

/** Sequential unique slugs matching extract + render order. */
export class DocHeadingSlugger {
  private readonly seen = new Map<string, number>();

  next(text: string): string {
    const base = slugifyDocHeading(text) || "section";
    const n = this.seen.get(base) ?? 0;
    this.seen.set(base, n + 1);
    return n === 0 ? base : `${base}-${n}`;
  }
}

export type ExtractDocMarkdownTocOptions = {
  /** Include headings up to this depth (default 2 = H1–H2). */
  maxDepth?: 1 | 2 | 3 | 4;
  /** Skip the document H1 title (default true). */
  skipH1?: boolean;
};

/**
 * Walk markdown source (skips fenced code) and build a TOC with unique ids.
 * Always advances the slugger for every H1–H4 so ids match DocMarkdown
 * (even when H1 is omitted from the returned list, or TOC is H2-only).
 */
export function extractDocMarkdownToc(
  content: string,
  options: ExtractDocMarkdownTocOptions = {},
): DocTocEntry[] {
  const maxDepth = options.maxDepth ?? 2;
  const skipH1 = options.skipH1 ?? true;
  const slugger = new DocHeadingSlugger();
  const entries: DocTocEntry[] = [];
  let inFence = false;

  for (const line of content.split("\n")) {
    const trimmedStart = line.trimStart();
    if (trimmedStart.startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const match = /^(#{1,4})\s+(.+)$/.exec(line);
    if (!match) continue;

    const level = match[1].length as 1 | 2 | 3 | 4;
    const text = plainDocHeadingText(match[2] ?? "");
    if (!text) continue;

    const id = slugger.next(text);
    const include = level <= maxDepth && !(skipH1 && level === 1);
    // In-doc "## Contents" maps are not useful as a TOC entry.
    if (include && id !== "contents") {
      entries.push({ id, text, level });
    }
  }

  return entries;
}
