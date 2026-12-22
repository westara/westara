/**
 * Contracts and variable spend for the Familie Sommer book.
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
    cents(SHOWCASE.netflixEur) +
    cents(SHOWCASE.spotifyEur) +
    cents(SHOWCASE.ticketEur) +
    cents(SHOWCASE.buEur) +
    cents(SHOWCASE.kitaEur) +
    cents(SHOWCASE.sportEur) +
    cents(SHOWCASE.accountFeeEur);
  const yearly =
    cents(SHOWCASE.kfzYearEur) +
    cents(SHOWCASE.primeYearEur) +
    cents(SHOWCASE.hausratYearEur);
  return monthly * 12 + yearly + cents(SHOWCASE.skyEur) * 5;
}

export function buildContracts(): ShowcaseContract[] {
  const rows: Omit<ShowcaseContract, "id">[] = [
    {
      key: "mortgage",
      owner: "jan",
      name: "Sparkasse",
      category: "Rent",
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
      name: "Hausgeld WEG",
      category: "Rent",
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
      name: "E.ON",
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
      name: "Telekom",
      category: "Utilities",
      kind: "telecom",
      cadence: "monthly",
      status: "active",
      cents: cents(SHOWCASE.internetEur),
      accountKey: "joint",
      linkedLoanKey: null,
    },
    {
      key: "o2",
      owner: "jan",
      name: "O2",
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
      name: "Rundfunkbeitrag",
      category: "Fees",
      kind: "other",
      cadence: "quarterly",
      status: "active",
      cents: cents(SHOWCASE.rundfunkQuarterEur),
      accountKey: "joint",
      linkedLoanKey: null,
    },
    {
      key: "netflix",
      owner: "jan",
      name: "Netflix",
      category: "Subscriptions",
      kind: "streaming",
      cadence: "monthly",
      status: "active",
      cents: cents(SHOWCASE.netflixEur),
      accountKey: "joint",
      linkedLoanKey: null,
    },
    {
      key: "spotify",
      owner: "jan",
      name: "Spotify",
      category: "Subscriptions",
      kind: "streaming",
      cadence: "monthly",
      status: "active",
      cents: cents(SHOWCASE.spotifyEur),
      accountKey: "joint",
      linkedLoanKey: null,
    },
    {
      key: "disney",
      owner: "jan",
      name: "Disney+",
      category: "Subscriptions",
      kind: "streaming",
      cadence: "monthly",
      status: "paused",
      cents: cents(SHOWCASE.disneyEur),
      accountKey: "joint",
      linkedLoanKey: null,
    },
    {
      key: "prime",
      owner: "jan",
      name: "Amazon",
      category: "Subscriptions",
      kind: "streaming",
      cadence: "yearly",
      status: "active",
      cents: cents(SHOWCASE.primeYearEur),
      accountKey: "joint",
      linkedLoanKey: null,
    },
    {
      key: "ticket",
      owner: "lena",
      name: "Deutschlandticket",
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
      name: "HUK-COBURG",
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
      name: "Allianz",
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
      name: "Allianz",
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
      name: "UniProfiRente",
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
      name: "Kita Stadt Fürth",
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
      name: "Urban Sports Club urbansportsclub.com",
      category: "Entertainment & Sport",
      kind: "membership",
      cadence: "monthly",
      status: "active",
      cents: cents(SHOWCASE.sportEur),
      accountKey: "giroLena",
      linkedLoanKey: null,
    },
    {
      key: "sky",
      owner: "jan",
      name: "Sky",
      category: "Subscriptions",
      kind: "streaming",
      cadence: "monthly",
      status: "ended",
      cents: cents(SHOWCASE.skyEur),
      accountKey: "joint",
      linkedLoanKey: null,
    },
  ];
  return rows.map((row) => ({ ...row, id: sid(`contract:${row.key}`) }));
}

export function contractDue(contract: ShowcaseContract, month: Month): boolean {
  if (contract.status === "paused") return false;
  if (contract.key === "sky") {
    return month.key <= "2026-03";
  }
  if (contract.cadence === "yearly") {
    if (contract.key === "kfz") return month.month === 1;
    if (contract.key === "prime") return month.month === 2;
    if (contract.key === "hausrat") return month.month === 3;
    return false;
  }
  if (contract.cadence === "quarterly") {
    return (
      month.month === 11 ||
      month.month === 2 ||
      month.month === 5 ||
      month.month === 8
    );
  }
  return true;
}

const VARIABLE_PAYEES: Record<
  string,
  readonly { payee: string; accountKey: string }[]
> = {
  Groceries: [
    { payee: "REWE", accountKey: "joint" },
    { payee: "EDEKA", accountKey: "joint" },
    { payee: "ALDI", accountKey: "joint" },
    { payee: "Lidl", accountKey: "joint" },
    { payee: "Kaufland", accountKey: "joint" },
    { payee: "dm", accountKey: "joint" },
    { payee: "Rossmann", accountKey: "joint" },
    { payee: "Bäckerei", accountKey: "wallet" },
  ],
  Restaurants: [
    { payee: "Lieferando", accountKey: "card" },
    { payee: "McDonald's", accountKey: "card" },
    { payee: "Vapiano", accountKey: "card" },
    { payee: "Pizzeria", accountKey: "wallet" },
  ],
  Transport: [
    { payee: "Aral", accountKey: "joint" },
    { payee: "Shell", accountKey: "joint" },
    { payee: "ADAC", accountKey: "joint" },
    { payee: "DB Fernverkehr db.de", accountKey: "joint" },
  ],
  Clothing: [
    { payee: "Zalando", accountKey: "card" },
    { payee: "H&M", accountKey: "card" },
    { payee: "C&A", accountKey: "joint" },
    { payee: "Deichmann", accountKey: "joint" },
  ],
  "Home & Repairs": [
    { payee: "IKEA", accountKey: "joint" },
    { payee: "OBI", accountKey: "joint" },
    { payee: "Bauhaus", accountKey: "joint" },
    { payee: "MediaMarkt", accountKey: "joint" },
  ],
  "Health & Medical": [{ payee: "DocMorris", accountKey: "joint" }],
  "Entertainment & Sport": [
    { payee: "Decathlon", accountKey: "joint" },
    { payee: "CineStar", accountKey: "joint" },
    { payee: "Thalia", accountKey: "joint" },
  ],
  "Childcare & School": [
    { payee: "myToys", accountKey: "joint" },
    { payee: "Thalia", accountKey: "joint" },
    { payee: "Musikschule", accountKey: "joint" },
  ],
  "Gifts & Events": [
    { payee: "Amazon", accountKey: "joint" },
    { payee: "Thalia", accountKey: "joint" },
  ],
  Donations: [
    { payee: "UNICEF", accountKey: "joint" },
    { payee: "Deutsches Rotes Kreuz drk.de", accountKey: "joint" },
  ],
  Miscellaneous: [
    { payee: "PayPal paypal.com", accountKey: "joint" },
    { payee: "Amazon", accountKey: "joint" },
  ],
};

export function bookVariable(
  month: Month,
  scale: number,
  push: (row: Omit<ShowcaseBooking, "id" | "owner">) => void,
): void {
  for (const [category, monthly] of Object.entries(
    SHOWCASE.variableMonthlyEur,
  )) {
    let total = Math.round(cents(monthly) * scale);
    if (category === "Groceries" && month.month === 12) {
      total += cents(SHOWCASE.seasonal.decemberGroceriesExtraEur);
    }
    const payees = VARIABLE_PAYEES[category] ?? [];
    const parts = splitCents(
      total,
      Math.min(4, payees.length),
      month.month + category.length,
    );
    parts.forEach((amount, index) => {
      const payee = payees[(month.month + index) % payees.length];
      if (!payee) return;
      push({
        accountKey: payee.accountKey,
        date: dateOn(month, 8 + index * 4),
        payee: payee.payee,
        cents: amount,
        flow: "expense",
        category,
        contractKey: null,
        transferPairId: null,
      });
    });
  }
}

export function bookSeason(
  month: Month,
  push: (row: Omit<ShowcaseBooking, "id" | "owner">) => void,
): void {
  if (month.key === "2026-05") {
    push({
      accountKey: "card",
      date: dateOn(month, 20),
      payee: "Booking.com",
      cents: cents(SHOWCASE.seasonal.bookingEur),
      flow: "expense",
      category: "Traveling",
      contractKey: null,
      transferPairId: null,
    });
    push({
      accountKey: "joint",
      date: dateOn(month, 21),
      payee: "DB Fernverkehr db.de",
      cents: cents(SHOWCASE.seasonal.dbEur),
      flow: "expense",
      category: "Traveling",
      contractKey: null,
      transferPairId: null,
    });
  }
  if (month.key === "2026-08") {
    push({
      accountKey: "card",
      date: dateOn(month, 8),
      payee: "TUI",
      cents: cents(SHOWCASE.seasonal.tuiEur),
      flow: "expense",
      category: "Traveling",
      contractKey: null,
      transferPairId: null,
    });
    push({
      accountKey: "joint",
      date: dateOn(month, 9),
      payee: "Aral",
      cents: cents(SHOWCASE.seasonal.holidayFuelEur),
      flow: "expense",
      category: "Transport",
      contractKey: null,
      transferPairId: null,
    });
    push({
      accountKey: "joint",
      date: dateOn(month, 16),
      payee: "Autobahn",
      cents: cents(SHOWCASE.seasonal.autobahnEur),
      flow: "expense",
      category: "Transport",
      contractKey: null,
      transferPairId: null,
    });
  }
  if (month.key === "2026-09") {
    push({
      accountKey: "card",
      date: dateOn(month, 14),
      payee: "Zalando",
      cents: cents(SHOWCASE.zalandoRefundEur),
      flow: "income",
      category: "Refunds",
      contractKey: null,
      transferPairId: null,
    });
  }
  if (month.month === 12) {
    const gifts = splitCents(cents(SHOWCASE.seasonal.christmasEur), 3, 12);
    const payees = ["Amazon", "Thalia", "myToys"];
    gifts.forEach((amount, index) => {
      push({
        accountKey: "joint",
        date: dateOn(month, 12 + index),
        payee: payees[index] ?? "Amazon",
        cents: amount,
        flow: "expense",
        category: index === 2 ? "Childcare & School" : "Gifts & Events",
        contractKey: null,
        transferPairId: null,
      });
    });
  }
}
