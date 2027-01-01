/**
 * Legal L-48: mask Art. 9-adjacent category names in Ask payloads sent to xAI.
 * UI keeps real labels; only model-bound JSON is masked.
 */

import type { ExplainKpiToolInput } from "@/lib/captain/ai/ai-tools-shared";
import {
  ART9_BUILT_IN_CATEGORIES,
  isArt9ExcludedCategory,
  matchesArt9CustomLabel,
} from "@/lib/captain/ai/art9-exclusions-shared";
import { categorySearchSynonyms } from "@/lib/captain/budget/budget-category-picker-shared";
import {
  BUDGET_CATEGORY_SLUGS,
  budgetCategoryMessageKey,
} from "@/lib/captain/budget/budget-category-slugs";
import {
  CONTRACTS_ASK_PAYLOAD_MAX_JSON_CHARS,
  shrinkContractsAskPayloadJson,
} from "@/lib/captain/contracts/contracts-ask-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";
import daAi from "@/lib/i18n/namespace-snippets/ai-read-tools-da.json";
import deAi from "@/lib/i18n/namespace-snippets/ai-read-tools-de.json";
import elAi from "@/lib/i18n/namespace-snippets/ai-read-tools-el.json";
import enAi from "@/lib/i18n/namespace-snippets/ai-read-tools-en.json";
import esAi from "@/lib/i18n/namespace-snippets/ai-read-tools-es.json";
import frAi from "@/lib/i18n/namespace-snippets/ai-read-tools-fr.json";
import itAi from "@/lib/i18n/namespace-snippets/ai-read-tools-it.json";
import nlAi from "@/lib/i18n/namespace-snippets/ai-read-tools-nl.json";
import plAi from "@/lib/i18n/namespace-snippets/ai-read-tools-pl.json";
import ptAi from "@/lib/i18n/namespace-snippets/ai-read-tools-pt.json";
import ruAi from "@/lib/i18n/namespace-snippets/ai-read-tools-ru.json";
import daFleet from "@/lib/i18n/namespace-snippets/budget-fleet-logbook-da.json";
import deFleet from "@/lib/i18n/namespace-snippets/budget-fleet-logbook-de.json";
import elFleet from "@/lib/i18n/namespace-snippets/budget-fleet-logbook-el.json";
import enFleet from "@/lib/i18n/namespace-snippets/budget-fleet-logbook-en.json";
import esFleet from "@/lib/i18n/namespace-snippets/budget-fleet-logbook-es.json";
import frFleet from "@/lib/i18n/namespace-snippets/budget-fleet-logbook-fr.json";
import itFleet from "@/lib/i18n/namespace-snippets/budget-fleet-logbook-it.json";
import nlFleet from "@/lib/i18n/namespace-snippets/budget-fleet-logbook-nl.json";
import plFleet from "@/lib/i18n/namespace-snippets/budget-fleet-logbook-pl.json";
import ptFleet from "@/lib/i18n/namespace-snippets/budget-fleet-logbook-pt.json";
import ruFleet from "@/lib/i18n/namespace-snippets/budget-fleet-logbook-ru.json";

type CategoryBag = Record<string, string>;

const BUDGET_CATEGORIES_BY_LOCALE: Record<CaptainLocale, CategoryBag> = {
  en: enFleet.budget.categories as CategoryBag,
  de: deFleet.budget.categories as CategoryBag,
  es: esFleet.budget.categories as CategoryBag,
  fr: frFleet.budget.categories as CategoryBag,
  it: itFleet.budget.categories as CategoryBag,
  pt: ptFleet.budget.categories as CategoryBag,
  nl: nlFleet.budget.categories as CategoryBag,
  da: daFleet.budget.categories as CategoryBag,
  pl: plFleet.budget.categories as CategoryBag,
  el: elFleet.budget.categories as CategoryBag,
  ru: ruFleet.budget.categories as CategoryBag,
};

