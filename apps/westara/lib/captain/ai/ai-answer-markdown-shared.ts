/**
 * Ask Westara answers: safe markdown subset (P4 §4e).
 *
 * Pure helpers shared by the renderer (`ai-answer-markdown.tsx`) and the Ask
 * system prompt (`ai-ask-system-shared.ts`): the in-app link allowlist, the
 * query params each target page really reads, source-line detection, `[n]`
 * markers and the money / percent spans. No React, no unified runtime.
 */

/** In-app pages an answer may link to. The prompt line is built from this. */
export const ASK_SOURCE_PATHS = [
  "/bridge",
  "/accounts",
  "/fleet",
  "/log",
  "/budget",
  "/budget/spend",
  "/budget/contracts",
  "/budget/rules",
] as const;

export type AskSourcePath = (typeof ASK_SOURCE_PATHS)[number];

/**
 * Query params the target page actually reads (checked against each page's
 * `searchParams` on main 08.10.2026). `/budget` and `/budget/spend` read
 * `year` + numeric `month` (1–12, not `YYYY-MM`); `/log` reads `year`. Every
 * page reads `person`, but the renderer sets that from the open view instead
 * of trusting the model.
 */
export const ASK_SOURCE_QUERY_PARAMS: Readonly<
  Record<AskSourcePath, readonly ("year" | "month")[]>
> = {
  "/bridge": [],
  "/accounts": [],
  "/fleet": [],
  "/log": ["year"],
  "/budget": ["year", "month"],
  "/budget/spend": ["year", "month"],
  "/budget/contracts": [],
  "/budget/rules": [],
};

/** Paths whose page reads `?year=YYYY&month=M` (used in the prompt line). */
export const ASK_SOURCE_PERIOD_PATHS: readonly AskSourcePath[] =
  ASK_SOURCE_PATHS.filter((path) =>
    ASK_SOURCE_QUERY_PARAMS[path].includes("month"),
  );

const PATH_SET = new Set<string>(ASK_SOURCE_PATHS);
const BASE = "https://ask.westara.invalid";

export function isAskSourcePath(path: string): path is AskSourcePath {
  return PATH_SET.has(path);
}

function cleanYear(raw: string | null): string | null {
  const value = raw?.trim() ?? "";
  if (!/^\d{4}$/.test(value)) return null;
  const year = Number(value);
  return year >= 1990 && year <= 2100 ? String(year) : null;
}

function cleanMonth(raw: string | null): string | null {
  const value = raw?.trim() ?? "";
  if (!/^\d{1,2}$/.test(value)) return null;
  const month = Number(value);
  return month >= 1 && month <= 12 ? String(month) : null;
}

/** Serialized person filter worth carrying into a link (`me` or a uuid). */
function cleanPerson(raw: string | null | undefined): string | null {
  const value = raw?.trim().toLowerCase() ?? "";
  if (value === "me") return "me";
  if (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)
  ) {
    return value;
  }
  return null;
}

/**
 * In-app href or null. Only allowlisted paths; only the query params the page
 * reads; `month=YYYY-MM` is folded into `year` + `month`. Absolute URLs,
 * protocol-relative URLs, `javascript:` and unknown paths return null.
 */
export function sanitizeAskHref(
  raw: string | null | undefined,
  options: { person?: string | null } = {},
): string | null {
  const href = raw?.trim() ?? "";
  if (!href.startsWith("/") || href.startsWith("//") || href.includes("\\")) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(href, BASE);
  } catch {
    return null;
  }
  if (url.origin !== BASE) return null;
  const path =
    url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;
  if (!isAskSourcePath(path)) return null;

  const allowed = ASK_SOURCE_QUERY_PARAMS[path];
  const out = new URLSearchParams();
  let year = allowed.includes("year")
    ? cleanYear(url.searchParams.get("year"))
    : null;
  let month: string | null = null;
  if (allowed.includes("month")) {
    const rawMonth = url.searchParams.get("month")?.trim() ?? "";
    const iso = /^(\d{4})-(\d{1,2})$/.exec(rawMonth);
    if (iso) {
      year = year ?? cleanYear(iso[1] ?? null);
      month = cleanMonth(iso[2] ?? null);
    } else {
      month = cleanMonth(rawMonth);
    }
    // A month without a year is ambiguous across years: drop both.
    if (month && !year) month = null;
  }
  if (year) out.set("year", year);
  if (month) out.set("month", month);
  const person = cleanPerson(options.person);
  if (person) out.set("person", person);
  const qs = out.toString();
  return qs ? `${path}?${qs}` : path;
}

