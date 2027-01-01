/**
 * Contracts, irregular variable spend, and seasonal/one-off events for the
 * Familie Sommer full-year 2026 book (Showcase Seed v2).
 * Uses approved common DE/EU bank and merchant labels (no real logos,
 * no "partner" or "official" wording; brand policy 2026-12-23).
 */

import { SHOWCASE } from "./showcase-tenant-config";
import {
  cents,
  dateOn,
  type Month,
  sid,
  splitCents,
} from "./showcase-tenant-plan-math";
import type {
  ShowcaseBooking,
  ShowcaseContract,
} from "./showcase-tenant-types";

export function fixedConsumptionCents(): number {
  const monthly =
    cents(SHOWCASE.mortgagePaymentEur) +
    cents(SHOWCASE.hausgeldEur) +
    cents(SHOWCASE.electricityEur) +
    cents(SHOWCASE.internetEur) +
    cents(SHOWCASE.mobileEur) * 2 +
    cents(SHOWCASE.rundfunkQuarterEur / 3) +
    cents(SHOWCASE.streamingVideoEur) +
    cents(SHOWCASE.streamingMusicEur) +
    cents(SHOWCASE.ticketEur) +
    cents(SHOWCASE.buEur) +
    cents(SHOWCASE.kitaEur) +
    cents(SHOWCASE.sportEur) +
    cents(SHOWCASE.accountFeeEur);
  const yearly =
    cents(SHOWCASE.kfzYearEur) +
    cents(SHOWCASE.kfzTaxYearEur) +
    cents(SHOWCASE.hausratYearEur);
  return monthly * 12 + yearly + cents(SHOWCASE.sportChannelEur) * 3;
}