const PROTECTED_CATEGORY_BY_LOCALE: Record<CaptainLocale, string> = {
  en: enAi.aiReadTools.protectedCategory,
  de: deAi.aiReadTools.protectedCategory,
  es: esAi.aiReadTools.protectedCategory,
  fr: frAi.aiReadTools.protectedCategory,
  it: itAi.aiReadTools.protectedCategory,
  pt: ptAi.aiReadTools.protectedCategory,
  nl: nlAi.aiReadTools.protectedCategory,
  da: daAi.aiReadTools.protectedCategory,
  pl: plAi.aiReadTools.protectedCategory,
  el: elAi.aiReadTools.protectedCategory,
  ru: ruAi.aiReadTools.protectedCategory,
};

export type AskArt9ModelMaskContext = {
  locale: CaptainLocale;
  /** Latest user message for this turn (whole-word category naming). */
  latestUserMessage: string;
  /** Explain KPI context when this is the first Explain-backed turn. */
  explainContext?: ExplainKpiToolInput | null;
};

export type AskArt9ModelMaskState = {
  readonly indexByToken: Map<string, number>;
};

export function createAskArt9ModelMaskState(): AskArt9ModelMaskState {
  return { indexByToken: new Map() };
}

const SENSITIVE_FIELD_KEYS = new Set([
  "payee",
  "counterparty",
  "label",
  "title",
  "name",
  "line",
  "note",
  "detail",
]);

const FREE_TEXT_MASK_KEYS = new Set(["title", "line", "note", "detail"]);

export function protectedCategoryLabel(locale: CaptainLocale): string {
  return PROTECTED_CATEGORY_BY_LOCALE[locale];
}

