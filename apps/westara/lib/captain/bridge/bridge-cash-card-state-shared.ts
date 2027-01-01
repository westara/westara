/**
 * Portemonnaie v3 slice 1: which state the Übersicht card shows.
 * Pure so every state is unit-tested without rendering.
 *
 * `comingEnabled` turns on Aufteilen, deposit offers, and Gruppen on the card.
 * Captain pages pass true for every household.
 */
import type { CashOverview } from "@/lib/captain/budget/budget-cash-wallet-shared";
import { formatDateDayShortMonth } from "@/lib/captain/core/formatters";

export type BridgeCashCardState =
  | "loading"
  | "error"
  | "empty"
  | "offer"
  | "first"
  | "open1"
  | "openN"
  | "negative"
  | "nothing";

/**
 * More Konten rows than this: the card sits under the chart, only as wide
 * as the wallet. Konten keeps the right column. (`long12`)
 */
export const BRIDGE_CASH_FULL_ROW_AFTER = 6;

export function bridgeCashCardFullRow(kontenRowCount: number): boolean {
  return kontenRowCount > BRIDGE_CASH_FULL_ROW_AFTER;
}

/**
 * Übersicht "Zuordnen" count: bookings still filed as Kontotransfer.
 * An auto-rest is already Bargeld ausgegeben, so it is spending and stays off
 * the morning chip.
 */
export function cashAssignOpen<T extends { autoRest?: boolean }>(
  open: readonly T[],
): T[] {
  return open.filter((row) => row.autoRest !== true);
}

type OverviewLike = Pick<CashOverview, "wallets" | "open" | "setup">;

export function bridgeCashCardState(input: {
  loaded: boolean;
  error: boolean;
  overview: OverviewLike | null;
  comingEnabled: boolean;
}): BridgeCashCardState {
  if (!input.loaded) return "loading";
  if (input.error || !input.overview) return "error";
  const { wallets, open, setup } = input.overview;
  if (wallets.length === 0) return setup.length > 0 ? "offer" : "empty";
  if (open.length > 1) return "openN";
  if (open.length === 1) {
    const sole = wallets.length === 1 ? wallets[0] : undefined;
    const slip = open[0];
    // "Automatisch angelegt …" (S4-a, D1): only an auto-created wallet whose
    // explainer was not dismissed. COMING only.
    if (input.comingEnabled && sole?.firstExplainer && slip) {
      return "first";
    }
    return "open1";
  }
  if (wallets.some((wallet) => wallet.balance < 0)) return "negative";
  return "nothing";
}

/**
 * The full card only when it has something to say. No wallet yet, or an empty
 * one without recent spending, is one slim line.
 */
export function bridgeCashCardIsLine(input: {
  state: BridgeCashCardState;
  overview: {
    wallets: readonly { balance: number }[];
    recentSpends?: readonly unknown[];
    fxWallets?: readonly unknown[];
    deposits?: { open: readonly unknown[] };
  } | null;
}): boolean {
  if (input.state === "loading") return true;
  if (input.state === "error" || !input.overview) return false;
  const { wallets, recentSpends, fxWallets, deposits } = input.overview;
  return (
    wallets.every((wallet) => Math.abs(wallet.balance) < 0.005) &&
    (recentSpends?.length ?? 0) === 0 &&
    (fxWallets?.length ?? 0) === 0 &&
    (deposits?.open.length ?? 0) === 0
  );
}

function isoParts(iso: string): [number, number, number] | null {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return [y, m, d];
}

/**
 * Day + month for "Offen: … am {date}" ("14.10." in DE, "14 Oct" in EN; the
 * template has no full stop after {date}).
 */
export function formatCashCardDay(iso: string, formatLocale: string): string {
  const parts = isoParts(iso);
  if (!parts) return iso;
  if (formatLocale.toLowerCase().startsWith("en")) {
    return formatDateDayShortMonth(iso.slice(0, 10), formatLocale);
  }
  const [y, m, d] = parts;
  return new Intl.DateTimeFormat(formatLocale, {
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

/**
 * Full date for "… vom {date}. Zählt …": never ends in a dot, so DE renders
 * "14.10.2026." and never "14.10..".
 */
export function formatCashCardFullDate(
  iso: string,
  formatLocale: string,
): string {
  const parts = isoParts(iso);
  if (!parts) return iso;
  const [y, m, d] = parts;
  const out = new Intl.DateTimeFormat(formatLocale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
  return out.replace(/\.+$/, "");
}
