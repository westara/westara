/**
 * Plan cleanup of orphan WKN-shaped user_instruments after Symbol remap.
 * e.g. 722713 instrument left behind when trades remapped to MSTR.
 */

import {
  normalizeInstrumentSymbol,
  parseOptionalIsin,
  parseOptionalWkn,
} from "@/lib/captain/pricing/instrument-shared";
import { classifyIdentifier } from "@/lib/captain/pricing/pricing-ticker-shared";
import {
  knownTickerForWkn,
  knownWknForSymbol,
} from "@/lib/captain/pricing/wkn-ticker-shared";

export type OrphanInstrumentRef = {
  symbol: string;
  name?: string | null;
  wkn?: string | null;
  isin?: string | null;
  pricingTicker?: string | null;
  assetClass?: string | null;
  coingeckoId?: string | null;
};

export type OrphanWknMergePatch = {
  /** Absolute next values for the canonical instrument (always set when merging). */
  isin: string | null;
  wkn: string | null;
  pricingTicker: string;
  name: string | null;
  coingeckoId: string | null;
  assetClass: string | null;
};

export type OrphanWknCleanupAction =
  | {
      kind: "merge_delete";
      orphanSymbol: string;
      targetSymbol: string;
      patchTarget: OrphanWknMergePatch;
    }
  | {
      kind: "rename";
      fromSymbol: string;
      toSymbol: string;
    };

function wknForInstrument(inst: OrphanInstrumentRef): string | null {
  const sym = normalizeInstrumentSymbol(inst.symbol);
  return (
    parseOptionalWkn(inst.wkn) ??
    (classifyIdentifier(sym) === "wkn" ? parseOptionalWkn(sym) : null)
  );
}

function instrumentSharesIdentity(
  other: OrphanInstrumentRef,
  wkn: string,
  orphanIsin: string | null,
): boolean {
  const otherSym = normalizeInstrumentSymbol(other.symbol);
  const otherWkn = wknForInstrument(other) ?? knownWknForSymbol(otherSym);
  if (otherWkn === wkn) return true;
  const otherIsin = parseOptionalIsin(other.isin);
  return Boolean(orphanIsin && otherIsin && orphanIsin === otherIsin);
}

/** Prefer a live nickname over a catalog ticker for the same security. */
export function resolveCanonicalSymbolForWknInstrument(
  inst: OrphanInstrumentRef,
  instruments: readonly OrphanInstrumentRef[],
): string | null {
  const sym = normalizeInstrumentSymbol(inst.symbol);
  const wkn = wknForInstrument(inst);
  if (!wkn) return null;
  const orphanIsin = parseOptionalIsin(inst.isin);

  for (const other of instruments) {
    const otherSym = normalizeInstrumentSymbol(other.symbol);
    if (!otherSym || otherSym === sym) continue;
    if (!instrumentSharesIdentity(other, wkn, orphanIsin)) continue;
    if (classifyIdentifier(otherSym) === "symbol") return otherSym;
  }

  const known = knownTickerForWkn(wkn);
  if (known && known !== sym) return known;

  return null;
}

function listingIsUsable(ticker: string | null | undefined): boolean {
  const t = ticker?.trim() ?? "";
  if (!t) return false;
  // Never keep WKN/ISIN as the live feed code.
  const local = t.includes(":")
    ? (t.split(":").pop() ?? t)
    : t.includes(".")
      ? t.slice(0, t.lastIndexOf("."))
      : t;
  const kind = classifyIdentifier(local.trim().toUpperCase());
  return kind !== "wkn" && kind !== "isin";
}

function mergePatchFrom(
  target: OrphanInstrumentRef,
  orphan: OrphanInstrumentRef,
): OrphanWknMergePatch {
  const orphanSym = normalizeInstrumentSymbol(orphan.symbol);
  const isin =
    parseOptionalIsin(target.isin) ?? parseOptionalIsin(orphan.isin) ?? null;
  const wkn =
    parseOptionalWkn(target.wkn) ??
    parseOptionalWkn(orphan.wkn) ??
    parseOptionalWkn(orphanSym) ??
    null;

  const pricingTicker = listingIsUsable(target.pricingTicker)
    ? (target.pricingTicker?.trim() ?? "")
    : listingIsUsable(orphan.pricingTicker)
      ? (orphan.pricingTicker?.trim() ?? "")
      : target.pricingTicker?.trim() ||
        orphan.pricingTicker?.trim() ||
        normalizeInstrumentSymbol(target.symbol);

  return {
    isin,
    wkn,
    pricingTicker,
    name: target.name?.trim() || orphan.name?.trim() || null,
    coingeckoId:
      target.coingeckoId?.trim() || orphan.coingeckoId?.trim() || null,
    assetClass: target.assetClass ?? orphan.assetClass ?? null,
  };
}

/**
 * Instruments whose Symbol is still a WKN and no longer appear in live
 * transactions/holdings — merge into the captain ticker or rename.
 */
export function planOrphanWknInstrumentCleanup(input: {
  instruments: readonly OrphanInstrumentRef[];
  /** Distinct symbols still referenced by transactions and/or holdings. */
  liveSymbols: Iterable<string>;
}): OrphanWknCleanupAction[] {
  const live = new Set<string>();
  for (const raw of input.liveSymbols) {
    const s = normalizeInstrumentSymbol(raw);
    if (s) live.add(s);
  }

  const bySymbol = new Map(
    input.instruments.map((i) => [normalizeInstrumentSymbol(i.symbol), i]),
  );

  const actions: OrphanWknCleanupAction[] = [];
  const claimed = new Set<string>();

  for (const inst of input.instruments) {
    const sym = normalizeInstrumentSymbol(inst.symbol);
    if (!sym || claimed.has(sym)) continue;
    // Only WKN-shaped portfolio keys become orphan candidates.
    if (classifyIdentifier(sym) !== "wkn") continue;
    // Still live in logbook/fleet — keep.
    if (live.has(sym)) continue;

    const target = resolveCanonicalSymbolForWknInstrument(
      inst,
      input.instruments,
    );
    if (!target || target === sym) continue;

    claimed.add(sym);
    const targetInst = bySymbol.get(target);
    if (targetInst) {
      actions.push({
        kind: "merge_delete",
        orphanSymbol: sym,
        targetSymbol: target,
        patchTarget: mergePatchFrom(targetInst, inst),
      });
    } else {
      // No captain instrument yet — rename the WKN row onto the catalog ticker.
      actions.push({
        kind: "rename",
        fromSymbol: sym,
        toSymbol: target,
      });
    }
  }

  return actions;
}