export function budgetCategoryDisplayLabel(
  category: string,
  locale: CaptainLocale,
): string {
  const slug = budgetCategoryMessageKey(category);
  if (!slug) return category.trim();
  const bag = BUDGET_CATEGORIES_BY_LOCALE[locale];
  return bag[slug] ?? category.trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Case-insensitive whole-word match (Unicode letters / numbers). */
function userMessageNamesToken(message: string, token: string): boolean {
  const needle = token.trim();
  const haystack = message.trim();
  if (!needle || !haystack) return false;
  const re = new RegExp(
    `(^|[^\\p{L}\\p{M}\\p{N}_])${escapeRegExp(needle)}([^\\p{L}\\p{M}\\p{N}_]|$)`,
    "iu",
  );
  return re.test(haystack);
}

function categoryRevealStems(
  category: string,
  locale: CaptainLocale,
): string[] {
  const stems = new Set<string>();
  const localized = budgetCategoryDisplayLabel(category, locale);
  for (const segment of [category, localized]) {
    const trimmed = segment.trim();
    if (!trimmed) continue;
    stems.add(trimmed);
    for (const part of trimmed.split(/[&/]/)) {
      const word = part.trim();
      if (word.length >= 4) stems.add(word);
      const first = word.split(/\s+/)[0]?.trim();
      if (first && first.length >= 4) stems.add(first);
    }
  }
  // Words people use for it, whatever the label says today ("Gesundheit").
  for (const word of categorySearchSynonyms(category)) stems.add(word);
  return [...stems];
}

export function userMessageNamesCategory(
  message: string,
  category: string,
  locale: CaptainLocale,
): boolean {
  for (const needle of categoryRevealStems(category, locale)) {
    if (userMessageNamesToken(message, needle)) return true;
  }
  return false;
}

export function userMessageNamesPayee(message: string, payee: string): boolean {
  return userMessageNamesToken(message, payee);
}

export function isArt9CategoryRevealedToModel(
  category: string,
  ctx: AskArt9ModelMaskContext,
): boolean {
  if (!isArt9ExcludedCategory(category)) return true;
  if (
    ctx.explainContext?.topic === "category-gravity" &&
    ctx.explainContext.category === category
  ) {
    return true;
  }
  return userMessageNamesCategory(ctx.latestUserMessage, category, ctx.locale);
}

export function isArt9PayeeRevealedToModel(
  payee: string,
  ctx: AskArt9ModelMaskContext,
): boolean {
  if (!matchesArt9CustomLabel(payee)) return true;
  return userMessageNamesPayee(ctx.latestUserMessage, payee);
}

function maskTokenKey(kind: "category" | "payee", raw: string): string {
  if (kind === "category") {
    const canonical = resolveArt9CanonicalCategoryToken(raw) ?? raw.trim();
    return `${kind}:${canonical}`;
  }
  return `${kind}:${raw.trim()}`;
}

function maskedPlaceholderLabel(
  tokenKey: string,
  ctx: AskArt9ModelMaskContext,
  state: AskArt9ModelMaskState,
): string {
  let index = state.indexByToken.get(tokenKey);
  if (index == null) {
    index = state.indexByToken.size + 1;
    state.indexByToken.set(tokenKey, index);
  }
  return `${protectedCategoryLabel(ctx.locale)} ${index}`;
}

function maskedCategoryLabel(
  category: string,
  ctx: AskArt9ModelMaskContext,
  state: AskArt9ModelMaskState,
): string {
  return maskedPlaceholderLabel(maskTokenKey("category", category), ctx, state);
}

function maskedPayeeLabel(
  payee: string,
  ctx: AskArt9ModelMaskContext,
  state: AskArt9ModelMaskState,
): string {
  return maskedPlaceholderLabel(maskTokenKey("payee", payee), ctx, state);
}

function maskSensitivePayeeValue(
  payee: string,
  ctx: AskArt9ModelMaskContext,
  state: AskArt9ModelMaskState,
): string {
  if (!matchesArt9CustomLabel(payee)) return payee;
  if (isArt9PayeeRevealedToModel(payee, ctx)) return payee;
  return maskedPayeeLabel(payee, ctx, state);
}

export function maskArt9SensitiveSubstringsInText(
  text: string,
  ctx: AskArt9ModelMaskContext,
  state: AskArt9ModelMaskState,
): string {
  let out = text;
  for (const canonical of ART9_BUILT_IN_CATEGORIES) {
    if (!isArt9ExcludedCategory(canonical)) continue;
    if (isArt9CategoryRevealedToModel(canonical, ctx)) continue;
    const needles = new Set<string>([
      canonical,
      budgetCategoryDisplayLabel(canonical, ctx.locale),
    ]);
    const masked = maskedCategoryLabel(canonical, ctx, state);
    for (const needle of needles) {
      if (!needle.trim()) continue;
      const re = new RegExp(
        `(^|[^\\p{L}\\p{M}\\p{N}_])(${escapeRegExp(needle)})([^\\p{L}\\p{M}\\p{N}_]|$)`,
        "giu",
      );
      out = out.replace(re, `$1${masked}$3`);
    }
  }
  return out;
}

function pastedCsvCellIsNumericOrDate(cell: string): boolean {
  const t = cell.trim();
  if (!t) return true;
  if (/^[\d\s.,€$+-]+$/u.test(t)) return true;
  if (/^\d{4}-\d{2}-\d{2}$/u.test(t)) return true;
  if (/^\d{1,2}[./]\d{1,2}[./]\d{2,4}$/u.test(t)) return true;
  return false;
}

function pastedCsvDelimiter(line: string): string {
  if (line.includes(";")) return ";";
  if (line.includes("\t")) return "\t";
  return ",";
}

/** Quote-aware CSV/TSV split so `"Weber, Dr. med."` stays one cell. */
export function splitPastedCsvCells(line: string, delim: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch == null) continue;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes && ch === delim) {
      cells.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  cells.push(cur);
  return cells;
}

function joinPastedCsvCells(cells: readonly string[], delim: string): string {
  return cells
    .map((cell) => {
      if (
        cell.includes(delim) ||
        cell.includes('"') ||
        cell.includes("\n") ||
        cell.includes("\r")
      ) {
        return `"${cell.replace(/"/g, '""')}"`;
      }
      return cell;
    })
    .join(delim);
}

/**
 * Mask Art. 9 categories and matcher-hit payees in user-pasted CSV (L-49).
 * On a line with an Art. 9 category cell, other text cells are masked too
 * (same rule as structured Ask rows: payee next to Health & Medical).
 */
