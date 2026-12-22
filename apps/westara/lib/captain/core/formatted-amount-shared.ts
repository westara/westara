/**
 * Split a locale-formatted money string into figure + currency for optical
 * typesetting. Does not change formatters — German grouping/decimals stay
 * on the figure as produced by formatEur / formatMoney.
 */

const SIGN_RE = /^([+\u2212\u002D])(\u2060)?/;
const CURRENCY_TOKEN_RE = /^(€|\$|£|¥|₿|%|US\$|[A-Z]{3})$/;
const FIGURE_RE = /^\d[\d.,\u00A0\u202F\u2009\u2007]*$/;
const SPACE_RE = /[\s\u00A0\u202F\u2009\u2007\u2060]+/g;
const GLUED_UNIT_RE = /^(.*?)(€|\$|£|¥|₿|%|US\$|[A-Z]{3})$/;

function peelUnit(token: string): { body: string; unit: string | undefined } {
  if (token.endsWith("%")) {
    return { body: token.slice(0, -1), unit: "%" };
  }
  const glued = GLUED_UNIT_RE.exec(token);
  if (glued?.[1] && glued[2] && FIGURE_RE.test(glued[1])) {
    return { body: glued[1], unit: glued[2] };
  }
  return { body: token, unit: undefined };
}

export type FormattedAmountParts = {
  raw: string;
  figure: string;
  currency: string | null;
  currencyPlacement: "prefix" | "suffix" | "none";
  /** Single-glyph currencies (€ $ £ ¥ ₿) get the raised optical treatment. */
  currencyIsSymbol: boolean;
  /**
   * The locale put a space between figure and unit (de `5,4 %`, `12 €`).
   * The renderer keeps it as U+00A0 so the visible text matches DIN 5008.
   */
  currencyGap: boolean;
};

export type FigureGlyph = {
  kind: "sign" | "digits" | "punct";
  text: string;
};

/** Visual sign only: ASCII hyphen-minus → U+2212; plus stays +. Drops word joiners. */
export function opticalSignGlyph(text: string): string {
  const core = text.replace(/\u2060/g, "");
  if (core === "-" || core === "\u2212") return "\u2212";
  return core;
}

/** Direction for a split sign glyph — null when the figure has no +/−. */
export function opticalSignDirection(text: string): "up" | "down" | null {
  const glyph = opticalSignGlyph(text);
  if (glyph === "\u2212") return "down";
  if (glyph === "+") return "up";
  return null;
}

