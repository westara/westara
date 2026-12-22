/**
 * Fire-and-forget Umami events. No-op until the tracker is on the page.
 * Payloads stay coarse: short tokens and whole milliseconds. No amounts, names, or ids.
 */

const EVENT_NAME = /^[a-z0-9_-]{1,48}$/;
const DATA_KEY = /^[a-z0-9_]{1,32}$/;
const DATA_TOKEN = /^[a-z0-9_]{1,24}$/;
const MAX_DURATION_MS = 3_600_000;

const DENIED_KEYS = new Set([
  "account",
  "amount",
  "balance",
  "email",
  "household",
  "iban",
  "name",
  "user",
  "userid",
]);

export type UmamiEventData = Record<string, string | number>;

type UmamiTrack = (name: string, data?: UmamiEventData) => void;

export const UMAMI_EVENTS = {
  aisHolenStart: "ais_holen_start",
  aisHolenSuccess: "ais_holen_success",
  aisHolenFailure: "ais_holen_failure",
  importComplete: "import_complete",
  fleetPriceRefresh: "fleet_price_refresh",
  /** Password sign-in succeeded (session verified). Name only. */
  login: "login",
  /** Open Banking consent returned ok/linked. Name only. */
  bankConnect: "bank-connect",
  /** A new budget entry was saved. Name only. */
  budgetCreated: "budget-created",
} as const;

function readUmamiTrack(): UmamiTrack | null {
  const win = (
    globalThis as typeof globalThis & {
      window?: Window & { umami?: { track?: UmamiTrack } };
    }
  ).window;
  const track = win?.umami?.track;
  return typeof track === "function" ? track : null;
}

function sanitizeUmamiData(
  data: UmamiEventData | undefined,
): UmamiEventData | undefined {
  if (!data) return undefined;
  const safe: UmamiEventData = {};
  for (const [key, value] of Object.entries(data)) {
    if (!DATA_KEY.test(key) || DENIED_KEYS.has(key)) continue;
    if (typeof value === "number" && Number.isFinite(value)) {
      safe[key] = Math.min(MAX_DURATION_MS, Math.max(0, Math.round(value)));
      continue;
    }
    if (typeof value === "string" && DATA_TOKEN.test(value)) {
      safe[key] = value;
    }
  }
  return Object.keys(safe).length > 0 ? safe : undefined;
}

/** Never throws and never blocks the captain flow that called it. */
export function trackUmamiEvent(name: string, data?: UmamiEventData): void {
  if (!EVENT_NAME.test(name)) return;
  const track = readUmamiTrack();
  if (!track) return;
  const safe = sanitizeUmamiData(data);
  try {
    if (safe) track(name, safe);
    else track(name);
  } catch {
    /* measurement must not break the page */
  }
}

/** Umami `budget-created`: only when the create POST returned a saved entry. */
export function trackBudgetCreatedIfSaved(entry: unknown): void {
  if (!entry) return;
  trackUmamiEvent(UMAMI_EVENTS.budgetCreated);
}
