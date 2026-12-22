/**
 * Pure logo resolution for the showcase book.
 * No Logo.dev call and no xbt.live fetch. Stored marks are what the seed writes.
 */

import {
  holdingLogoSrc,
  resolveHoldingLogo,
} from "@/lib/captain/holdings/holding-logo-shared";
import { merchantLogoPlannedMatch } from "@/lib/captain/merchants/merchant-logo-query-shared";

import type { ShowcasePlan } from "./showcase-tenant-plan";

export type ShowcaseLogoLine = {
  group: "payee" | "holding";
  name: string;
  resolution: string;
  /**
   * Stable holding mark. `btc` is the SHA-256 tile and `xbt` is the fork tile,
   * whether the resolver names them crypto/local or draws them locally.
   */
  mark: string;
  note: string;
};

/**
 * One token for a holding mark. Independent of a Logo.dev key.
 * A local fork file and a two-bar Bitcoin tile are both `xbt`.
 * A crypto BTC lookup and a one-bar Bitcoin tile are both `btc`.
 */
export function showcaseHoldingMark(mark: {
  kind: string;
  symbol?: string;
  lines?: number;
}): string {
  if (mark.kind === "bitcoin") return mark.lines === 2 ? "xbt" : "btc";
  if (mark.kind === "local") return "xbt";
  if (mark.kind === "crypto" && mark.symbol === "BTC") return "btc";
  if (mark.kind === "crypto") return `crypto:${mark.symbol ?? ""}`;
  return mark.kind;
}

export function showcaseLogoReport(plan: ShowcasePlan): ShowcaseLogoLine[] {
  const lines: ShowcaseLogoLine[] = [];
  const payees = [...new Set(plan.bookings.map((row) => row.payee))].sort();
  for (const payee of payees) {
    const match = merchantLogoPlannedMatch(payee, []);
    if (match.kind === "domain") continue;
    if (match.kind === "phrase") continue;
    if (match.kind === "query") {
      lines.push({
        group: "payee",
        name: payee,
        resolution: "query",
        mark: "query",
        note: "may miss until pinned at /ops/logos",
      });
      continue;
    }
    lines.push({
      group: "payee",
      name: payee,
      resolution: "none",
      mark: "none",
      note: "letter tile until pinned at /ops/logos",
    });
  }
  for (const holding of plan.holdings) {
    const resolved = resolveHoldingLogo({
      symbol: holding.symbol,
      name: holding.name,
      isin: holding.isin,
      pricingTicker: holding.pricingTicker,
      assetClass: holding.assetClass,
    });
    const src = holdingLogoSrc(resolved);
    const mark = showcaseHoldingMark(resolved);
    if (resolved.kind === "initials" || resolved.kind === "none") {
      lines.push({
        group: "holding",
        name: `${holding.symbol} ${holding.name}`,
        resolution: resolved.kind,
        mark,
        note: "letter tile; stored lastPrice is set, live price was not fetched",
      });
      continue;
    }
    lines.push({
      group: "holding",
      name: `${holding.symbol} ${holding.name}`,
      resolution: resolved.kind,
      mark,
      note: src
        ? `mark ${src}; stored lastPrice ${holding.price}; live price was not fetched`
        : "mark resolved; live price was not fetched",
    });
  }
  return lines;
}

export function formatShowcaseLogoReport(plan: ShowcasePlan): string {
  const lines = showcaseLogoReport(plan);
  const header = [
    "Showcase logo resolution. No Logo.dev pin and no live price fetch.",
    "Letter tiles and unpinned queries are listed for /ops/logos at prod-run time.",
    "",
  ];
  const body = lines.map(
    (line) => `${line.group}\t${line.resolution}\t${line.name}\t${line.note}`,
  );
  return [...header, ...body, ""].join("\n");
}
