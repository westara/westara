/** Pure help FAQ payload helpers for marketing-web (+ product can reuse). */

import { joinOriginPath, normalizeOrigin } from "./origins-shared";

/**
 * Who should see this FAQ item / resource / link.
 * - `prospect` — public marketing help only (conversion, welcome/plans)
 * - `captain` — signed-in product help only
 * - `both` (default when omitted) — shared how-to
 */
export type HelpAudience = "prospect" | "captain" | "both";

/**
 * Reading depth for taxonomy.
 * - `everyday` (default) — calm how-to most households need
 * - `advanced` — leftover deep dives (item depth; section may be empty)
 */
export type HelpDepth = "everyday" | "advanced";

/**
 * Deployment mode visibility for product help.
 * - `both` (default) — SaaS cloud and sovereign self-host
 * - `saas` — cloud tenants only
 * - `sovereign` — self-host / Start9 only
 */
export type HelpProductMode = "saas" | "sovereign" | "both";

/**
 * Catalog class.
 * - `core` (default) — tenant Help & Learn
 * - `lab` — easter eggs / hobby monitors (excluded from default builds)
 */
export type HelpCatalog = "core" | "lab";

/** Surface that is loading the FAQ library. */
export type HelpSurface = "marketing" | "product";

export type HelpContentLink = {
  label: string;
  href: string;
  external?: boolean;
  audience?: HelpAudience;
};

export type HelpContentItem = {
  id: string;
  question: string;
  answer: string;
  keywords?: string;
  links?: HelpContentLink[];
  audience?: HelpAudience;
  depth?: HelpDepth;
  productMode?: HelpProductMode;
  catalog?: HelpCatalog;
};

export type HelpContentSection = {
  id: string;
  title: string;
  description: string;
  items: HelpContentItem[];
};

export type HelpContentResource = {
  label: string;
  href: string;
  description: string;
  external?: boolean;
  audience?: HelpAudience;
  depth?: HelpDepth;
  productMode?: HelpProductMode;
  catalog?: HelpCatalog;
};

/** Canonical section order for the help library (after taxonomy restructure). */
export const HELP_SECTION_ORDER = [
  "start",
  "privacy",
  "household",
  "contracts",
  "ais",
  "portfolio",
  "accounts",
  "illiquid",
  "calculators",
  "import",
  "prices",
  "ai",
  "mcp",
  "radar",
  "currency",
  "bitcoin",
  "selfhost",
  "advanced",
] as const;

export type HelpSectionId = (typeof HELP_SECTION_ORDER)[number];

export type HelpContentPayload = {
  sections: HelpContentSection[];
  resources: HelpContentResource[];
};

/** In-app billing / plan management (signed-in captains). */
export const PRODUCT_PLANS_USAGE_HREF = "/settings/billing?source=help";

export function isHelpResourceExternal(
  resource: Pick<HelpContentLink, "href" | "external">,
): boolean {
  if (resource.external === true) return true;
  if (resource.external === false) return false;
  return /^https?:\/\//i.test(resource.href);
}

/** True when an entry belongs on the given surface. Omitted audience = both. */
export function matchesHelpAudience(
  audience: HelpAudience | undefined,
  surface: HelpSurface,
): boolean {
  const resolved: HelpAudience = audience ?? "both";
  if (resolved === "both") return true;
  return surface === "marketing"
    ? resolved === "prospect"
    : resolved === "captain";
}

/** Omitted depth = everyday. */
export function resolveHelpDepth(depth: HelpDepth | undefined): HelpDepth {
  return depth ?? "everyday";
}

/** Omitted productMode = both. */
export function resolveHelpProductMode(
  mode: HelpProductMode | undefined,
): HelpProductMode {
  return mode ?? "both";
}

/** Omitted catalog = core. */
export function resolveHelpCatalog(
  catalog: HelpCatalog | undefined,
): HelpCatalog {
  return catalog ?? "core";
}