export function buildContracts(): ShowcaseContract[] {
  const rows: Omit<ShowcaseContract, "id">[] = [
    {
      key: "mortgage",
      owner: "jan",
      name: "Deutsche Bank Baukredit",
      category: "Debt Repayment",
      kind: "loan",
      cadence: "monthly",
      status: "active",
      cents: cents(SHOWCASE.mortgagePaymentEur),
      accountKey: "giroJan",
      linkedLoanKey: "loan",
    },
    {
      key: "hausgeld",
      owner: "jan",
      name: "WEG Verwaltung Bergblick",
      category: "Utilities",
      kind: "rent",
      cadence: "monthly",
      status: "active",
      cents: cents(SHOWCASE.hausgeldEur),
      accountKey: "joint",
      linkedLoanKey: null,
    },
    {
      key: "power",
      owner: "jan",
      name: "Stadtwerke Neuberg Strom",
      category: "Utilities",
      kind: "utility",
      cadence: "monthly",
      status: "active",
      cents: cents(SHOWCASE.electricityEur),
      accountKey: "joint",
      linkedLoanKey: null,
    },
    {
      key: "internet",
      owner: "jan",
      name: "Telekom Internet",
      category: "Utilities",
      kind: "telecom",
      cadence: "monthly",
      status: "active",
      cents: cents(SHOWCASE.internetEur),
      accountKey: "joint",
      linkedLoanKey: null,
    },
    {
      key: "mobile",
      owner: "jan",
      name: "Vodafone Mobil",
      category: "Subscriptions",
      kind: "telecom",
      cadence: "monthly",
      status: "active",
      cents: cents(SHOWCASE.mobileEur) * 2,
      accountKey: "joint",
      linkedLoanKey: null,
    },
    {
      key: "rundfunk",
      owner: "jan",
      name: "Beitragsservice Rundfunk",
      category: "Fees",
      kind: "other",
      cadence: "quarterly",
      status: "active",
      cents: cents(SHOWCASE.rundfunkQuarterEur),
      accountKey: "joint",
      linkedLoanKey: null,
    },
    {
      key: "streamingVideo",
      owner: "jan",
      name: "Netflix",
      category: "Subscriptions",
      kind: "streaming",
      cadence: "monthly",
      status: "active",
      cents: cents(SHOWCASE.streamingVideoEur),
      accountKey: "joint",
      linkedLoanKey: null,
    },
    {
      key: "streamingMusic",
      owner: "jan",
      name: "Spotify",
      category: "Subscriptions",
      kind: "streaming",
      cadence: "monthly",
      status: "active",
      cents: cents(SHOWCASE.streamingMusicEur),
      accountKey: "joint",
      linkedLoanKey: null,
    },
    {
      key: "streamingFamily",
      owner: "jan",
      name: "FamilienStream",
      category: "Subscriptions",
      kind: "streaming",
      cadence: "monthly",
      status: "paused",
      cents: cents(SHOWCASE.streamingFamilyEur),
      accountKey: "joint",
      linkedLoanKey: null,
    },
    {
      key: "kfzTax",
      owner: "jan",
      name: "Bundeskasse Kfz-Steuer",
      category: "Transport",
      kind: "other",
      cadence: "yearly",
      status: "active",
      cents: cents(SHOWCASE.kfzTaxYearEur),
      accountKey: "giroJan",
      linkedLoanKey: null,
    },
    {
      key: "ticket",
      owner: "lena",
      name: "DB Deutschlandticket",
      category: "Transport",
      kind: "other",
      cadence: "monthly",
      status: "active",
      cents: cents(SHOWCASE.ticketEur),
      accountKey: "giroLena",
      linkedLoanKey: null,
    },
    {
      key: "kfz",
      owner: "jan",
      name: "Allianz Kfz-Versicherung",
      category: "Insurance",
      kind: "insurance",
      cadence: "yearly",
      status: "active",
      cents: cents(SHOWCASE.kfzYearEur),
      accountKey: "giroJan",
      linkedLoanKey: null,
    },
    {
      key: "hausrat",
      owner: "jan",
      name: "HUK Hausratversicherung",
      category: "Insurance",
      kind: "insurance",
      cadence: "yearly",
      status: "active",
      cents: cents(SHOWCASE.hausratYearEur),
      accountKey: "giroJan",
      linkedLoanKey: null,
    },
    {
      key: "bu",
      owner: "jan",
      name: "Allianz BU-Versicherung",
      category: "Insurance",
      kind: "insurance",
      cadence: "monthly",
      status: "active",
      cents: cents(SHOWCASE.buEur),
      accountKey: "giroJan",
      linkedLoanKey: null,
    },
    {
      key: "riester",
      owner: "lena",
      name: "ZukunftRente Basis",
      category: "Savings",
      kind: "other",
      cadence: "monthly",
      status: "active",
      cents: cents(SHOWCASE.riesterEur),
      accountKey: "giroLena",
      linkedLoanKey: null,
    },
    {
      key: "kita",
      owner: "jan",
      name: "Kita & Hort Sonnenschein",
      category: "Childcare & School",
      kind: "other",
      cadence: "monthly",
      status: "active",
      cents: cents(SHOWCASE.kitaEur),
      accountKey: "joint",
      linkedLoanKey: null,
    },
    {
      key: "sport",
      owner: "lena",
      name: "TSV Neuberg",
      category: "Entertainment & Sport",
      kind: "membership",
      cadence: "monthly",
      status: "active",
      cents: cents(SHOWCASE.sportEur),
      accountKey: "giroLena",
      linkedLoanKey: null,
    },
    {
      key: "sportChannel",
      owner: "jan",
      name: "Sportkanal Plus",
      category: "Subscriptions",
      kind: "streaming",
      cadence: "monthly",
      status: "ended",
      cents: cents(SHOWCASE.sportChannelEur),
      accountKey: "joint",
      linkedLoanKey: null,
    },
  ];
  return rows.map((row) => ({ ...row, id: sid(`contract:${row.key}`) }));
}

export function contractDue(contract: ShowcaseContract, month: Month): boolean {
  if (contract.status === "paused") return false;
  if (contract.key === "sportChannel") {
    return month.key <= "2026-03";
  }
  if (contract.cadence === "yearly") {
    // Classic German January bill wall (Scio v2 E1): Kfz + Kfz-Steuer + Haushalt in Jan.
    if (
      contract.key === "kfz" ||
      contract.key === "kfzTax" ||
      contract.key === "hausrat"
    ) {
      return month.month === 1;
    }
    return false;
  }
  if (contract.cadence === "quarterly") {
    return (
      month.month === 2 ||
      month.month === 5 ||
      month.month === 8 ||
      month.month === 11
    );
  }
  return true;
}

