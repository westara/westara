/**
 * TradingView alert body checks. Store only — never evaluate or template the
 * payload. Unknown JSON fields are ignored.
 */

export const TRADINGVIEW_MAX_BODY_BYTES = 48 * 1024;
export const TRADINGVIEW_MAX_DEPTH = 8;
export const TRADINGVIEW_MAX_STRING = 8_000;
export const TRADINGVIEW_MAX_NODES = 200;
export const TRADINGVIEW_MAX_MESSAGE = 2_000;
export const TRADINGVIEW_SIGNAL_CAP = 500;
export const TRADINGVIEW_RETENTION_DAYS = 90;

const CONTROL_RATIO_REJECT = 0.25;

const SYMBOL_KEYS = ["ticker", "symbol"] as const;
const ACTION_KEYS = ["action", "side"] as const;
const PRICE_KEYS = ["price", "close"] as const;
const MESSAGE_KEYS = ["message", "text"] as const;
const TIME_KEYS = ["timestamp", "time", "timenow"] as const;

const SYMBOL_TEXT = /(?:ticker|symbol)\s*[:=]\s*([A-Za-z0-9:.-]{1,40})/i;
const ACTION_TEXT =
  /(?:action|side|order)\s*[:=]\s*([A-Za-z][A-Za-z0-9_]{0,15})/i;
const PRICE_TEXT = /(?:price|close)\s*[:=]\s*(-?\d+(?:[.,]\d+)?)/i;

export type TradingViewContentKind = "json" | "text";

export type TradingViewPayloadReject =
  | "nested"
  | "oversized_string"
  | "too_wide"
  | "control_chars";

export type ParsedTradingViewPayload = {
  contentKind: TradingViewContentKind;
  raw: string;
  parseError: boolean;
  suspicious: boolean;
  reject: TradingViewPayloadReject | null;
  symbol: string | null;
  action: string | null;
  price: string | null;
  message: string | null;
  eventAt: string | null;
};

export function tradingViewContentKind(
  header: string | null,
): TradingViewContentKind | null {
  if (!header) return null;
  const mime = header.split(";")[0]?.trim().toLowerCase() ?? "";
  if (mime === "application/json") return "json";
  if (mime === "text/plain") return "text";
  return null;
}

export function tradingViewBodyTooLarge(contentLength: string | null): boolean {
  if (!contentLength) return false;
  const size = Number(contentLength);
  return Number.isFinite(size) && size > TRADINGVIEW_MAX_BODY_BYTES;
}

export function normalizeTradingViewSymbol(raw: string): string | null {
  let symbol = raw.trim().toUpperCase();
  const colon = symbol.lastIndexOf(":");
  if (colon >= 0) symbol = symbol.slice(colon + 1);
  symbol = symbol.replace(/\s+/g, "");
  if (!/^[A-Z0-9][A-Z0-9.-]{0,31}$/.test(symbol)) return null;
  return symbol;
}

export function parseTradingViewPayload(
  contentKind: TradingViewContentKind,
  raw: string,
): ParsedTradingViewPayload {
  const empty = blank(contentKind, raw);
  if (raw.includes("\u0000") || controlRatio(raw) > CONTROL_RATIO_REJECT) {
    return { ...empty, reject: "control_chars" };
  }
  const suspicious = hasControlChar(raw);

  if (contentKind === "text") {
    return {
      ...empty,
      suspicious,
      ...fieldsFromText(raw),
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripBom(raw));
  } catch {
    return {
      ...empty,
      parseError: true,
      suspicious,
      ...fieldsFromText(raw),
    };
  }

  const shape = inspectParsed(parsed);
  if (shape) return { ...empty, suspicious, reject: shape };

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ...empty,
      parseError: true,
      suspicious,
      ...fieldsFromText(raw),
    };
  }

  const record = parsed as Record<string, unknown>;
  return {
    ...empty,
    suspicious,
    symbol: symbolFrom(readField(record, SYMBOL_KEYS)),
    action: actionFrom(readField(record, ACTION_KEYS)),
    price: priceFrom(readField(record, PRICE_KEYS)),
    message: messageFrom(readField(record, MESSAGE_KEYS)),
    eventAt: timeFrom(readField(record, TIME_KEYS)),
  };
}

function blank(
  contentKind: TradingViewContentKind,
  raw: string,
): ParsedTradingViewPayload {
  return {
    contentKind,
    raw,
    parseError: false,
    suspicious: false,
    reject: null,
    symbol: null,
    action: null,
    price: null,
    message: null,
    eventAt: null,
  };
}

function fieldsFromText(
  raw: string,
): Pick<
  ParsedTradingViewPayload,
  "symbol" | "action" | "price" | "message" | "eventAt"