/** Filter by reading depth. `all` (default) keeps every item. */
export function matchesHelpDepth(
  depth: HelpDepth | undefined,
  filter: HelpDepth | "all" | undefined,
): boolean {
  if (!filter || filter === "all") return true;
  return resolveHelpDepth(depth) === filter;
}

/**
 * Filter by deployment mode. `all` (default) keeps every item.
 * SaaS product help should pass `saas`; sovereign product help `sovereign`.
 */
export function matchesHelpProductMode(
  productMode: HelpProductMode | undefined,
  filter: "saas" | "sovereign" | "all" | undefined,
): boolean {
  if (!filter || filter === "all") return true;
  const resolved = resolveHelpProductMode(productMode);
  if (resolved === "both") return true;
  return resolved === filter;
}

/** Lab catalog is excluded unless `includeLab` is true. */
export function matchesHelpCatalog(
  catalog: HelpCatalog | undefined,
  includeLab: boolean | undefined,
): boolean {
  if (resolveHelpCatalog(catalog) === "lab") {
    return includeLab === true;
  }
  return true;
}

function pathOnly(href: string): string {
  const trimmed = href.trim();
  const q = trimmed.indexOf("?");
  const h = trimmed.indexOf("#");
  let end = trimmed.length;
  if (q >= 0) end = Math.min(end, q);
  if (h >= 0) end = Math.min(end, h);
  return trimmed.slice(0, end) || trimmed;
}

/**
 * Product surface: never send captains to marketing conversion routes.
 * Prospect-tagged links are already filtered; this is a safety net for legacy
 * untagged /welcome · /sign-up · /plans · /login links.
 */
export function adaptHelpLinkForSurface(
  link: HelpContentLink,
  surface: HelpSurface,
): HelpContentLink | null {
  if (!matchesHelpAudience(link.audience, surface)) return null;
  if (surface !== "product") {
    return {
      label: link.label,
      href: link.href,
      external: link.external,
      audience: link.audience,
    };
  }

  const path = pathOnly(link.href);
  if (path === "/login") return null;
  if (path === "/welcome") {
    return {
      label: link.label,
      href: "/bridge",
      external: false,
      audience: link.audience,
    };
  }
  if (path === "/sign-up" || path === "/plans") {
    return {
      label: link.label,
      href: PRODUCT_PLANS_USAGE_HREF,
      external: false,
      audience: link.audience,
    };
  }

  return {
    label: link.label,
    href: link.href,
    external: link.external,
    audience: link.audience,
  };
}

/** Dedupe by href while preserving order (after product rewrites collide). */
export function dedupeHelpLinks(links: HelpContentLink[]): HelpContentLink[] {
  const seen = new Set<string>();
  const out: HelpContentLink[] = [];
  for (const link of links) {
    const key = link.href.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(link);
  }
  return out;
}

export type BuildHelpOptions = {
  /** Default `marketing` for backward compatibility. */
  surface?: HelpSurface;
  /**
   * Reading depth filter. Default `all`.
   * Product Help loads all depths (no UI depth toggle); marketing also uses `all`.
   * Depth remains metadata on items for optional tooling, not captain chrome.
   */
  depth?: HelpDepth | "all";
  /**
   * Deployment mode filter. Default `all` (marketing / tests).
   * Product Help passes `saas` or `sovereign` from runtime.
   */
  productMode?: "saas" | "sovereign" | "all";
  /** Include lab/easter-egg catalog. Default false. */
  includeLab?: boolean;
};

function itemPassesHelpFilters(
  item: Pick<HelpContentItem, "audience" | "depth" | "productMode" | "catalog">,
  options: {
    surface: HelpSurface;
    depthFilter: HelpDepth | "all";
    productModeFilter: "saas" | "sovereign" | "all";
    includeLab: boolean;
  },
): boolean {
  return (
    matchesHelpAudience(item.audience, options.surface) &&
    matchesHelpDepth(item.depth, options.depthFilter) &&
    matchesHelpProductMode(item.productMode, options.productModeFilter) &&
    matchesHelpCatalog(item.catalog, options.includeLab)
  );
}