export function maskArt9HitsInPastedCsvText(
  text: string,
  ctx: AskArt9ModelMaskContext,
  state: AskArt9ModelMaskState,
): string {
  if (!text.trim()) return text;
  const cellMasked = text
    .split(/(\r?\n)/u)
    .map((part) => {
      if (part === "\n" || part === "\r\n") return part;
      const hasDelim =
        part.includes(";") || part.includes("\t") || part.includes(",");
      if (!hasDelim) {
        const trimmed = part.trim();
        if (trimmed && matchesArt9CustomLabel(trimmed)) {
          return maskSensitivePayeeValue(trimmed, ctx, state);
        }
        return part;
      }
      const delim = pastedCsvDelimiter(part);
      const cells = splitPastedCsvCells(part, delim);
      const hasArt9CategoryCell = cells.some((cell) => {
        const t = cell.trim();
        return t.length > 0 && isArt9ExcludedCategory(t);
      });
      return joinPastedCsvCells(
        cells.map((cell) => {
          const trimmed = cell.trim();
          if (!trimmed) return cell;
          if (isArt9ExcludedCategory(trimmed)) {
            if (isArt9CategoryRevealedToModel(trimmed, ctx)) return cell;
            return maskCategoryValue(trimmed, ctx, state);
          }
          if (matchesArt9CustomLabel(trimmed)) {
            return maskSensitivePayeeValue(trimmed, ctx, state);
          }
          if (hasArt9CategoryCell && !pastedCsvCellIsNumericOrDate(trimmed)) {
            return maskedPayeeLabel(trimmed, ctx, state);
          }
          return cell;
        }),
        delim,
      );
    })
    .join("");
  // Catch category names still embedded in free-text cells.
  return maskArt9SensitiveSubstringsInText(cellMasked, ctx, state);
}

function maskCategoryValue(
  category: string,
  ctx: AskArt9ModelMaskContext,
  state: AskArt9ModelMaskState,
): string {
  if (isArt9CategoryRevealedToModel(category, ctx)) return category;
  return maskedCategoryLabel(category, ctx, state);
}

function maskCategoryLabelField(
  categoryKey: string | undefined,
  label: string,
  ctx: AskArt9ModelMaskContext,
  state: AskArt9ModelMaskState,
): string {
  const key =
    categoryKey?.trim() ||
    resolveArt9CanonicalCategoryToken(label) ||
    label.trim();
  if (!key || !isArt9ExcludedCategory(key)) return label;
  if (isArt9CategoryRevealedToModel(key, ctx)) return label;
  return maskedCategoryLabel(key, ctx, state);
}

function resolveArt9CanonicalCategoryToken(token: string): string | null {
  const trimmed = token.trim();
  if (!trimmed) return null;
  // Resolve slug before the Art. 9 early return so localized labels
  // ("Gesundheit & Medizin") share the same mask N as the canonical.
  for (const [canonical, slug] of Object.entries(BUDGET_CATEGORY_SLUGS)) {
    if (!isArt9ExcludedCategory(canonical)) continue;
    if (canonical === trimmed) return canonical;
    for (const locale of CAPTAIN_LOCALES) {
      if (BUDGET_CATEGORIES_BY_LOCALE[locale][slug] === trimmed) {
        return canonical;
      }
    }
  }
  if (isArt9ExcludedCategory(trimmed)) return trimmed;
  return null;
}

function maskCitationId(
  kind: string,
  id: string,
  ctx: AskArt9ModelMaskContext,
  state: AskArt9ModelMaskState,
): string {
  if (kind !== "category" && kind !== "driver") return id;
  const canonical = resolveArt9CanonicalCategoryToken(id);
  if (!canonical) return id;
  if (isArt9CategoryRevealedToModel(canonical, ctx)) return id;
  return maskedCategoryLabel(canonical, ctx, state);
}