/**
 * Fixed debit day per contract: major standing orders (mortgage, Hausgeld, Kita,
 * power, internet, BU) post on day 1 right alongside Jan's regular day-1 salary
 * so payday does not create an artificial vertical sawtooth cliff.
 */
export function contractDueDay(contract: ShowcaseContract): number {
  if (
    contract.key === "mortgage" ||
    contract.key === "hausgeld" ||
    contract.key === "power" ||
    contract.key === "internet" ||
    contract.key === "bu" ||
    contract.key === "streamingVideo" ||
    contract.key === "streamingMusic"
  ) {
    return 1;
  }
  if (contract.key === "kfz") return 3;
  if (contract.key === "kfzTax") return 5;
  if (contract.key === "hausrat") return 7;
  if (
    contract.key === "kita" ||
    contract.key === "mobile" ||
    contract.key === "rundfunk" ||
    contract.key === "ticket" ||
    contract.key === "riester" ||
    contract.key === "sport"
  ) {
    return 15;
  }
  return 19;
}

/** Common DE/EU merchants as plain labels (Scio v2 spend shares; no real logos). */
const VARIABLE_PAYEES: Record<
  string,
  readonly { payee: string; accountKey: string }[]
> = {
  Groceries: [
    { payee: "REWE", accountKey: "joint" },
    { payee: "EDEKA", accountKey: "joint" },
    { payee: "ALDI", accountKey: "joint" },
    { payee: "LIDL", accountKey: "joint" },
    { payee: "Hofladen Neuberg", accountKey: "joint" },
    { payee: "Bäckerei Lindner", accountKey: "wallet" },
  ],
  Restaurants: [
    { payee: "Trattoria Bella Vista", accountKey: "card" },
    { payee: "Gasthaus Linde", accountKey: "card" },
    { payee: "Café Sonnenschein", accountKey: "walletLena" },
    { payee: "Bistro Stadtpark", accountKey: "wallet" },
  ],
  Transport: [
    { payee: "Aral", accountKey: "joint" },
    { payee: "Shell", accountKey: "joint" },
    { payee: "DB", accountKey: "joint" },
    { payee: "Parkhaus Mitte", accountKey: "joint" },
  ],
  Clothing: [
    { payee: "Zalando", accountKey: "card" },
    { payee: "Modehaus Kronberg", accountKey: "card" },
    { payee: "Schuhhaus Meister", accountKey: "joint" },
  ],
  "Home & Repairs": [
    { payee: "IKEA", accountKey: "joint" },
    { payee: "Heimwerker Zentrum", accountKey: "joint" },
    { payee: "MediaMarkt", accountKey: "card" },
    { payee: "Gartenmarkt Grün", accountKey: "joint" },
  ],
  "Health & Medical": [
    { payee: "Apotheke am Lindenplatz", accountKey: "joint" },
    { payee: "Optik Neuberg", accountKey: "joint" },
  ],
  "Entertainment & Sport": [
    { payee: "Amazon", accountKey: "card" },
    { payee: "Lichtspielhaus Neuberg", accountKey: "joint" },
    { payee: "Buchhandlung Buchfink", accountKey: "joint" },
  ],
  "Childcare & School": [
    { payee: "Amazon", accountKey: "joint" },
    { payee: "Schulbedarf Papierhaus", accountKey: "joint" },
    { payee: "Musikschule Neuberg", accountKey: "joint" },
  ],
  "Gifts & Events": [
    { payee: "Amazon", accountKey: "card" },
    { payee: "Buchhandlung Buchfink", accountKey: "joint" },
    { payee: "IKEA", accountKey: "joint" },
  ],
  Donations: [
    { payee: "Kinderhilfe Neuberg", accountKey: "joint" },
    { payee: "Bürgerstiftung Vor Ort", accountKey: "joint" },
  ],
  Miscellaneous: [
    { payee: "Amazon", accountKey: "card" },
    { payee: "MediaMarkt", accountKey: "card" },
    { payee: "Tierbedarf Neuberg", accountKey: "joint" },
  ],
  "Personal Care": [
    { payee: "dm", accountKey: "joint" },
    { payee: "Rossmann", accountKey: "joint" },
    { payee: "Friseur Haarwerk", accountKey: "joint" },
  ],
};