export function buildHelpFaqSections(
  payload: HelpContentPayload,
  options?: BuildHelpOptions,
): HelpContentSection[] {
  const surface = options?.surface ?? "marketing";
  const depthFilter = options?.depth ?? "all";
  const productModeFilter = options?.productMode ?? "all";
  const includeLab = options?.includeLab === true;
  const rank = new Map(
    HELP_SECTION_ORDER.map((id, index) => [id, index] as const),
  );
  const filterOpts = {
    surface,
    depthFilter,
    productModeFilter,
    includeLab,
  };

  const sections = payload.sections
    .map((section) => ({
      id: section.id,
      title: section.title,
      description: section.description,
      items: section.items
        .filter((item) => itemPassesHelpFilters(item, filterOpts))
        .map((item) => {
          const links = dedupeHelpLinks(
            (item.links ?? [])
              .map((link) => adaptHelpLinkForSurface(link, surface))
              .filter((link): link is HelpContentLink => link !== null),
          );
          return {
            id: item.id,
            question: item.question,
            answer: item.answer,
            keywords: item.keywords || undefined,
            audience: item.audience,
            depth: resolveHelpDepth(item.depth),
            productMode: resolveHelpProductMode(item.productMode),
            catalog: resolveHelpCatalog(item.catalog),
            links: links.length > 0 ? links : undefined,
          };
        }),
    }))
    .filter((section) => section.items.length > 0);

  return sections.sort(
    (a, b) =>
      (rank.get(a.id as HelpSectionId) ?? 100) -
      (rank.get(b.id as HelpSectionId) ?? 100),
  );
}

export function buildHelpResources(
  payload: HelpContentPayload,
  options?: BuildHelpOptions,
): HelpContentResource[] {
  const surface = options?.surface ?? "marketing";
  const depthFilter = options?.depth ?? "all";
  const productModeFilter = options?.productMode ?? "all";
  const includeLab = options?.includeLab === true;
  return (payload.resources ?? [])
    .filter((resource) =>
      itemPassesHelpFilters(resource, {
        surface,
        depthFilter,
        productModeFilter,
        includeLab,
      }),
    )
    .map((resource) => {
      let next = resource;
      if (surface === "product") {
        const path = pathOnly(resource.href);
        if (path === "/welcome") {
          next = { ...resource, href: "/bridge" };
        } else if (path === "/plans" || path === "/sign-up") {
          next = { ...resource, href: PRODUCT_PLANS_USAGE_HREF };
        }
      }
      return {
        ...next,
        depth: resolveHelpDepth(next.depth),
        productMode: resolveHelpProductMode(next.productMode),
        catalog: resolveHelpCatalog(next.catalog),
      };
    })
    .filter((resource) => {
      if (surface !== "product") return true;
      return pathOnly(resource.href) !== "/login";
    });
}

export function normalizeHelpQuery(value: string): string {
  return value.trim().toLowerCase();
}

/** Inline `**bold**` segments for FAQ answers (no full markdown). */
export type HelpInlineSegment =
  | { type: "text"; value: string }
  | { type: "bold"; value: string };

export function splitHelpInlineBold(text: string): HelpInlineSegment[] {
  if (!text) return [];
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter((p) => p.length > 0);
  return parts.map((part) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
      return { type: "bold" as const, value: part.slice(2, -2) };
    }
    return { type: "text" as const, value: part };
  });
}

/**
 * Structural blocks for FAQ answers — lead paragraphs, section headings, lists.
 * Content uses `•` / `-` bullets, `1)` / `1.` numbered lines, and a line that is
 * only `**Heading**` as a section title (often single `\n` inside a chunk).
 */
export type HelpAnswerBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "table"; rows: Array<{ action: string; credits: string }> };

const HELP_TABLE_LINE = /^\|\s*(.+?)\s*\|\s*(.+?)\s*\|$/;

const HELP_UL_LINE = /^\s*[•\-*]\s+(.*)$/;
const HELP_OL_LINE = /^\s*\d+[.)]\s+(.*)$/;
/** A whole paragraph that is only **Heading** becomes a section title. */
const HELP_HEADING_ONLY = /^\*\*([^*]+)\*\*$/;