function maskNode(
  value: unknown,
  ctx: AskArt9ModelMaskContext,
  state: AskArt9ModelMaskState,
  parentKey?: string,
  parent?: Record<string, unknown>,
): unknown {
  if (value == null || typeof value !== "object") {
    if (
      typeof value === "string" &&
      parentKey &&
      SENSITIVE_FIELD_KEYS.has(parentKey)
    ) {
      if (parentKey && FREE_TEXT_MASK_KEYS.has(parentKey)) {
        return maskArt9SensitiveSubstringsInText(value, ctx, state);
      }
      if (matchesArt9CustomLabel(value)) {
        return maskSensitivePayeeValue(value, ctx, state);
      }
      if (isArt9ExcludedCategory(value)) {
        return maskCategoryValue(value, ctx, state);
      }
    }
    if (typeof value === "string" && parentKey === "payee" && parent) {
      const category =
        typeof parent.category === "string" ? parent.category.trim() : "";
      if (
        category &&
        isArt9ExcludedCategory(category) &&
        !isArt9CategoryRevealedToModel(category, ctx)
      ) {
        return maskedPayeeLabel(value, ctx, state);
      }
    }
    if (typeof value === "string" && parentKey === "category") {
      return maskCategoryValue(value, ctx, state);
    }
    if (typeof value === "string" && parentKey === "categoryLabel") {
      const categoryKey =
        parent && typeof parent.category === "string"
          ? parent.category
          : undefined;
      return maskCategoryLabelField(categoryKey, value, ctx, state);
    }
    if (
      typeof value === "string" &&
      parentKey === "id" &&
      parent &&
      typeof parent.kind === "string"
    ) {
      return maskCitationId(parent.kind, value, ctx, state);
    }
    if (typeof value === "string" && parentKey === "valueText" && parent) {
      const topic = parent.topic;
      if (topic === "category-gravity" && typeof parent.category === "string") {
        return maskCategoryLabelField(parent.category, value, ctx, state);
      }
    }
    if (
      typeof value === "string" &&
      (parentKey === "from" || parentKey === "to")
    ) {
      if (isArt9ExcludedCategory(value)) {
        return maskCategoryValue(value, ctx, state);
      }
    }
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => maskNode(item, ctx, state));
  }

  const record = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(record)) {
    out[key] = maskNode(child, ctx, state, key, record);
  }
  return out;
}

/** Subtrees the client applies as-is (confirm-first proposals): never relabel. */
const CATEGORY_LABEL_SKIP_KEYS = new Set(["proposal", "samples"]);

function labelNode(value: unknown, locale: CaptainLocale): unknown {
  if (Array.isArray(value)) return value.map((item) => labelNode(item, locale));
  if (value == null || typeof value !== "object") return value;
  const record = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(record)) {
    out[key] = CATEGORY_LABEL_SKIP_KEYS.has(key)
      ? child
      : labelNode(child, locale);
  }
  const category = record.category;
  if (typeof category === "string" && record.categoryLabel === undefined) {
    const label = budgetCategoryDisplayLabel(category, locale);
    if (label && label !== category.trim()) out.categoryLabel = label;
  }
  return out;
}

/**
 * Add `categoryLabel` (the in-app name in the captain's locale) next to every
 * built-in `category` key so a German reply never says „Asset Sale Proceeds“.
 * Run before {@link maskAskPayloadForModel}: Art. 9 labels get masked too.
 */
export function withLocalizedCategoryLabels<T>(
  payload: T,
  locale: CaptainLocale,
): T {
  return labelNode(payload, locale) as T;
}

/** Deep-clone and mask Art. 9-adjacent strings in JSON bound for the model. */
export function maskAskPayloadForModel<T>(
  payload: T,
  ctx: AskArt9ModelMaskContext,
  state: AskArt9ModelMaskState = createAskArt9ModelMaskState(),
): T {
  return maskNode(payload, ctx, state) as T;
}

function maskContractsAskNoteLines(
  lines: string[],
  ctx: AskArt9ModelMaskContext,
  state: AskArt9ModelMaskState,
): string[] {
  const noticePrefix = "Add a notice-by?: ";
  return lines.map((line) => {
    const out = maskArt9SensitiveSubstringsInText(line, ctx, state);
    if (!out.startsWith(noticePrefix)) return out;
    const rest = out.slice(noticePrefix.length).replace(/\.\s*$/, "");
    const names = rest
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const maskedNames = names.map((name) =>
      maskSensitivePayeeValue(name, ctx, state),
    );
    return `${noticePrefix}${maskedNames.join(", ")}.`;
  });
}