// ---------------------------------------------------------------------------
// Number spans: tabular nums in UI font, NBSP before units, U+2212 minus.

const SIGN = "[+\\-\\u2212\\u2013]?";
const GROUPED = "\\d{1,3}(?:[.,\\u00a0\\u202f']\\d{3})+(?:[.,]\\d+)?";
const PLAIN = "\\d+(?:[.,]\\d+)?";
const AMOUNT = `(?:${GROUPED}|${PLAIN})`;
const CURRENCY = "(?:€|\\$|£|CHF|EUR|USD|GBP|BTC)";
const GAP = "[\\u00a0\\u202f ]?";

/**
 * `1.234,56 €`, `+1.798,45 €`, `96,1 %`, `−21,90 €`, `€1,234.56`, `96.1%`,
 * `-€12.50`, `1 234,56 €` (narrow no-break space). Not plain years or counts.
 */
export const ASK_NUMBER_RE = new RegExp(
  `(?<![\\w.,])(?:${SIGN}${AMOUNT}${GAP}(?:${CURRENCY}|%)(?![\\w])|${SIGN}${CURRENCY}${GAP}${AMOUNT}(?![\\d]))`,
  "gu",
);

export type AskTextSegment = { text: string; number: boolean };

/** Non-breaking space before units; ASCII hyphen-minus → U+2212 when numeric. */
export function formatAskNumberToken(raw: string): string {
  let token = raw.replace(/(^|[\s(])-(?=\d)/gu, (_, pre: string) => `${pre}−`);
  token = token.replace(/([\d.,]+)[ \u202f](?=%|€|\$|£)/gu, "$1\u00a0");
  token = token.replace(/([\d.,−]+)(?=%)/gu, "$1\u00a0");
  token = token.replace(/(€|\$|£)\s*([\d.,]+)/gu, "$1\u00a0$2");
  return token;
}

export function splitAskNumberSpans(text: string): AskTextSegment[] {
  const out: AskTextSegment[] = [];
  let last = 0;
  ASK_NUMBER_RE.lastIndex = 0;
  for (const match of text.matchAll(ASK_NUMBER_RE)) {
    const index = match.index ?? 0;
    if (index > last)
      out.push({ text: text.slice(last, index), number: false });
    out.push({ text: formatAskNumberToken(match[0]), number: true });
    last = index + match[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), number: false });
  return out;
}

// ---------------------------------------------------------------------------
// `[n]` source markers.

export const ASK_MARKER_RE = /\[(\d{1,2})\]/g;

export type AskMarkerSegment =
  | { kind: "text"; text: string }
  | { kind: "marker"; n: number };

export function splitAskMarkers(text: string): AskMarkerSegment[] {
  const out: AskMarkerSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(ASK_MARKER_RE)) {
    const index = match.index ?? 0;
    if (index > last) out.push({ kind: "text", text: text.slice(last, index) });
    out.push({ kind: "marker", n: Number(match[1]) });
    last = index + match[0].length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}

/** Numbers sources answer-wide in order of first appearance (deduped). */
export class AskSourceRegistry {
  private readonly byHref = new Map<string, number>();
  private readonly list: { href: string; label: string }[] = [];