function matchHelpListLine(
  line: string,
): { kind: "ul" | "ol"; text: string } | null {
  const ul = line.match(HELP_UL_LINE);
  if (ul?.[1] !== undefined) return { kind: "ul", text: ul[1] };
  const ol = line.match(HELP_OL_LINE);
  if (ol?.[1] !== undefined) return { kind: "ol", text: ol[1] };
  return null;
}

/** Parse one blank-line-separated chunk into paragraphs and lists. */
function parseHelpAnswerChunk(chunk: string): HelpAnswerBlock[] {
  const lines = chunk.split("\n");
  const out: HelpAnswerBlock[] = [];
  let paraLines: string[] = [];
  let list: { kind: "ul" | "ol"; items: string[] } | null = null;
  let table: Array<{ action: string; credits: string }> | null = null;

  const flushPara = () => {
    if (paraLines.length === 0) return;
    const text = paraLines.join(" ").replace(/\s+/g, " ").trim();
    paraLines = [];
    if (!text) return;
    const heading = text.match(HELP_HEADING_ONLY);
    const headingText = heading?.[1]?.trim();
    if (headingText) {
      out.push({ type: "heading", text: headingText });
      return;
    }
    out.push({ type: "paragraph", text });
  };

  const flushList = () => {
    if (!list || list.items.length === 0) {
      list = null;
      return;
    }
    out.push({ type: list.kind, items: list.items });
    list = null;
  };

  const flushTable = () => {
    if (!table || table.length === 0) {
      table = null;
      return;
    }
    out.push({ type: "table", rows: table });
    table = null;
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line.trim() === "") {
      flushPara();
      flushList();
      flushTable();
      continue;
    }
    const tableHit = line.trim().match(HELP_TABLE_LINE);
    if (tableHit?.[1] !== undefined && tableHit[2] !== undefined) {
      flushPara();
      flushList();
      table = table ?? [];
      table.push({ action: tableHit[1].trim(), credits: tableHit[2].trim() });
      continue;
    }
    flushTable();
    const listHit = matchHelpListLine(line);
    if (listHit) {
      flushPara();
      if (!list || list.kind !== listHit.kind) {
        flushList();
        list = { kind: listHit.kind, items: [] };
      }
      list.items.push(listHit.text.trim());
      continue;
    }
    flushList();
    paraLines.push(line.trim());
  }
  flushPara();
  flushList();
  flushTable();
  return out;
}

/**
 * Turn a FAQ answer string into renderable blocks (paragraphs, ul, ol).
 * Blank lines separate major chunks; list items may use single newlines.
 */
export function parseHelpAnswerBlocks(answer: string): HelpAnswerBlock[] {
  const trimmed = answer.trim();
  if (!trimmed) return [];
  const chunks = trimmed.split(/\n\n+/);
  const blocks: HelpAnswerBlock[] = [];
  for (const chunk of chunks) {
    if (!chunk.trim()) continue;
    blocks.push(...parseHelpAnswerChunk(chunk));
  }
  return blocks;
}

/** Word count for reading-time estimates (ignores empty tokens). */
export function countHelpWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

/**
 * Dense product help (lists, UI labels, finance terms) reads slower than novels.
 * ~100 wpm + ceil so mid-length guides become 2–3 min instead of stuck at “1 min”.
 */
export const HELP_READ_WPM = 100;

/** Below this, show a “quick read” label instead of a dubious 1-minute stamp. */
export const HELP_READ_QUICK_WORD_MAX = 50;

export type HelpReadingEstimate =
  | { kind: "quick" }
  | { kind: "minutes"; minutes: number };

/**
 * Estimate guide reading effort for Help & Learn meta chrome.
 * Prefer this over raw WPM round — short FAQ answers all collapsed to “1 min”.
 */
