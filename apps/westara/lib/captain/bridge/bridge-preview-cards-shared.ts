/**
 * Which cards an empty dashboard shows as a quiet preview (2026-12-25).
 *
 * A dashboard without data used to be Einrichten alone, and nothing at all
 * once that was closed. It now draws the cards that will fill, in the place
 * they will have, with Einrichten in the first slot while steps are open.
 * Rows follow the real grid: two cards split 2 : 1, a card alone takes the row.
 */

export type BridgePreviewCardId =
  | "wealth"
  | "accounts"
  | "allocation"
  | "trades"
  | "cashflow"
  | "categories"
  | "goals"
  | "bookings"
  | "cash";

export type BridgePreviewRow = readonly BridgePreviewCardId[];

function filledRows(
  rows: readonly (readonly (BridgePreviewCardId | false)[])[],
): BridgePreviewRow[] {
  return rows
    .map((row) => row.filter((id): id is BridgePreviewCardId => id !== false))
    .filter((row) => row.length > 0);
}

/** Vermögen: nothing to value yet, or only an account without a balance. */
export function wealthPreviewRows(input: {
  showWealthChapter: boolean;
  /** Bookings but no balance: the page already asks for it at the top. */
  wealthUnknown: boolean;
  /** Off in household focus: no Allokation, no trades there. */
  showInvestmentChrome: boolean;
  /** The page lists its trades even without the chapter. */
  hasTrades: boolean;
}): BridgePreviewRow[] {
  if (input.showWealthChapter) return [];
  const lead = !input.wealthUnknown;
  const invest = input.showInvestmentChrome;
  return filledRows([
    [lead && "wealth", lead && "accounts"],
    [invest && "allocation", invest && !input.hasTrades && "trades"],
  ]);
}

/**
 * Haushalt: no household month yet. Sparziele and the Portemonnaie keep their
 * place at the side, drawn or real (the page hands the real card in); below
 * the bookings they would stand alone across the page.
 */
export function householdPreviewRows(input: {
  hasMonth: boolean;
  hasBookings: boolean;
  showsCash: boolean;
  /** The wallet is a feature of its own; no preview while it is off. */
  portemonnaieOn: boolean;
}): BridgePreviewRow[] {
  if (input.hasMonth) return [];
  return filledRows([
    ["cashflow"],
    ["categories", "goals"],
    [
      !input.hasBookings && "bookings",
      // With bookings on the page, the wallet stands beside those.
      (input.showsCash ? !input.hasBookings : input.portemonnaieOn) && "cash",
    ],
  ]);
}

/** Cards that can lead a dashboard. Einrichten takes their slot while open. */
export function hasPreviewLead(rows: readonly BridgePreviewRow[]): boolean {
  const first = rows[0]?.[0];
  return first === "wealth" || first === "cashflow";
}

/**
 * The first row beside Einrichten: it stands where the lead would, so the
 * lead's neighbour stays. Haushalt's lead has none and moves to the side as
 * a drawing, so the step still shows what it fills.
 */
export function previewRowsBesideSetup(
  rows: readonly BridgePreviewRow[],
): BridgePreviewRow[] {
  const [first, ...rest] = rows;
  if (!first) return [];
  return [first.length > 1 ? first.slice(1) : first, ...rest];
}

/**
 * `live`: Einrichten with open steps. `settled`: its finish or summary card.
 * `none`: no card on this page.
 */
export type SetupCardStatus = "live" | "settled" | "none";

/**
 * Where Einrichten stands (2026-12-25). Open steps belong on a dashboard that
 * is still empty; once it has its own cards the header ring carries what is
 * left. „Fertig eingerichtet“ is the other way round: nothing is finished on
 * an empty page. Asked for (ring menu, ⌘K, `?setup=1`), it always shows.
 */
export function setupCardStatus(input: {
  /** The dashboard has a free first slot. */
  emptyDashboard: boolean;
  hasOpenSteps: boolean;
  /** The checklist signal: not closed, and something left to say. */
  visible: boolean;
  asked: boolean;
}): SetupCardStatus {
  const fits = input.emptyDashboard === input.hasOpenSteps;
  if (!input.asked && !(input.visible && fits)) return "none";
  return input.hasOpenSteps ? "live" : "settled";
}