/** Visual % figures: at most one digit after the decimal comma. Sign/grouping kept. */
export function clampPercentFigure(
  figure: string,
  maxFractionDigits = 1,
): string {
  if (maxFractionDigits < 0) return figure;
  const signMatch = SIGN_RE.exec(figure);
  const sign = signMatch ? signMatch[0] : "";
  const rest = figure.slice(sign.length);
  const comma = rest.lastIndexOf(",");
  if (comma < 0) return figure;
  const intRaw = rest.slice(0, comma).replace(/\./g, "") || "0";
  const fracRaw = rest.slice(comma + 1).replace(/\D/g, "");
  if (fracRaw.length <= maxFractionDigits) return figure;
  const keep = fracRaw
    .slice(0, maxFractionDigits)
    .padEnd(maxFractionDigits, "0");
  const extra = fracRaw.slice(maxFractionDigits);
  let intPart = intRaw.replace(/^0+(?=\d)/, "") || "0";
  let fracPart = keep;
  if (extra !== "" && extra.charAt(0) >= "5") {
    const width = intPart.length + maxFractionDigits;
    const bumped = String(Number(intPart + keep) + 1).padStart(width, "0");
    intPart = bumped.slice(0, bumped.length - maxFractionDigits) || "0";
    fracPart = bumped.slice(bumped.length - maxFractionDigits);
  }
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}${grouped},${fracPart}`;
}

/** Split a figure so grouping dots / decimal comma can track tighter than digits. */
export function splitFigureGlyphs(figure: string): FigureGlyph[] {
  const out: FigureGlyph[] = [];
  if (!figure) return out;

  const signMatch = SIGN_RE.exec(figure);
  let rest = figure;
  if (signMatch) {
    out.push({ kind: "sign", text: signMatch[0] });
    rest = figure.slice(signMatch[0].length);
  }

  let digits = "";
  const flushDigits = () => {
    if (!digits) return;
    out.push({ kind: "digits", text: digits });
    digits = "";
  };
  for (const ch of rest) {
    if (ch === "." || ch === ",") {
      flushDigits();
      out.push({ kind: "punct", text: ch });
    } else {
      digits += ch;
    }
  }
  flushDigits();
  return out;
}

const EMPTY_PARTS: Omit<FormattedAmountParts, "raw"> = {
  figure: "",
  currency: null,
  currencyPlacement: "none",
  currencyIsSymbol: false,
  currencyGap: false,
};

function isCurrencyToken(token: string | undefined): token is string {
  return Boolean(token && CURRENCY_TOKEN_RE.test(token));
}

function isCurrencySymbol(token: string): boolean {
  return token.length === 1 || token === "US$";
}

/**
 * Find money / % tokens inside mixed KPI copy (e.g. "12,3% weight").
 * Unit required here so dates like 13.08.2026 stay plain text; bare qty
 * figures (`0,4 months`) are collected separately via isBareNumericFigure.
 */
const AMOUNT_IN_TEXT_RE =
  /[+\u2212\u002D]?\u2060*\d[\d.,]*(?:[\u00A0\u202F\u2009\u2007\u0020\u2060]*(?:€|%|\$|£|¥|₿))/g;
const FIGURE_IN_TEXT_RE = /[+\u2212\u002D]?\u2060*\d[\d.,]*/g;
const LETTER_RE = /\p{L}/u;

export type NumericTextPart = {
  kind: "text" | "amount" | "chrome" | "date";
  text: string;
};

export type AmountChrome =
  | { kind: "empty"; glyph: "Ø" | "–" | "—" }
  | { kind: "average"; rest: string }
  | { kind: "figure"; text: string };

const EMPTY_CHROME = new Set(["Ø", "—", "–", "-"]);

/**
 * Ø is chrome (Durchschnitt / leer), never a digit.
 * empty: Ø or – alone (and orphan “Ø,7” leftover decimal).
 * average: “Ø 0,7…” — prefix stays chrome, rest is the figure.
 * figure: normal 0,7 / money / %.
 */
export type NumericDateGlyph = {
  kind: "digits" | "punct";
  text: string;
};

const NUMERIC_DATE_RE = /^(\d{1,2})([./])(\d{1,2})([./])(\d{2,4})$/;
/** `16.09.` / `16.09` / `09/16` — chart callouts; month must be 1–12 so `1.250` stays qty. */
const NUMERIC_DATE_DAY_MONTH_RE = /^(\d{1,2})([./])(\d{1,2})(\.)?$/;
const DATE_IN_TEXT_RE = /\d{1,2}[./]\d{2}[./]\d{2,4}/g;

/** `13.08.2026` / `13/08/2026` / `13.08.` — date dots are not money grouping. */
export function splitNumericDate(raw: string): NumericDateGlyph[] | null {
  const trimmed = raw.trim();
  if (!trimmed || EMPTY_CHROME.has(trimmed)) return null;
  const full = NUMERIC_DATE_RE.exec(trimmed);
  if (full) {
    return [
      { kind: "digits", text: full[1] ?? "" },
      { kind: "punct", text: full[2] ?? "." },
      { kind: "digits", text: full[3] ?? "" },
      { kind: "punct", text: full[4] ?? "." },
      { kind: "digits", text: full[5] ?? "" },
    ];
  }
  const dayMonth = NUMERIC_DATE_DAY_MONTH_RE.exec(trimmed);
  if (!dayMonth) return null;
  const month = Number(dayMonth[3]);
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  const glyphs: NumericDateGlyph[] = [
    { kind: "digits", text: dayMonth[1] ?? "" },
    { kind: "punct", text: dayMonth[2] ?? "." },
    { kind: "digits", text: dayMonth[3] ?? "" },
  ];
  if (dayMonth[4]) {
    glyphs.push({ kind: "punct", text: dayMonth[4] });
  }
  return glyphs;
}

/** Qty / bare figures (`12,50`, `1.250`) — not calendar dates. */
export function isBareNumericFigure(raw: string): boolean {
  const unsigned = raw
    .trim()
    .replace(SIGN_RE, "")
    .replace(/\u2060/g, "");
  if (!FIGURE_RE.test(unsigned)) return false;
  // Incomplete "1," / "1." leftovers — decimal/group punct needs digits on both sides.
  if (/[.,]$/.test(unsigned)) return false;
  if (/^\d{1,2}\.\d{2}\.\d{2,4}$/.test(unsigned)) return false;
  const dayMonth = /^(\d{1,2})\.(\d{1,2})\.?$/.exec(unsigned);
  if (dayMonth) {
    const month = Number(dayMonth[2]);
    if (month >= 1 && month <= 12) return false;
  }
  return true;
}

function isLetterAdjacent(raw: string, start: number, end: number): boolean {
  if (start > 0 && LETTER_RE.test(raw.charAt(start - 1))) return true;
  if (end < raw.length && LETTER_RE.test(raw.charAt(end))) return true;
  return false;
}

function rangesOverlap(
  start: number,
  end: number,
  hits: { start: number; end: number }[],
): boolean {
  return hits.some((hit) => start < hit.end && end > hit.start);
}

/**
 * True when the formatted token is a numeric zero (0 / 0,00 € / −0,00 / 0%).
 * Used for quiet table chrome — not a formatter change.
 */
export function isFormattedNumericZero(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const chrome = classifyAmountChrome(trimmed);
  if (chrome.kind !== "figure") return false;
  const parts = splitFormattedAmount(trimmed);
  const figure = parts.figure || trimmed;
  const unsigned = figure
    .replace(SIGN_RE, "")
    .replace(/[\u2060\s\u00A0\u202F\u2009\u2007.]/g, "");
  const normalized = unsigned.replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) return false;
  return Number(normalized) === 0;
}

export function classifyAmountChrome(raw: string): AmountChrome {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: "figure", text: raw };
  if (EMPTY_CHROME.has(trimmed)) {
    const glyph =
      trimmed === "-" || trimmed === "–" ? "–" : (trimmed as "Ø" | "—");
    return { kind: "empty", glyph };
  }
  if (!trimmed.startsWith("Ø")) return { kind: "figure", text: raw };

  const rest = trimmed
    .slice(1)
    .replace(/^[\s\u00A0\u202F\u2009\u2007\u2060]+/, "");
  if (!rest) return { kind: "empty", glyph: "Ø" };
  // “Ø,7” / “Ø.7%” — comma/dot glued to Ø, not a real leading zero.
  if (/^[.,]/.test(rest)) return { kind: "empty", glyph: "Ø" };
  return { kind: "average", rest };
}

export function splitNumericText(raw: string): NumericTextPart[] {
  if (!raw) return [{ kind: "text", text: raw }];
  const chrome = classifyAmountChrome(raw);
  if (chrome.kind === "empty") {
    return [{ kind: "chrome", text: chrome.glyph }];
  }
  if (chrome.kind === "average") {
    return [
      { kind: "chrome", text: "Ø" },
      { kind: "amount", text: chrome.rest },
    ];
  }
  if (splitNumericDate(raw)) {
    return [{ kind: "date", text: raw.trim() }];
  }

  type Hit = {
    start: number;
    end: number;
    kind: "amount" | "date";
    text: string;
  };
  const hits: Hit[] = [];
  const amountRe = new RegExp(AMOUNT_IN_TEXT_RE.source, "g");
  for (const match of raw.matchAll(amountRe)) {
    const token = match[0];
    const start = match.index ?? 0;
    if (!splitFormattedAmount(token).currency) continue;
    hits.push({
      start,
      end: start + token.length,
      kind: "amount",
      text: token,
    });
  }
  const dateRe = new RegExp(DATE_IN_TEXT_RE.source, "g");
  for (const match of raw.matchAll(dateRe)) {
    const token = match[0];
    const start = match.index ?? 0;
    hits.push({
      start,
      end: start + token.length,
      kind: "date",
      text: token,
    });
  }
  const figureRe = new RegExp(FIGURE_IN_TEXT_RE.source, "g");
  for (const match of raw.matchAll(figureRe)) {
    const token = match[0];
    const start = match.index ?? 0;
    const end = start + token.length;
    if (!isBareNumericFigure(token)) continue;
    if (isLetterAdjacent(raw, start, end)) continue;
    if (rangesOverlap(start, end, hits)) continue;
    hits.push({
      start,
      end,
      kind: "amount",
      text: token,
    });
  }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);

  const out: NumericTextPart[] = [];
  let last = 0;
  for (const hit of hits) {
    if (hit.start < last) continue;
    if (hit.start > last) {
      out.push({ kind: "text", text: raw.slice(last, hit.start) });
    }
    out.push({ kind: hit.kind, text: hit.text });
    last = hit.end;
  }
  if (last < raw.length) {
    out.push({ kind: "text", text: raw.slice(last) });
  }
  return out.length > 0 ? out : [{ kind: "text", text: raw }];
}

export function splitFormattedAmount(raw: string): FormattedAmountParts {
  const empty = { raw, ...EMPTY_PARTS, figure: raw };
  if (!raw || raw === "—" || raw === "-" || raw === "–") return empty;

  let rest = raw;
  let sign = "";
  const signMatch = SIGN_RE.exec(rest);
  if (signMatch) {
    sign = `${signMatch[1]}${signMatch[2] ?? ""}`;
    rest = rest.slice(signMatch[0].length);
  }

  const pieces = rest.split(SPACE_RE).filter(Boolean);
  if (pieces.length === 0 || pieces.length > 3) return empty;

  let prefix: string | undefined;
  let figureToken: string | undefined;
  let suffix: string | undefined;

  if (pieces.length === 1) {
    const peeled = peelUnit(pieces[0] ?? "");
    figureToken = peeled.body;
    suffix = peeled.unit;
  } else if (pieces.length === 2) {
    if (isCurrencyToken(pieces[0]) && FIGURE_RE.test(pieces[1] ?? "")) {
      prefix = pieces[0];
      figureToken = pieces[1];
    } else if (FIGURE_RE.test(pieces[0] ?? "") && isCurrencyToken(pieces[1])) {
      figureToken = pieces[0];
      suffix = pieces[1];
    } else {
      return empty;
    }
  } else {
    if (
      isCurrencyToken(pieces[0]) &&
      FIGURE_RE.test(pieces[1] ?? "") &&
      isCurrencyToken(pieces[2])
    ) {
      prefix = pieces[0];
      figureToken = pieces[1];
      suffix = pieces[2];
    } else {
      return empty;
    }
  }

  if (!figureToken || !FIGURE_RE.test(figureToken)) return empty;

  const currency = suffix ?? prefix ?? null;
  if (!currency) return empty;

  return {
    raw,
    figure: `${sign}${figureToken}`,
    currency,
    currencyPlacement: suffix ? "suffix" : "prefix",
    currencyIsSymbol: isCurrencySymbol(currency),
    currencyGap: pieces.length > 1,
  };
}