export function estimateHelpReading(answer: string): HelpReadingEstimate {
  const words = countHelpWords(answer);
  if (words === 0 || words <= HELP_READ_QUICK_WORD_MAX) {
    return { kind: "quick" };
  }
  const minutes = Math.min(12, Math.ceil(words / HELP_READ_WPM));
  return { kind: "minutes", minutes: Math.max(1, minutes) };
}

const HELP_EXCERPT_MAX = 88;

/** First paragraph, no markdown — one line for topic / search lists. */
export function helpGuideExcerpt(
  answer: string,
  maxChars = HELP_EXCERPT_MAX,
): string {
  const blocks = parseHelpAnswerBlocks(answer);
  const firstParagraph = blocks.find((block) => block.type === "paragraph");
  const firstHeading = blocks.find((block) => block.type === "heading");
  const raw =
    firstParagraph && firstParagraph.type === "paragraph"
      ? firstParagraph.text
      : firstHeading && firstHeading.type === "heading"
        ? firstHeading.text
        : answer.replace(/\s+/g, " ").trim();
  const text = raw.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  if (!text || maxChars < 8) return "";
  if (text.length <= maxChars) return text;
  const slice = text.slice(0, maxChars);
  const space = slice.lastIndexOf(" ");
  const cut = space >= 48 ? slice.slice(0, space) : slice;
  return `${cut.trimEnd()}…`;
}

export { matchesHelpFaq, scoreHelpFaqMatch } from "./help-search-rank-shared";

/** FAQ item id from `/help?item=` (relative or absolute). */
export function helpItemIdFromHref(href: string): string | null {
  const trimmed = href.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed, "https://help.local");
    const item = url.searchParams.get("item")?.trim();
    return item || null;
  } catch {
    return null;
  }
}

/** Linked Help items first, then the rest of the same topic. */
export function collectRelatedHelpItemIds(input: {
  currentId: string;
  links?: ReadonlyArray<{ href: string }>;
  sectionItemIds: readonly string[];
  knownIds: ReadonlySet<string>;
  limit?: number;
}): string[] {
  const limit = input.limit ?? 4;
  const seen = new Set<string>([input.currentId]);
  const out: string[] = [];
  const push = (id: string) => {
    if (out.length >= limit) return;
    if (!id || seen.has(id) || !input.knownIds.has(id)) return;
    seen.add(id);
    out.push(id);
  };
  for (const link of input.links ?? []) {
    const id = helpItemIdFromHref(link.href);
    if (id) push(id);
  }
  for (const id of input.sectionItemIds) push(id);
  return out;
}

/**
 * Resolve FAQ/resource hrefs when rendering on marketing-web.
 * App routes → product origin; public marketing paths stay on marketing origin.
 */
export function resolvePublicHelpHref(
  href: string,
  origins: { productOrigin: string; marketingOrigin: string },
): string {
  const trimmed = href.trim();
  if (
    !trimmed ||
    trimmed.startsWith("mailto:") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("#")
  ) {
    return trimmed;
  }

  const qIndex = trimmed.indexOf("?");
  const hIndex = trimmed.indexOf("#");
  let pathOnlyHref = trimmed;
  let suffix = "";
  if (qIndex >= 0) {
    pathOnlyHref = trimmed.slice(0, qIndex);
    suffix = trimmed.slice(qIndex);
  } else if (hIndex >= 0) {
    pathOnlyHref = trimmed.slice(0, hIndex);
    suffix = trimmed.slice(hIndex);
  }

  const marketingOrigin = normalizeOrigin(origins.marketingOrigin);
  const productOrigin = normalizeOrigin(origins.productOrigin);

  if (pathOnlyHref === "/welcome" || pathOnlyHref === "/") {
    return `${joinOriginPath(marketingOrigin, "/")}${suffix}`;
  }
  if (pathOnlyHref === "/plans" || pathOnlyHref.startsWith("/plans/")) {
    return `${joinOriginPath(marketingOrigin, pathOnlyHref)}${suffix}`;
  }
  if (pathOnlyHref === "/help" || pathOnlyHref.startsWith("/help/")) {
    return `${joinOriginPath(marketingOrigin, pathOnlyHref)}${suffix}`;
  }
  if (
    pathOnlyHref === "/privacy" ||
    pathOnlyHref === "/imprint" ||
    pathOnlyHref === "/terms"
  ) {
    return `${joinOriginPath(marketingOrigin, pathOnlyHref)}${suffix}`;
  }

  return `${joinOriginPath(productOrigin, pathOnlyHref)}${suffix}`;
}