/**
 * Deterministic monthly intensity weights per category (12 months: Jan..Dec).
 * Mean across the 12 months is 1.00 so annual totals stay exact while individual
 * months vary realistically in amount, transaction count, and timing — and
 * discretionary categories skip quiet months (0.00).
 */
const MONTHLY_CATEGORY_WEIGHTS: Record<string, readonly number[]> = {
  // Groceries: steady staple, slightly lighter in summer holiday month, heavier in Dec
  Groceries: [
    1.12, 0.72, 0.76, 1.08, 1.04, 0.98, 1.15, 0.78, 1.02, 1.08, 0.77, 1.5,
  ],
  // Restaurants: heavier in spring/summer/Dec, quiet in Jan/Feb
  Restaurants: [
    0.5, 0.35, 0.4, 1.35, 1.25, 1.15, 1.9, 0.85, 0.95, 1.2, 0.4, 1.7,
  ],
  // Transport: fuel + DB varies with trips & seasons
  Transport: [
    1.15, 0.45, 0.5, 1.3, 1.05, 0.95, 1.75, 0.9, 0.95, 1.35, 0.55, 1.1,
  ],
  // Clothing: seasonal bursts (spring, back-to-school, winter), skips 3 quiet months
  Clothing: [1.4, 0, 0, 1.6, 1.1, 0.8, 1.5, 0, 1.4, 1.8, 0, 2.4],
  // Home & Repairs: lumpy projects, skips 4 months
  "Home & Repairs": [1.5, 0, 0, 1.8, 2.4, 0, 1.2, 0, 1.5, 2.2, 0, 1.4],
  // Health & Medical: irregular pharmacy/doctor months, skips 3 months
  "Health & Medical": [1.8, 1.5, 1.2, 0, 0.9, 0, 0.7, 0.8, 1.1, 1.6, 1.4, 1.0],
  // Entertainment & Sport: varies by season/school holidays
  "Entertainment & Sport": [
    1.1, 0.4, 0.45, 1.4, 1.2, 1.1, 2.0, 0.8, 0.9, 1.15, 0.4, 1.1,
  ],
  // Childcare & School: heavier in Sep (school start) & spring, lighter in Aug
  "Childcare & School": [
    0.85, 0.9, 1.0, 1.15, 0.95, 1.1, 0.75, 0.35, 1.95, 1.1, 0.95, 0.95,
  ],
  // Gifts & Events: birthdays & Dec peak, skips 4 months
  "Gifts & Events": [0, 0.8, 0, 1.4, 1.6, 1.2, 0, 0.9, 1.1, 0, 1.5, 3.5],
  // Donations: quarterly/year-end giving, skips 7 months
  Donations: [0, 0, 2.0, 0, 0, 2.0, 0, 0, 2.0, 0, 0, 6.0],
  // Miscellaneous: irregular one-offs, skips 3 months
  Miscellaneous: [0.8, 0, 1.35, 0.9, 1.6, 0, 1.1, 1.4, 0, 1.75, 1.5, 1.6],
  // Personal Care: drugstore every month, haircuts in between
  "Personal Care": [0.9, 0.8, 1.1, 0.9, 1.2, 0.9, 1.1, 0.8, 1.1, 0.9, 1.0, 1.3],
};