  add(href: string, label: string): number {
    const known = this.byHref.get(href);
    if (known != null) return known;
    this.list.push({ href, label });
    const n = this.list.length;
    this.byHref.set(href, n);
    return n;
  }

  get(n: number): { href: string; label: string } | null {
    return this.list[n - 1] ?? null;
  }

  get size(): number {
    return this.list.length;
  }
}

// ---------------------------------------------------------------------------
// Source lines.

/** Short label before the links, e.g. „Quellen:“ / "Sources:" / "Quelle:". */
const SOURCE_LABEL_RE = /^\s*[\p{L} ]{1,20}:\s*$/u;
/** Separators allowed between links on a source line. */
const SOURCE_SEPARATOR_RE = /^[\s,;·|•\-–—/]*$/u;

export type AskInlineKind = "link" | "text" | "other";

/**
 * A paragraph is a source line when it holds only links, separated by
 * whitespace / punctuation, optionally after one short label like „Quellen:“.
 */
export function isAskSourceLine(
  children: readonly { kind: AskInlineKind; text?: string }[],
): boolean {
  let links = 0;
  let sawLabel = false;
  for (const [index, child] of children.entries()) {
    if (child.kind === "link") {
      links += 1;
      continue;
    }
    if (child.kind === "other") return false;
    const text = child.text ?? "";
    if (SOURCE_SEPARATOR_RE.test(text)) continue;
    if (index === 0 && !sawLabel && links === 0 && SOURCE_LABEL_RE.test(text)) {
      sawLabel = true;
      continue;
    }
    return false;
  }
  return links > 0;
}

// ---------------------------------------------------------------------------
// Tables and streaming.

export const ASK_TABLE_MIN_BODY_ROWS = 2;
export const ASK_TABLE_MAX_BODY_ROWS = 4;
export const ASK_TABLE_MAX_COLUMNS = 3;

export function isAskTableAllowed(bodyRows: number, columns: number): boolean {
  return (
    bodyRows >= ASK_TABLE_MIN_BODY_ROWS &&
    bodyRows <= ASK_TABLE_MAX_BODY_ROWS &&
    columns <= ASK_TABLE_MAX_COLUMNS
  );
}

/**
 * Close what a half-streamed reply leaves open so no raw `**`, `###` or `[`
 * reaches the screen: an odd `**`, a bare heading marker on the last line and
 * an unfinished link at the end.
 */
export function closeStreamingAskMarkdown(text: string): string {
  let out = text;
  // Unfinished trailing heading marker ("###" or "### " with nothing after).
  out = out.replace(/(^|\n)#{1,6}\s*$/u, "$1");
  // Unfinished link at the end: "[label", "[label]", "[label](/bud".
  out = out.replace(/\[[^\]\n]*\]?(\([^)\n]*)?$/u, (match) =>
    /^\[\d{1,2}\]$/.test(match) ? match : "",
  );
  const pairs = out.match(/\*\*/g)?.length ?? 0;
  if (pairs % 2 === 1) {
    // A bare opener at the very end has nothing to bold yet: drop it.
    out = /\*\*\s*$/u.test(out)
      ? out.replace(/\*\*\s*$/u, "")
      : `${out.replace(/\s+$/u, "")}**`;
  }
  return out;
}

// ---------------------------------------------------------------------------
// mdast transform (remark plugin). Minimal structural node type so the app
// needs no direct mdast/unist dependency.