/** Mask contracts Ask block (notes + JSON payload) for the model. */
export function maskContractsAskBlockForModel(
  block: string,
  ctx: AskArt9ModelMaskContext,
  state: AskArt9ModelMaskState,
): string {
  const lines = block.split("\n");
  const jsonLine = lines.at(-1);
  const noteLines = lines.slice(0, -1);
  const maskedNotes = maskContractsAskNoteLines(noteLines, ctx, state);
  if (!jsonLine?.trim().startsWith("[")) {
    return maskedNotes.join("\n");
  }
  try {
    const payload = JSON.parse(jsonLine) as unknown;
    if (!Array.isArray(payload)) {
      return maskedNotes.join("\n");
    }
    const masked = maskAskPayloadForModel(payload, ctx, state);
    const shrunk = shrinkContractsAskPayloadJson(
      masked,
      CONTRACTS_ASK_PAYLOAD_MAX_JSON_CHARS,
    );
    JSON.parse(shrunk.json);
    const partialNote =
      shrunk.shown < shrunk.total
        ? `Showing ${shrunk.shown} of ${shrunk.total} contracts.`
        : null;
    return [
      ...maskedNotes,
      ...(partialNote ? [partialNote] : []),
      shrunk.json,
    ].join("\n");
  } catch {
    return maskedNotes.join("\n");
  }
}

const protectedPlaceholderExact = (): string[] =>
  CAPTAIN_LOCALES.map((locale) => protectedCategoryLabel(locale));

/** Normalize user input before placeholder comparison (NFKC, case, punctuation). */
export function normalizeArt9PlaceholderProbe(value: string): string {
  // Lowercase before ё→е so uppercase Ё (U+0401) is folded too.
  return value
    .trim()
    .normalize("NFKC")
    .toLocaleLowerCase("und")
    .replace(/\u0451/g, "\u0435")
    .replace(/[#"'„“«»()[\]{}]/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

let protectedPlaceholderBases: string[] | null = null;

function protectedPlaceholderBasesCached(): string[] {
  if (protectedPlaceholderBases) return protectedPlaceholderBases;
  protectedPlaceholderBases = protectedPlaceholderExact().map((label) =>
    normalizeArt9PlaceholderProbe(label),
  );
  return protectedPlaceholderBases;
}

function matchesProtectedPlaceholderBase(
  normalizedInput: string,
  normalizedBase: string,
): boolean {
  if (!normalizedInput || !normalizedBase) return false;
  // Placeholders always carry an index N — bare base labels are legitimate names.
  const re = new RegExp(`^${escapeRegExp(normalizedBase)}\\W*\\d+\\W*$`, "u");
  return re.test(normalizedInput);
}

/** True when a category string is an Ask Art. 9 placeholder (any locale). */
export function isAskProtectedPlaceholderLabel(value: string): boolean {
  const normalized = normalizeArt9PlaceholderProbe(value);
  if (!normalized) return false;
  return protectedPlaceholderBasesCached().some((base) =>
    matchesProtectedPlaceholderBase(normalized, base),
  );
}

export const ASK_PROTECTED_PLACEHOLDER_CATEGORY_ERROR =
  "Category cannot be an Ask protected placeholder";

export function askArt9PlaceholderPromptLine(locale: CaptainLocale): string {
  const sample = `${protectedCategoryLabel(locale)} 1`;
  return locale === "de"
    ? `Platzhalter wie „${sample}“ stehen für sensible Kategorien oder Empfänger aus den Büchern. Behandle sie nur generisch; rate oder erfinde keine echten Namen.`
    : `Placeholders like "${sample}" stand for sensitive categories or payees from the books. Refer to them only in generic terms; never guess or invent real names.`;
}

export function buildAskArt9ModelMaskContext(input: {
  locale: CaptainLocale;
  latestUserMessage: string;
  explainContext?: ExplainKpiToolInput | null;
}): AskArt9ModelMaskContext {
  return {
    locale: input.locale,
    latestUserMessage: input.latestUserMessage,
    explainContext: input.explainContext ?? null,
  };
}

/** Parity guard: every locale has a protected-category string. */
export function assertProtectedCategoryI18nParity(): void {
  for (const locale of CAPTAIN_LOCALES) {
    const label = PROTECTED_CATEGORY_BY_LOCALE[locale];
    if (!label || label.length < 3) {
      throw new Error(`missing aiReadTools.protectedCategory for ${locale}`);
    }
  }
}