function hashSeed(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Irregular monthly variable spending: each category varies in monthly amount,
 * transaction count, payee mix, and posting day across 2026 (and discretionary
 * categories skip quiet months). Annual total stays calibrated to `scale`.
 */
export function bookVariable(
  month: Month,
  scale: number,
  push: (row: Omit<ShowcaseBooking, "id" | "owner">) => void,
): void {
  const categories = Object.entries(SHOWCASE.variableMonthlyEur);
  const mIdx = month.month - 1;
  const maxDay = Number(month.end.slice(-2));

  categories.forEach(([category, monthly], catIndex) => {
    const weights = MONTHLY_CATEGORY_WEIGHTS[category];
    const weight = weights?.[mIdx] ?? 1;
    let total = Math.round(cents(monthly) * scale * weight);
    if (category === "Groceries" && month.month === 12) {
      total += cents(SHOWCASE.seasonal.decemberGroceriesExtraEur);
    }
    if (total <= 0) return;

    const payees = VARIABLE_PAYEES[category] ?? [];
    if (payees.length === 0) return;

    const rand = mulberry32(hashSeed(`var:${month.key}:${category}`));

    // Lumpy, realistic German family ticket counts:
    // - Groceries: 4-5 weekly supermarket runs (80-180 EUR) + 1-2 smaller farm shop/bakery runs
    // - Discretionary categories: lumpy 1-3 larger bookings on irregular days so month shapes differ clearly.
    let txCount: number;
    if (category === "Groceries") {
      txCount = 5 + Math.floor(rand() * 3); // 5..7 runs (~80-180 EUR weekly shop + smaller farm shop/bakery)
    } else if (category === "Transport") {
      txCount = Math.max(2, Math.min(5, Math.round(total / 8_500))); // ~65-110 EUR fuel/DB
    } else if (category === "Restaurants") {
      txCount = Math.max(2, Math.min(4, Math.round(total / 6_500))); // ~40-90 EUR meals
    } else if (category === "Donations") {
      txCount = 1;
    } else if (weight >= 1.5) {
      txCount = 1 + Math.floor(rand() * 2); // 1-2 lumpy larger bills in heavy months
    } else if (weight <= 0.7) {
      txCount = 1;
    } else {
      txCount = 1 + Math.floor(rand() * 2); // 1-2 irregular bookings
    }

    const parts = splitCents(
      total,
      txCount,
      month.month * 17 + catIndex * 11 + Math.floor(rand() * 23),
    );

    // Match merchant to ticket size (e.g. small receipts to bakery/café/drugstore, larger to supermarkets/restaurants).
    const smallPayees = new Set([
      "Bäckerei Lindner",
      "Café Sonnenschein",
      "Bistro Stadtpark",
      "Parkhaus Mitte",
      "Hofladen Neuberg",
      "Optik Neuberg",
      "Tierbedarf Neuberg",
      "dm",
      "Rossmann",
    ]);
    const minIdx = parts.indexOf(Math.min(...parts));
    const pickPayee = (amountCents: number, index: number) => {
      if (category === "Groceries" && index === minIdx) {
        const bakery = payees.find((p) => p.payee === "Bäckerei Lindner");
        if (bakery) return bakery;
      }
      const preferSmall = amountCents <= 6_500;
      const smallPool = payees.filter((p) => smallPayees.has(p.payee));
      const mainPool = payees.filter((p) => !smallPayees.has(p.payee));
      const pool =
        preferSmall && smallPool.length > 0
          ? smallPool
          : mainPool.length > 0
            ? mainPool
            : payees;
      return pool[Math.floor(rand() * pool.length)] ?? payees[0];
    };

    // Pick truly irregular posting days across 2..maxDay-1 (weekly rhythm for groceries,
    // lumpy random days for discretionary spend so month shapes clearly differ in depth & timing).
    const usedDays = new Set<number>();
    parts.forEach((amount, index) => {
      const payee = pickPayee(amount, index);
      if (!payee) return;
      let day: number;
      if (category === "Groceries") {
        const bandSize = Math.max(
          1,
          Math.floor((maxDay - 2) / Math.max(1, txCount)),
        );
        const bandStart = 2 + Math.min(maxDay - 3, index * bandSize);
        day = Math.min(
          maxDay - 1,
          bandStart + Math.floor(rand() * Math.max(1, bandSize)),
        );
      } else {
        day = 2 + Math.floor(rand() * Math.max(1, maxDay - 2));
      }
      for (let tries = 0; tries < 12 && usedDays.has(day); tries += 1) {
        day = 2 + ((day + 3 + index) % Math.max(1, maxDay - 2));
      }
      if (
        (payee.accountKey === "wallet" || payee.accountKey === "walletLena") &&
        day < 5
      ) {
        day = 5 + (day % 6);
      }
      usedDays.add(day);
      push({
        accountKey: payee.accountKey,
        date: dateOn(month, day),
        payee: payee.payee,
        cents: amount,
        flow: "expense",
        category,
        contractKey: null,
        transferPairId: null,
      });
    });
  });
}

export function bookSeason(
  month: Month,
  push: (row: Omit<ShowcaseBooking, "id" | "owner">) => void,
): void {
  // Jan: Annual heating / Nebenkosten true-up (380 €) on top of annual insurance bill wall.
  if (month.key === "2026-01") {
    push({
      accountKey: "joint",
      date: dateOn(month, 16),
      payee: "Stadtwerke Neuberg Heizung",
      cents: cents(SHOWCASE.seasonal.heatingTrueUpEur),
      flow: "expense",
      category: "Utilities",
      contractKey: null,
      transferPairId: null,
    });
  }
  // Apr: Spring heating/plumbing maintenance & Nebenkosten true-up (780 €).
  if (month.key === "2026-04") {
    push({
      accountKey: "joint",
      date: dateOn(month, 9),
      payee: "Handwerksbetrieb Meister Sanitär",
      cents: cents(SHOWCASE.seasonal.houseMaintenanceEur),
      flow: "expense",
      category: "Home & Repairs",
      contractKey: null,
      transferPairId: null,
    });
  }
  // Apr: Easter family trip (5 days, 680 €).
  if (month.key === "2026-04") {
    push({
      accountKey: "card",
      date: dateOn(month, 6),
      payee: "Ferienhaus Südtirol",
      cents: cents(SHOWCASE.seasonal.springHolidayEur),
      flow: "expense",
      category: "Traveling",
      contractKey: null,
      transferPairId: null,
    });
    push({
      accountKey: "joint",
      date: dateOn(month, 4),
      payee: "DB",
      cents: cents(SHOWCASE.seasonal.springTrainEur),
      flow: "expense",
      category: "Traveling",
      contractKey: null,
      transferPairId: null,
    });
  }
  // May: Modest renovation + IKEA furniture refresh (1,270 €, spread across two weeks).
  if (month.key === "2026-05") {
    push({
      accountKey: "card",
      date: dateOn(month, 9),
      payee: "IKEA",
      cents: cents(SHOWCASE.seasonal.renovationIkeaEur),
      flow: "expense",
      category: "Home & Repairs",
      contractKey: null,
      transferPairId: null,
    });
    push({
      accountKey: "joint",
      date: dateOn(month, 22),
      payee: "Heimwerker Zentrum",
      cents: cents(SHOWCASE.seasonal.renovationHardwareEur),
      flow: "expense",
      category: "Home & Repairs",
      contractKey: null,
      transferPairId: null,
    });
  }
  // Jun: Summer holiday deposit (1,050 €, partially offset by +850 € Urlaubsgeld).
  if (month.key === "2026-06") {
    push({
      accountKey: "card",
      date: dateOn(month, 12),
      payee: "Reiseportal Nord",
      cents: cents(SHOWCASE.seasonal.summerBookingEur),
      flow: "expense",
      category: "Traveling",
      contractKey: null,
      transferPairId: null,
    });
  }
  // Jul/Aug: Main summer family holiday (2,450 € spread across Jul & Aug).
  if (month.key === "2026-07") {
    push({
      accountKey: "card",
      date: dateOn(month, 18),
      payee: "Reiseportal Nord",
      cents: cents(SHOWCASE.seasonal.summerHolidayJulEur),
      flow: "expense",
      category: "Traveling",
      contractKey: null,
      transferPairId: null,
    });
  }
  if (month.key === "2026-08") {
    push({
      accountKey: "card",
      date: dateOn(month, 7),
      payee: "Reiseportal Nord",
      cents: cents(SHOWCASE.seasonal.summerHolidayAugEur),
      flow: "expense",
      category: "Traveling",
      contractKey: null,
      transferPairId: null,
    });
    push({
      accountKey: "joint",
      date: dateOn(month, 11),
      payee: "Aral",
      cents: cents(SHOWCASE.seasonal.holidayFuelEur),
      flow: "expense",
      category: "Transport",
      contractKey: null,
      transferPairId: null,
    });
    push({
      accountKey: "card",
      date: dateOn(month, 14),
      payee: "Shell",
      cents: cents(SHOWCASE.seasonal.autobahnEur),
      flow: "expense",
      category: "Traveling",
      contractKey: null,
      transferPairId: null,
    });
  }
  // Sep: Private car sale (+9,500 €) and replacement used family car (-11,200 €) on the same
  // settlement date so cash reflects the realistic -1,700 € upgrade without an artificial +9.5k spike.
  if (month.key === "2026-09") {
    push({
      accountKey: "giroJan",
      date: dateOn(month, 12),
      payee: "Privatverkauf Gebrauchtwagen",
      cents: cents(SHOWCASE.carTrade.saleProceedsEur),
      flow: "income",
      category: "Asset Sale Proceeds",
      contractKey: null,
      transferPairId: null,
    });
    push({
      accountKey: "giroJan",
      date: dateOn(month, 12),
      payee: "Autohaus Neuberg Gebrauchtwagen",
      cents: cents(SHOWCASE.carTrade.replacementCostEur),
      flow: "expense",
      category: "Transport",
      contractKey: null,
      transferPairId: null,
    });
  }
  // Oct: Car repair + TÜV (780 €), larger electronics purchase (MediaMarkt 840 €), autumn trip (460 €).
  if (month.key === "2026-10") {
    push({
      accountKey: "joint",
      date: dateOn(month, 9),
      payee: "Autohaus Neuberg Werkstatt",
      cents: cents(SHOWCASE.seasonal.carRepairEur),
      flow: "expense",
      category: "Transport",
      contractKey: null,
      transferPairId: null,
    });
    push({
      accountKey: "card",
      date: dateOn(month, 17),
      payee: "MediaMarkt",
      cents: cents(SHOWCASE.seasonal.largerPurchaseEur),
      flow: "expense",
      category: "Home & Repairs",
      contractKey: null,
      transferPairId: null,
    });
    push({
      accountKey: "card",
      date: dateOn(month, 23),
      payee: "DB",
      cents: cents(SHOWCASE.seasonal.autumnTripEur),
      flow: "expense",
      category: "Traveling",
      contractKey: null,
      transferPairId: null,
    });
  }
  // Dec: Christmas gift peak (920 € spread across Dec 5–20) + winter family trip (280 €).
  if (month.key === "2026-12") {
    const giftParts = splitCents(cents(SHOWCASE.seasonal.christmasEur), 4, 29);
    const giftMerchants = [
      { payee: "Amazon", accountKey: "card", day: 6 },
      { payee: "MediaMarkt", accountKey: "card", day: 11 },
      { payee: "Zalando", accountKey: "card", day: 16 },
      { payee: "IKEA", accountKey: "joint", day: 20 },
    ];
    giftParts.forEach((amount, idx) => {
      const m = giftMerchants[idx] ?? giftMerchants[0];
      if (!m) return;
      push({
        accountKey: m.accountKey,
        date: dateOn(month, m.day),
        payee: m.payee,
        cents: amount,
        flow: "expense",
        category: "Gifts & Events",
        contractKey: null,
        transferPairId: null,
      });
    });
    push({
      accountKey: "joint",
      date: dateOn(month, 26),
      payee: "DB",
      cents: cents(SHOWCASE.seasonal.winterTripEur),
      flow: "expense",
      category: "Traveling",
      contractKey: null,
      transferPairId: null,
    });
  }
}