/** Canonical product-grammar guide — prepended when copying a topic or the library. */
export const HELP_PRODUCT_GRAMMAR_ITEM_ID = "start-product-grammar";

/** How to paste Help into ChatGPT / Claude / a custom GPT. */
export const HELP_OWN_CHAT_ITEM_ID = "start-help-own-chat";

export type HelpMarkdownGuide = Pick<
  HelpContentItem,
  "id" | "question" | "answer" | "links"
>;

export type HelpMarkdownSection = {
  id: string;
  title: string;
  description: string;
  items: HelpMarkdownGuide[];
};

/** Turn a FAQ answer into Markdown (paragraphs, lists, existing **bold**). */
export function helpAnswerToMarkdown(answer: string): string {
  const blocks = parseHelpAnswerBlocks(answer);
  const parts: string[] = [];
  for (const block of blocks) {
    if (block.type === "heading") {
      parts.push(`## ${block.text.trim()}`);
      continue;
    }
    if (block.type === "paragraph") {
      parts.push(block.text.trim());
      continue;
    }
    if (block.type === "ul") {
      parts.push(block.items.map((item) => `- ${item.trim()}`).join("\n"));
      continue;
    }
    if (block.type === "table") {
      parts.push(
        [
          "| | |",
          "| --- | --- |",
          ...block.rows.map(
            (row) => `| ${row.action.trim()} | ${row.credits.trim()} |`,
          ),
        ].join("\n"),
      );
      continue;
    }
    parts.push(
      block.items
        .map((item, index) => `${index + 1}. ${item.trim()}`)
        .join("\n"),
    );
  }
  return parts.filter(Boolean).join("\n\n").trim();
}

function helpLinksToMarkdown(
  links: HelpContentLink[] | undefined,
): string | null {
  if (!links?.length) return null;
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const link of links) {
    const href = link.href.trim();
    const label = link.label.trim();
    if (!href || !label) continue;
    const key = `${label}\0${href}`;
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(`- [${label}](${href})`);
  }
  return lines.length > 0 ? lines.join("\n") : null;
}

function headingHashes(level: 1 | 2 | 3): string {
  return "#".repeat(level);
}

/**
 * One Help guide as Markdown for an external AI chat.
 * Omits keywords, audience, and depth.
 */
export function helpGuideToMarkdown(input: {
  item: HelpMarkdownGuide;
  collectionTitle?: string;
  collectionLabel?: string;
  sourcePath?: string;
  headingLevel?: 1 | 2 | 3;
  relatedHeading?: string;
}): string {
  const level = input.headingLevel ?? 1;
  const source = input.sourcePath?.trim() || `/help?item=${input.item.id}`;
  const relatedHeading = input.relatedHeading?.trim() || "Related";
  const lines: string[] = [
    `${headingHashes(level)} ${input.item.question.trim()}`,
  ];
  if (input.collectionTitle?.trim()) {
    const collectionLabel = input.collectionLabel?.trim() || "Collection";
    lines.push(`${collectionLabel}: ${input.collectionTitle.trim()}`);
  }
  lines.push(`Source: ${source}`, "", helpAnswerToMarkdown(input.item.answer));
  const related = helpLinksToMarkdown(input.item.links);
  if (related) {
    lines.push("", relatedHeading, related);
  }
  return `${lines.join("\n").trim()}\n`;
}

/**
 * One on-screen guide for the clipboard. Prepends product grammar (once)
 * unless the guide *is* the grammar article.
 */