export type AskMdNode = {
  type: string;
  value?: string;
  url?: string;
  depth?: number;
  ordered?: boolean | null;
  referenceType?: string;
  children?: AskMdNode[];
  data?: {
    hName?: string;
    hProperties?: Record<string, unknown>;
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

export type AskAnswerTreeOptions = {
  /** Serialized person filter of the open view (`me` / uuid / `all`). */
  person?: string | null;
  /** aria-label for an inline marker, e.g. „Quelle 2: Budget · Plan“. */
  sourceAria?: (n: number, label: string) => string;
};

const text = (value: string): AskMdNode => ({ type: "text", value });

function plainText(node: AskMdNode): string {
  if (typeof node.value === "string") return node.value;
  return (node.children ?? []).map(plainText).join("");
}

function withClass(
  node: AskMdNode,
  className: string,
  extra?: Record<string, unknown>,
) {
  const props = { ...(node.data?.hProperties ?? {}) };
  const prev = Array.isArray(props.className)
    ? (props.className as string[])
    : [];
  node.data = {
    ...(node.data ?? {}),
    hProperties: { ...props, ...extra, className: [...prev, className] },
  };
}

function normalizeInline(nodes: readonly AskMdNode[] | undefined): AskMdNode[] {
  const out: AskMdNode[] = [];
  for (const node of nodes ?? []) {
    switch (node.type) {
      case "text":
      case "break":
        out.push(node);
        break;
      case "strong":
      case "link":
        out.push({ ...node, children: normalizeInline(node.children) });
        break;
      case "emphasis":
      case "delete":
        out.push(...normalizeInline(node.children));
        break;
      case "inlineCode":
        out.push(text(node.value ?? ""));
        break;
      case "linkReference":
        out.push(
          node.referenceType === "full"
            ? text(plainText(node))
            : text(`[${plainText(node)}]`),
        );
        break;
      case "html":
      case "image":
      case "imageReference":
      case "footnoteReference":
        break;
      default:
        if (typeof node.value === "string") out.push(text(node.value));
        else out.push(...normalizeInline(node.children));
    }
  }
  return out;
}

function tableToParagraphs(table: AskMdNode): AskMdNode[] {
  return (table.children ?? []).map((row) => {
    const cells = (row.children ?? []).map((cell) =>
      normalizeInline(cell.children),
    );
    const children: AskMdNode[] = [];
    for (const [index, cell] of cells.entries()) {
      if (index > 0) children.push(text(" · "));
      children.push(...cell);
    }
    return { type: "paragraph", children };
  });
}

function normalizeBlocks(nodes: readonly AskMdNode[] | undefined): AskMdNode[] {
  const out: AskMdNode[] = [];
  for (const node of nodes ?? []) {
    switch (node.type) {
      case "heading":
        // Every #–#### renders as the one small section heading (h3).
        out.push({
          ...node,
          depth: 3,
          children: normalizeInline(node.children),
        });
        break;
      case "paragraph":
        out.push({ ...node, children: normalizeInline(node.children) });
        break;
      case "list":
        out.push({
          ...node,
          children: (node.children ?? []).map((item) => ({
            ...item,
            children: normalizeBlocks(item.children).filter(
              (child) => child.type === "paragraph" || child.type === "list",
            ),
          })),
        });
        break;
      case "blockquote":
        out.push(...normalizeBlocks(node.children));
        break;
      case "code":
        if (node.value?.trim())
          out.push({ type: "paragraph", children: [text(node.value)] });
        break;
      case "table": {
        const rows = node.children ?? [];
        const columns = Math.max(
          0,
          ...rows.map((row) => row.children?.length ?? 0),
        );
        if (isAskTableAllowed(Math.max(0, rows.length - 1), columns)) {
          out.push({
            ...node,
            children: rows.map((row) => ({
              ...row,
              children: (row.children ?? []).map((cell) => ({
                ...cell,
                children: normalizeInline(cell.children),
              })),
            })),
          });
        } else {
          out.push(...tableToParagraphs(node));
        }
        break;
      }
      default:
        // html, thematicBreak, definition, footnoteDefinition, images, …
        break;
    }
  }
  return out;
}

function visitLinks(
  nodes: AskMdNode[],
  registry: AskSourceRegistry,
  person: string | null | undefined,
): AskMdNode[] {
  const out: AskMdNode[] = [];
  for (const node of nodes) {
    if (node.type === "link") {
      const href = sanitizeAskHref(node.url, { person });
      const children = visitLinks(node.children ?? [], registry, person);
      if (!href) {
        out.push(...children);
        continue;
      }
      const n = registry.add(href, plainText(node).trim());
      const link: AskMdNode = { ...node, url: href, children, askN: n };
      withClass(link, "ask-link");
      out.push(link);
      continue;
    }
    if (node.children) {
      out.push({
        ...node,
        children: visitLinks(node.children, registry, person),
      });
    } else {
      out.push(node);
    }
  }
  return out;
}

function markSourceLines(nodes: AskMdNode[]): void {
  for (const node of nodes) {
    if (node.type === "paragraph") {
      const kids = node.children ?? [];
      const shape = kids.map((child) =>
        child.type === "link"
          ? { kind: "link" as const }
          : child.type === "text"
            ? { kind: "text" as const, text: child.value ?? "" }
            : { kind: "other" as const },
      );
      if (isAskSourceLine(shape)) {
        withClass(node, "ask-srcline");
        node.children = kids
          .filter((child) => child.type === "link")
          .map((link) => {
            const badge: AskMdNode = {
              type: "askBadge",
              data: {
                hName: "span",
                hProperties: {
                  className: ["ask-mk", "ask-mk--badge"],
                  ariaHidden: "true",
                },
              },
              children: [text(String(link.askN ?? ""))],
            };
            const next: AskMdNode = {
              ...link,
              children: [
                badge,
                {
                  type: "askLabel",
                  data: {
                    hName: "span",
                    hProperties: { className: ["ask-src__label"] },
                  },
                  children: link.children ?? [],
                },
              ],
            };
            withClass(next, "ask-src");
            return next;
          });
      }
    }
    if (node.children && node.type !== "paragraph")
      markSourceLines(node.children);
  }
}

function numberSpans(value: string): AskMdNode[] {
  return splitAskNumberSpans(value).map((segment) =>
    segment.number
      ? {
          type: "askNum",
          data: { hName: "span", hProperties: { className: ["ask-num"] } },
          children: [text(segment.text)],
        }
      : text(segment.text),
  );
}

function visitText(
  nodes: AskMdNode[],
  registry: AskSourceRegistry,
  options: AskAnswerTreeOptions,
): AskMdNode[] {
  const out: AskMdNode[] = [];
  for (const node of nodes) {
    if (node.type === "link") {
      out.push(node);
      continue;
    }
    if (node.type === "text") {
      const segments = splitAskMarkers(node.value ?? "");
      for (const [index, segment] of segments.entries()) {
        if (segment.kind === "text") {
          let value = segment.text;
          // Unmatched marker removed: don't leave "word ." behind.
          const next = segments[index + 1];
          if (next?.kind === "marker" && !registry.get(next.n))
            value = value.replace(/\s+$/u, "");
          out.push(...numberSpans(value));
          continue;
        }
        const source = registry.get(segment.n);
        if (!source) continue;
        const marker: AskMdNode = {
          type: "link",
          url: source.href,
          children: [text(String(segment.n))],
        };
        withClass(marker, "ask-mk", {
          ariaLabel:
            options.sourceAria?.(segment.n, source.label) ??
            `${segment.n}: ${source.label}`,
        });
        out.push(marker);
      }
      continue;
    }
    if (node.children) {
      out.push({
        ...node,
        children: visitText(node.children, registry, options),
      });
    } else {
      out.push(node);
    }
  }
  return out;
}

function markSectionLabelParagraphs(nodes: AskMdNode[]): void {
  for (const node of nodes) {
    if (node.type === "paragraph") {
      const kids = node.children ?? [];
      if (
        kids.length === 1 &&
        kids[0]?.type === "strong" &&
        (kids[0].children ?? []).every((c) => c.type === "text")
      ) {
        withClass(node, "ask-sec-label");
      }
    }
    if (node.children && node.type !== "paragraph")
      markSectionLabelParagraphs(node.children);
  }
}

function groupSections(nodes: AskMdNode[]): AskMdNode[] {
  const out: AskMdNode[] = [];
  let section: AskMdNode | null = null;
  let leadDone = false;
  for (const node of nodes) {
    if (node.type === "heading") {
      leadDone = true;
      section = {
        type: "askSection",
        data: { hName: "section", hProperties: { className: ["ask-sec"] } },
        children: [node],
      };
      out.push(section);
      continue;
    }
    if (section) {
      section.children?.push(node);
      continue;
    }
    if (!leadDone && node.type === "paragraph") {
      withClass(node, "ask-lead");
      leadDone = true;
    } else {
      leadDone = true;
    }
    out.push(node);
  }
  return out;
}

/** Whole-tree transform: subset, links, source lines, markers, sections. */
export function transformAskAnswerTree(
  root: AskMdNode,
  options: AskAnswerTreeOptions = {},
): AskSourceRegistry {
  const registry = new AskSourceRegistry();
  let children = normalizeBlocks(root.children);
  children = visitLinks(children, registry, options.person);
  markSourceLines(children);
  children = visitText(children, registry, options);
  markSectionLabelParagraphs(children);
  root.children = groupSections(children);
  return registry;
}

/** remark plugin: `[remarkAskAnswer, options]`. */
export function remarkAskAnswer(options: AskAnswerTreeOptions = {}) {
  return (tree: AskMdNode) => {
    transformAskAnswerTree(tree, options);
  };
}

const ASK_ANSWER_COLLAPSE_LINE_THRESHOLD = 8;

/** Strip a lone inline-code wrapper around a numeric-only token. */
export function stripLoneInlineCodeNumbers(markdown: string): string {
  return markdown.replace(/`([^`\n]+)`/gu, (match, inner: string) => {
    const token = inner.trim();
    if (/^[\d\s.,+%€$£\-−+]+$/u.test(token)) return token;
    return match;
  });
}

/** Turn pasted • / · / – bullets into markdown list lines. */
export function normalizeAskAnswerListMarkers(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) => {
      const bullet = /^(\s*)[•·]\s+(.*)$/u.exec(line);
      if (bullet) return `${bullet[1]}- ${bullet[2]}`;
      const dash = /^(\s*)[–—]\s+(?!\*\*)(.*)$/u.exec(line);
      if (dash) return `${dash[1]}- ${dash[2]}`;
      return line;
    })
    .join("\n");
}

/** A line that is only a bold section label: „**Kennzahlen**“ / „**Context:**“. */
const ASK_SECTION_LABEL_LINE_RE = /^\s{0,3}\*\*[^*\n]+\*\*:?\s*$/u;

/**
 * Give a lone bold section label its own paragraph. Without a blank line
 * markdown folds it into the lead („… über Plan. Kennzahlen“) or into the last
 * list item before it.
 */
export function separateAskSectionLabels(markdown: string): string {
  const lines = markdown.split("\n");
  const out: string[] = [];
  let seenText = false;
  for (const [index, line] of lines.entries()) {
    // The first line is the lead (often all bold): never split it off.
    if (!seenText || !ASK_SECTION_LABEL_LINE_RE.test(line)) {
      if (line.trim() !== "") seenText = true;
      out.push(line);
      continue;
    }
    if (out.at(-1)?.trim() !== "") out.push("");
    out.push(line);
    const next = lines[index + 1];
    if (next !== undefined && next.trim() !== "") out.push("");
  }
  return out.join("\n");
}

export function preprocessAskAnswerMarkdown(markdown: string): string {
  return stripLoneInlineCodeNumbers(
    separateAskSectionLabels(normalizeAskAnswerListMarkers(markdown)),
  );
}

/** The answer is long enough to offer „Mehr Infos“ (collapsed by default is off). */
export function askAnswerHasMore(markdown: string): boolean {
  const lines = markdown
    .trim()
    .split(/\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length > ASK_ANSWER_COLLAPSE_LINE_THRESHOLD;
}