> {
  const symbolMatch = SYMBOL_TEXT.exec(raw);
  const actionMatch = ACTION_TEXT.exec(raw);
  const priceMatch = PRICE_TEXT.exec(raw);
  return {
    symbol: symbolMatch?.[1]
      ? normalizeTradingViewSymbol(symbolMatch[1])
      : null,
    action: actionMatch?.[1] ? normalizeAction(actionMatch[1]) : null,
    price: priceMatch?.[1] ? priceFrom(priceMatch[1]) : null,
    message: messageFrom(raw),
    eventAt: null,
  };
}

function stripBom(value: string): string {
  return value.charCodeAt(0) === 0xfeff ? value.slice(1) : value;
}

function hasControlChar(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code === 9 || code === 10 || code === 13) continue;
    if (code < 32 || code === 127) return true;
  }
  return false;
}

function controlRatio(value: string): number {
  if (value.length === 0) return 0;
  let hits = 0;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code === 9 || code === 10 || code === 13) continue;
    if (code < 32 || code === 127) hits += 1;
  }
  return hits / value.length;
}

function inspectValue(
  value: unknown,
  depth: number,
  state: { nodes: number },
): TradingViewPayloadReject | null {
  state.nodes += 1;
  if (state.nodes > TRADINGVIEW_MAX_NODES) return "too_wide";
  if (depth > TRADINGVIEW_MAX_DEPTH) return "nested";
  if (typeof value === "string") {
    return value.length > TRADINGVIEW_MAX_STRING ? "oversized_string" : null;
  }
  if (typeof value !== "object" || value == null) return null;
  if (Array.isArray(value)) {
    if (value.length > 100) return "too_wide";
    for (const item of value) {
      const reason = inspectValue(item, depth + 1, state);
      if (reason) return reason;
    }
    return null;
  }
  const keys = Object.keys(value);
  if (keys.length > 100) return "too_wide";
  const record = value as Record<string, unknown>;
  for (const key of keys) {
    const reason = inspectValue(record[key], depth + 1, state);
    if (reason) return reason;
  }
  return null;
}

function readField(
  record: Record<string, unknown>,
  keys: readonly string[],
): unknown {
  for (const key of keys) {
    if (Object.hasOwn(record, key)) return record[key];
  }
  const wanted = new Set(keys.map((key) => key.toLowerCase()));
  for (const key of Object.keys(record)) {
    if (wanted.has(key.toLowerCase())) return record[key];
  }
  return undefined;
}

function symbolFrom(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return normalizeTradingViewSymbol(stripControls(value));
}

function normalizeAction(value: string): string | null {
  const action = stripControls(value).trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{0,15}$/.test(action)) return null;
  return action;
}

function actionFrom(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return normalizeAction(value);
}

function priceFrom(value: unknown): string | null {
  if (typeof value === "number") return formatPrice(value);
  if (typeof value !== "string") return null;
  const trimmed = stripControls(value).trim().replace(/\s+/g, "");
  if (!trimmed) return null;
  const normalized =
    trimmed.includes(",") && !trimmed.includes(".")
      ? trimmed.replace(",", ".")
      : trimmed.replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  return formatPrice(Number(normalized));
}

function inspectParsed(value: unknown): TradingViewPayloadReject | null {
  if (typeof value === "string") {
    return value.length > TRADINGVIEW_MAX_STRING ? "oversized_string" : null;
  }
  if (!value || typeof value !== "object") return null;
  return inspectValue(value, 0, { nodes: 0 });
}

/** numeric(18, 6) stores at most 12 digits before the decimal point. */
function formatPrice(value: number): string | null {
  if (!Number.isFinite(value) || Math.abs(value) >= 1_000_000_000_000) {
    return null;
  }
  const fixed = value.toFixed(6);
  const trimmed = fixed.includes(".")
    ? fixed.replace(/0+$/, "").replace(/\.$/, "")
    : fixed;
  const unsigned = trimmed.startsWith("-") ? trimmed.slice(1) : trimmed;
  const [whole, fraction = ""] = unsigned.split(".");
  if (!whole || whole.length > 12 || fraction.length > 6) return null;
  return trimmed;
}

function messageFrom(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const message = stripControls(value).trim().slice(0, TRADINGVIEW_MAX_MESSAGE);
  return message.length > 0 ? message : null;
}

function timeFrom(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value < 10_000_000_000 ? value * 1000 : value;
    return isoInRange(new Date(ms));
  }
  if (typeof value !== "string") return null;
  return isoInRange(new Date(stripControls(value).trim()));
}

function isoInRange(date: Date): string | null {
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  if (year < 2000 || year > 2100) return null;
  return date.toISOString();
}

function stripControls(value: string): string {
  let out = "";
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code === 9 || code === 10 || code === 13) {
      out += value[index] ?? "";
      continue;
    }
    if (code < 32 || code === 127) continue;
    out += value[index] ?? "";
  }
  return out;
}
