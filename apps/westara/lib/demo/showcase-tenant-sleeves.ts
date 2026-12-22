/** Which Konten section and Finanzwerte sleeve a Showcase row lands in. */

import { sid } from "./showcase-tenant-plan-math";
import type {
  ShowcaseAccount,
  ShowcaseCashLink,
  ShowcaseHolding,
} from "./showcase-tenant-types";

/** Konten lists these under "Immobilien & Sachwerte", not in the main list. */
export const SHOWCASE_ILLIQUID_TYPES: ReadonlySet<string> = new Set([
  "home",
  "vehicle",
  "valuable",
]);

/** Finanzwerte sleeve a holding opens in. Default sleeve is "equities" (Anlagen). */
export function showcaseFleetSleeve(
  row: Pick<ShowcaseHolding, "assetClass" | "quoteMode">,
): "equities" | "btc" | "statement" {
  if (row.quoteMode === "statement") return "statement";
  if (row.assetClass === "bitcoin") return "btc";
  return "equities";
}

/** Konten main list vs Sachwerte, and the three Finanzwerte sleeves. */
export function showcaseSectionCounts(
  accounts: readonly Pick<ShowcaseAccount, "accountType">[],
  holdings: readonly Pick<ShowcaseHolding, "assetClass" | "quoteMode">[],
) {
  const sachwerte = accounts.filter((row) =>
    SHOWCASE_ILLIQUID_TYPES.has(row.accountType),
  ).length;
  const sleeve = (name: ReturnType<typeof showcaseFleetSleeve>) =>
    holdings.filter((row) => showcaseFleetSleeve(row) === name).length;
  return {
    accounts_konten: accounts.length - sachwerte,
    accounts_sachwerte: sachwerte,
    holdings_anlagen: sleeve("equities"),
    holdings_bitcoin: sleeve("btc"),
    holdings_fonds: sleeve("statement"),
  };
}

/** Portemonnaie Jan and Portemonnaie Lena, each linked to the owner's Giro. */
export function showcaseCashLinks(applyFrom: string): ShowcaseCashLink[] {
  return [
    {
      id: sid("cash-link"),
      owner: "jan",
      bankKey: "giroJan",
      walletKey: "wallet",
      applyFrom,
    },
    {
      id: sid("cash-link:lena"),
      owner: "lena",
      bankKey: "giroLena",
      walletKey: "walletLena",
      applyFrom,
    },
  ];
}