export function helpArticleCopyMarkdown(input: {
  item: HelpMarkdownGuide;
  collectionTitle?: string;
  collectionLabel?: string;
  grammar?: HelpMarkdownGuide | null;
  preamble?: string;
  relatedHeading?: string;
}): string {
  const parts: string[] = [];
  const preamble = input.preamble?.trim();
  if (preamble) parts.push(preamble);
  const grammar = input.grammar ?? null;
  if (grammar && grammar.id !== input.item.id) {
    parts.push(
      helpGuideToMarkdown({
        item: grammar,
        headingLevel: 1,
        relatedHeading: input.relatedHeading,
      }).trimEnd(),
    );
  }
  parts.push(
    helpGuideToMarkdown({
      item: input.item,
      collectionTitle: input.collectionTitle,
      collectionLabel: input.collectionLabel,
      relatedHeading: input.relatedHeading,
    }).trimEnd(),
  );
  return `${parts.join("\n\n").trim()}\n`;
}

export function findHelpItemById(
  sections: readonly HelpMarkdownSection[],
  id: string,
): { item: HelpMarkdownGuide; section: HelpMarkdownSection } | null {
  for (const section of sections) {
    const item = section.items.find((entry) => entry.id === id);
    if (item) return { item, section };
  }
  return null;
}

/**
 * One collection as Markdown. When `grammar` is set and is not already in the
 * collection, it is inserted after the topic title so the model gets names/rules.
 */
export function helpTopicToMarkdown(input: {
  section: HelpMarkdownSection;
  grammar?: HelpMarkdownGuide | null;
  preamble?: string;
  relatedHeading?: string;
  collectionLabel?: string;
}): string {
  const parts: string[] = [];
  const preamble = input.preamble?.trim();
  if (preamble) parts.push(preamble);
  parts.push(`# ${input.section.title.trim()}`);
  if (input.section.description.trim()) {
    parts.push(input.section.description.trim());
  }
  const grammar = input.grammar ?? null;
  const grammarInSection = Boolean(
    grammar && input.section.items.some((item) => item.id === grammar.id),
  );
  if (grammar && !grammarInSection) {
    parts.push(
      helpGuideToMarkdown({
        item: grammar,
        headingLevel: 2,
        relatedHeading: input.relatedHeading,
      }).trimEnd(),
    );
  }
  for (const item of input.section.items) {
    parts.push(
      helpGuideToMarkdown({
        item,
        collectionTitle: input.section.title,
        collectionLabel: input.collectionLabel,
        headingLevel: 2,
        relatedHeading: input.relatedHeading,
      }).trimEnd(),
    );
  }
  return `${parts.join("\n\n").trim()}\n`;
}

/**
 * Full Help library as Markdown. Product grammar is written once at the top
 * (after an optional preamble), then omitted from Getting started.
 */
export function helpLibraryToMarkdown(input: {
  sections: readonly HelpMarkdownSection[];
  grammar?: HelpMarkdownGuide | null;
  preamble?: string;
  relatedHeading?: string;
  collectionLabel?: string;
}): string {
  const parts: string[] = [];
  const preamble = input.preamble?.trim();
  if (preamble) parts.push(preamble);
  const grammar =
    input.grammar ??
    findHelpItemById(input.sections, HELP_PRODUCT_GRAMMAR_ITEM_ID)?.item ??
    null;
  if (grammar) {
    parts.push(
      helpGuideToMarkdown({
        item: grammar,
        headingLevel: 1,
        relatedHeading: input.relatedHeading,
      }).trimEnd(),
    );
  }
  const skipId = grammar?.id ?? "";
  for (const section of input.sections) {
    parts.push(`# ${section.title.trim()}`);
    if (section.description.trim()) {
      parts.push(section.description.trim());
    }
    for (const item of section.items) {
      if (item.id === skipId) continue;
      parts.push(
        helpGuideToMarkdown({
          item,
          collectionTitle: section.title,
          collectionLabel: input.collectionLabel,
          headingLevel: 2,
          relatedHeading: input.relatedHeading,
        }).trimEnd(),
      );
    }
  }
  return `${parts.join("\n\n").trim()}\n`;
}
