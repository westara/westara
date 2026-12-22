/**
 * Quoted precious-metal class. Certificates and ETCs stay holdings.
 * The Klasse is read-time only — asset_class and market AUM do not change.
 * Physical coins and bars are Sachwerte, not this classifier.
 */

import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import { isBitcoinAssetClass } from "@/lib/captain/core/asset-class-shared";

export const PRECIOUS_METALS = [
  "gold",
  "silver",
  "platinum",
  "palladium",
  "other",
] as const;

export type PreciousMetal = (typeof PRECIOUS_METALS)[number];

export const PRECIOUS_METAL_FORMS = [
  "physical_coin",
  "physical_bar",
  "certificate_etc",
  "other",
] as const;

export type PreciousMetalForm = (typeof PRECIOUS_METAL_FORMS)[number];

export const PHYSICAL_PRECIOUS_METAL_FORMS = [
  "physical_coin",
  "physical_bar",
  "other",
] as const;

export type PhysicalPreciousMetalForm =
  (typeof PHYSICAL_PRECIOUS_METAL_FORMS)[number];

export const PRECIOUS_METAL_ALLOCATION_KEY = "precious_metals" as const;

export type PreciousMetalClass = {
  metal: PreciousMetal;
  form: "certificate_etc";
};

/**
 * Physically backed ETC / certificate ISINs.
 * Gold lines from the Börse Düsseldorf gold-ETC list and justETF (2026-10).
 * Silver, platinum, and palladium are the issuer siblings checked the same way.
 * Miner shares and miner ETFs are absent on purpose.
 */
const PRECIOUS_METAL_ISIN_METAL: Readonly<Record<string, PreciousMetal>> = {
  DE000A0S9GB0: "gold",
  DE000EWG2LD7: "gold",
  DE000EWG0LD1: "gold",
  DE000EWG4CR2: "gold",
  DE000EWG4TR6: "gold",
  DE000EWG1DG9: "gold",
  DE000TMG0LD6: "gold",
  JE00B1VS3770: "gold",
  JE00B588CD74: "gold",
  JE00B8DFY052: "gold",
  JE00BN2CJ301: "gold",
  IE00B4ND3602: "gold",
  IE0009JOT9U1: "gold",
  IE00B579F325: "gold",
  XS2183935274: "gold",
  FR0013416716: "gold",
  DE000A1E0HR8: "gold",
  DE000A1EK0G3: "gold",
  DE000A2T0VU5: "gold",
  DE000A2T5DZ1: "gold",
  GB00B00FHZ82: "gold",
  XS2115336336: "gold",
  XS2892963286: "gold",
  XS2265368097: "gold",
  JE00B1VS3333: "silver",
  IE00B4NCWG09: "silver",
  JE00B1VS2W53: "platinum",
  JE00B1VS3002: "palladium",
};

const MINER_NAME =
  /\b(miners?|mining|minen|royalt(?:y|ies)|streaming|newmont|barrick|agnico|franco[-\s]?nevada|wheaton)\b/i;

const ETC_SIGNAL =
  /\betc\b|xetra[-\s]?gold|euwax\s+gold|physical\s+(?:gold|silver|platinum|palladium)|physisch\w*\s+(?:gold|silber|platin|palladium)/i;

const METAL_IN_NAME: ReadonlyArray<readonly [PreciousMetal, RegExp]> = [
  ["palladium", /\b(?:palladium|pallad)\b/i],
  ["platinum", /\b(?:platinum|platin)\b/i],
  ["silver", /\b(?:silver|silber)\b/i],
  ["gold", /\bgold\b/i],
];

export function normalizePreciousMetalIsin(
  isin: string | null | undefined,
): string | null {
  const compact = isin?.replace(/[\s-]+/g, "").toUpperCase() ?? "";
  if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(compact)) return null;
  return compact;
}

function metalFromName(name: string): PreciousMetal | null {
  const hits = METAL_IN_NAME.filter(([, pattern]) => pattern.test(name)).map(
    ([metal]) => metal,
  );
  if (hits.length === 1) return hits[0] ?? null;
  if (hits.length > 1) return "other";
  return null;
}

/**
 * Certificate / ETC class for a fleet row. Null keeps the listing class
 * (Aktien or ETF). Cash, Bitcoin, and miner names never match.
 * A ticker of GOLD alone is not enough.
 */
export function preciousMetalClassFromInstrument(input: {
  isin?: string | null;
  name?: string | null;
  assetClass?: string | null;
  symbol?: string | null;
}): PreciousMetalClass | null {
  const assetClass = input.assetClass?.trim().toLowerCase() ?? "";
  if (assetClass === "cash" || isBitcoinAssetClass(assetClass)) return null;
  const symbol = input.symbol?.trim() ?? "";
  if (symbol && isBtcSymbol(symbol)) return null;

  const isin = normalizePreciousMetalIsin(input.isin);
  if (isin && PRECIOUS_METAL_ISIN_METAL[isin]) {
    return {
      metal: PRECIOUS_METAL_ISIN_METAL[isin],
      form: "certificate_etc",
    };
  }

  const name = input.name?.trim() ?? "";
  if (!name || MINER_NAME.test(name) || !ETC_SIGNAL.test(name)) return null;
  const metal = metalFromName(name);
  if (!metal) return null;
  return { metal, form: "certificate_etc" };
}

export function isPreciousMetal(value: string): value is PreciousMetal {
  return (PRECIOUS_METALS as readonly string[]).includes(value);
}

export function isPhysicalPreciousMetalForm(
  value: string,
): value is PhysicalPreciousMetalForm {
  return (PHYSICAL_PRECIOUS_METAL_FORMS as readonly string[]).includes(value);
}
