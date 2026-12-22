import { createHash } from "node:crypto";

import { demoBookRows } from "./build-books";
import { demoId } from "./ids";
import type {
  DemoActual,
  DemoDataset,
  DemoExpectedTotals,
  DemoHousehold,
  DemoHouseholdId,
  DemoUser,
} from "./types";
import {
  DEMO_CLOCK_ISO,
  DEMO_DATASET_VERSION,
  demoDay,
  demoInstant,
} from "./version";

const SECRET_PLACEHOLDER = "demo-rejected-key" as const;

/** Family book before and after the 500.000 home, its Kredit, and the two loans. */
export const DEMO_FAMILY_EXPECTED_TOTALS = {
  householdId: "family",
  netWorthBefore: 272_000,
  netWorth: 452_000,
  netWorthDelta: 180_000,
  propertyNet: 200_000,
  debts: 20_000,
  restschuld: 300_000,
} as const satisfies DemoExpectedTotals;

function userId(email: string): string {
  return demoId(`user:${email}`);
}

function hh(id: DemoHouseholdId): string {
  return demoId(`household:${id}`);
}

function inviteTokenHash(email: string): string {
  return createHash("sha256").update(`demo-invite:${email}`).digest("hex");
}

function household(row: Omit<DemoHousehold, "householdUuid">): DemoHousehold {
  return { ...row, householdUuid: hh(row.id) };
}

function user(row: Omit<DemoUser, "id">): DemoUser {
  return { ...row, id: userId(row.email) };
}

function actual(
  householdId: DemoHouseholdId,
  key: string,
  row: Omit<DemoActual, "id" | "key" | "householdId">,
): DemoActual {
  return {
    ...row,
    key,
    id: demoId(`actual:${householdId}:${key}`),
    householdId,
  };
}

export function buildDemoDataset(): DemoDataset {
  const households: DemoHousehold[] = [
    household({
      id: "empty-free",
      name: "Tomt demo",
      ownerEmail: "demo-empty@example.com",
      planId: "saas_free",
      billingMode: "subscription",
      subscriptionStatus: null,
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      signupTrialUsedAt: null,
      currentPeriodEnd: null,
      compedUntil: null,
      compedNote: null,
      aiAutoDisabled: false,
      illiquidEnabled: false,
      contractsEnabled: false,
    }),
    household({
      id: "solo-trial",
      name: "Trial Demo",
      ownerEmail: "demo-solo-trial@example.com",
      planId: "saas_pro",
      billingMode: "trial",
      subscriptionStatus: "trialing",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      signupTrialUsedAt: null,
      currentPeriodEnd: demoInstant(3),
      compedUntil: null,
      compedNote: null,
      aiAutoDisabled: false,
      illiquidEnabled: false,
      contractsEnabled: false,
    }),
    household({
      id: "solo-paid",
      name: "Müller-Demo",
      ownerEmail: "demo-solo-paid@example.com",
      planId: "saas_pro",
      billingMode: "subscription",
      subscriptionStatus: "active",
      stripeCustomerId: "cus_demo_solo",
      stripeSubscriptionId: "sub_demo_solo",
      signupTrialUsedAt: demoInstant(-40),
      currentPeriodEnd: demoInstant(20),
      compedUntil: null,
      compedNote: null,
      aiAutoDisabled: false,
      illiquidEnabled: false,
      contractsEnabled: false,
    }),
    household({
      id: "solo-canceled",
      name: "Annullato",
      ownerEmail: "demo-solo-canceled@example.com",
      planId: "saas_free",
      billingMode: "subscription",
      subscriptionStatus: "canceled",
      stripeCustomerId: "cus_demo_canceled",
      stripeSubscriptionId: null,
      signupTrialUsedAt: demoInstant(-60),
      currentPeriodEnd: demoInstant(-5),
      compedUntil: null,
      compedNote: null,
      aiAutoDisabled: false,
      illiquidEnabled: true,
      contractsEnabled: false,
    }),
    household({
      id: "family",
      name: "Demo huishouden",
      ownerEmail: "demo-family@example.com",
      planId: "saas_family",
      billingMode: "subscription",
      subscriptionStatus: "active",
      stripeCustomerId: "cus_demo_family",
      stripeSubscriptionId: "sub_demo_family",
      signupTrialUsedAt: demoInstant(-20),
      currentPeriodEnd: demoInstant(20),
      compedUntil: null,
      compedNote: null,
      aiAutoDisabled: false,
      illiquidEnabled: true,
      contractsEnabled: true,
    }),
    household({
      id: "edge-ai-off",
      name: "Krawędź",
      ownerEmail: "demo-edge@example.com",
      planId: "saas_family",
      billingMode: "comped",
      subscriptionStatus: "comped",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      signupTrialUsedAt: null,
      currentPeriodEnd: null,
      compedUntil: demoInstant(365),
      compedNote: "demo",
      aiAutoDisabled: true,
      illiquidEnabled: true,
      contractsEnabled: false,
    }),
  ];

  const users: DemoUser[] = [
    user({
      email: "demo-empty@example.com",
      name: "Tomt demo",
      locale: "da",
      householdId: "empty-free",
      role: "owner",
      totp: "off",
    }),
    user({
      email: "demo-solo-trial@example.com",
      name: "Trial Demo",
      locale: "en",
      householdId: "solo-trial",
      role: "owner",
      totp: "pending",
    }),
    user({
      email: "demo-solo-paid@example.com",
      name: "Müller-Demo",
      locale: "de",
      householdId: "solo-paid",
      role: "owner",
      totp: "on",
    }),
    user({
      email: "demo-solo-canceled@example.com",
      name: "Annullato",
      locale: "it",
      householdId: "solo-canceled",
      role: "owner",
      totp: "off",
    }),
    user({
      email: "demo-family@example.com",
      name: "Demo huishouden",
      locale: "nl",
      householdId: "family",
      role: "owner",
      totp: "off",
    }),
    user({
      email: "demo-family-2@example.com",
      name: "Démonstration très longue du siège trois pour la largeur",
      locale: "fr",
      householdId: "family",
      role: "member",
      totp: "off",
    }),
    user({
      email: "demo-family-3@example.com",
      name: "Δοκιμή",
      locale: "el",
      householdId: "family",
      role: "viewer",
      totp: "off",
    }),
    user({
      email: "demo-family-4@example.com",
      name: "Демо",
      locale: "ru",
      householdId: "family",
      role: "member",
      totp: "off",
    }),
    user({
      email: "demo-family-5@example.com",
      name: "Demostración",
      locale: "es",
      householdId: "family",
      role: "member",
      totp: "off",
    }),
    user({
      email: "demo-family-6@example.com",
      name: "Demonstração",
      locale: "pt",
      householdId: "family",
      role: "member",
      totp: "off",
    }),
    user({
      email: "demo-edge@example.com",
      name: "Krawędź",
      locale: "pl",
      householdId: "edge-ai-off",
      role: "owner",
      totp: "off",
    }),
  ];

  const { accounts, holdings, transactions } = demoBookRows();

  const dataset: DemoDataset = {
    version: DEMO_DATASET_VERSION,
    clock: DEMO_CLOCK_ISO,
    households,
    users,
    invites: [
      {
        id: demoId("invite:family:pending"),
        householdId: "family",
        email: "demo-family-pending@example.com",
        role: "member",
        tokenHash: inviteTokenHash("demo-family-pending@example.com"),
        expiresAt: demoInstant(30),
      },
    ],
    accounts,
    expectedTotals: DEMO_FAMILY_EXPECTED_TOTALS,
    holdings,
    transactions,
    budgetEntries: [
      {
        id: demoId("budget:family:housing"),
        householdId: "family",
        year: 2026,
        month: 10,
        category: "housing",
        flow: "expense",
        planned: "1500.00",
      },
    ],
    actuals: [
      actual("family", "cleared", {
        accountSlug: "giro",
        date: demoDay(-4),
        amount: "80.00",
        flow: "expense",
        category: "housing",
        cleared: true,
        transferPairKey: null,
        splitRole: null,
        splitParentKey: null,
        contractSlug: null,
      }),
      actual("family", "open-income", {
        accountSlug: "giro",
        date: demoDay(-1),
        amount: "200.00",
        flow: "income",
        category: "salary",
        cleared: false,
        transferPairKey: null,
        splitRole: null,
        splitParentKey: null,
        contractSlug: null,
      }),
      actual("family", "xfer-out", {
        accountSlug: "giro",
        date: demoDay(-5),
        amount: "40.00",
        flow: "expense",
        category: "transfer",
        cleared: true,
        transferPairKey: "pair-1",
        splitRole: null,
        splitParentKey: null,
        contractSlug: null,
      }),
      actual("family", "xfer-in", {
        accountSlug: "giro",
        date: demoDay(-5),
        amount: "40.00",
        flow: "income",
        category: "transfer",
        cleared: true,
        transferPairKey: "pair-1",
        splitRole: null,
        splitParentKey: null,
        contractSlug: null,
      }),
      actual("family", "split-id", {
        accountSlug: "giro",
        date: demoDay(-6),
        amount: "30.00",
        flow: "expense",
        category: "shopping",
        cleared: true,
        transferPairKey: null,
        splitRole: "identity",
        splitParentKey: null,
        contractSlug: null,
      }),
      actual("family", "split-a", {
        accountSlug: "giro",
        date: demoDay(-6),
        amount: "10.00",
        flow: "expense",
        category: "shopping",
        cleared: true,
        transferPairKey: null,
        splitRole: "leg",
        splitParentKey: "split-id",
        contractSlug: null,
      }),
      actual("family", "split-b", {
        accountSlug: "giro",
        date: demoDay(-6),
        amount: "20.00",
        flow: "expense",
        category: "housing",
        cleared: true,
        transferPairKey: null,
        splitRole: "leg",
        splitParentKey: "split-id",
        contractSlug: null,
      }),
      actual("family", "loan-pay", {
        accountSlug: "giro",
        date: demoDay(-9),
        amount: "500.00",
        flow: "expense",
        category: "debt",
        cleared: true,
        transferPairKey: null,
        splitRole: null,
        splitParentKey: null,
        contractSlug: "loan-contract",
      }),
    ],
    contracts: [
      {
        id: demoId("contract:family:loan"),
        householdId: "family",
        slug: "loan-contract",
        displayName: "Loan Demo",
        kind: "loan",
        cadence: "monthly",
        currency: "EUR",
        linkedLoanSlug: "loan-demo",
        monthlyEquivalent: "500.00",
      },
    ],
    rules: [
      {
        id: demoId("rule:family:loan"),
        householdId: "family",
        payeeContains: "FIXTURE-LOAN",
        category: "debt",
        flow: "expense",
        contractSlug: "loan-contract",
      },
    ],
    statements: [
      {
        id: demoId("statement:family:gap"),
        householdId: "family",
        accountSlug: "giro",
        periodStart: demoDay(-30),
        periodEnd: demoDay(-1),
        openingBalance: "1000.00",
        closingBalance: "900.00",
        integrityStatus: "gap",
      },
    ],
    receipts: [
      {
        matchId: demoId("receipt:family:split"),
        householdId: "family",
        actualKey: "split-id",
        sourceHash: "demo-receipt-split",
        lines: [
          {
            id: demoId("receipt-line:family:a"),
            title: "FIXTURE-LINE-A",
            amount: "10.00",
          },
          {
            id: demoId("receipt-line:family:b"),
            title: "FIXTURE-LINE-B",
            amount: "20.00",
          },
        ],
      },
    ],
    ais: [
      {
        id: demoId("ais:family:giro"),
        householdId: "family",
        accountSlug: "giro",
        provider: "finapi",
        institutionId: "demo-bank",
        institutionName: "Demo Bank",
        requisitionId: "demo-requisition",
        status: "linked",
        ibanMasked: "****0000",
        remoteKind: "cash",
      },
    ],
    brokers: [
      {
        id: demoId("broker:edge:ibkr"),
        householdId: "edge-ai-off",
        accountSlug: "broker",
        kind: "ibkr",
        secretPlaceholder: SECRET_PLACEHOLDER,
        status: "active",
      },
      {
        id: demoId("broker:edge:etoro"),
        householdId: "edge-ai-off",
        accountSlug: "coins",
        kind: "etoro",
        secretPlaceholder: SECRET_PLACEHOLDER,
        status: "active",
      },
      {
        id: demoId("broker:solo:wealth"),
        householdId: "solo-paid",
        accountSlug: "paid-broker",
        kind: "wealthapi",
        secretPlaceholder: SECRET_PLACEHOLDER,
        status: "pending",
      },
      {
        id: demoId("broker:edge:btc"),
        householdId: "edge-ai-off",
        accountSlug: "btc",
        kind: "btc_watch",
        secretPlaceholder: SECRET_PLACEHOLDER,
        status: "active",
      },
    ],
    credits: [
      {
        householdId: "solo-paid",
        userEmail: "demo-solo-paid@example.com",
        task: "chat",
        weight: 1,
        count: 200,
        period: "current",
      },
      {
        householdId: "family",
        userEmail: "demo-family@example.com",
        task: "chat",
        weight: 1,
        count: 150,
        period: "current",
      },
      {
        householdId: "family",
        userEmail: "demo-family-2@example.com",
        task: "chat",
        weight: 1,
        count: 150,
        period: "current",
      },
      {
        householdId: "edge-ai-off",
        userEmail: "demo-edge@example.com",
        task: "chat",
        weight: 1,
        count: 300,
        period: "previous",
      },
    ],
    aumSnapshots: [
      {
        id: demoId("aum:family:1"),
        householdId: "family",
        snapshotDate: demoDay(-2),
        totalAum: "100000.00",
      },
      {
        id: demoId("aum:family:2"),
        householdId: "family",
        snapshotDate: demoDay(-1),
        totalAum: "110000.00",
      },
    ],
    yearEnd: [
      {
        id: demoId("year-end:family:2024"),
        householdId: "family",
        year: 2024,
        asOfDate: "2024-12-31",
        totalAum: "100000.00",
      },
      {
        id: demoId("year-end:family:2025"),
        householdId: "family",
        year: 2025,
        asOfDate: "2025-12-31",
        totalAum: "110000.00",
      },
    ],
    watchlist: Array.from({ length: 10 }, (_, index) => {
      const n = index + 1;
      const quote = n === 9 ? "stale" : n === 10 ? "missing" : "fresh";
      return {
        id: demoId(`watch:solo-paid:${n}`),
        householdId: "solo-paid" as const,
        symbol: `W${n}`,
        assetClass: "us_equity" as const,
        quote,
      };
    }),
    alerts: [
      {
        id: demoId("alert:solo-paid:armed"),
        householdId: "solo-paid",
        symbol: "W1",
        alertType: "price_above",
        threshold: "10",
        armed: true,
        triggeredAt: null,
      },
      {
        id: demoId("alert:solo-paid:hit"),
        householdId: "solo-paid",
        symbol: "W2",
        alertType: "price_below",
        threshold: "1",
        armed: false,
        triggeredAt: DEMO_CLOCK_ISO,
      },
    ],
    momentum: [
      {
        id: demoId("momentum:solo-paid:strong"),
        householdId: "solo-paid",
        symbol: "W1",
        assetClass: "us_equity",
        signal: "strong",
        compositeScore: "80.00",
      },
      {
        id: demoId("momentum:solo-paid:weak"),
        householdId: "solo-paid",
        symbol: "W2",
        assetClass: "us_equity",
        signal: "weak",
        compositeScore: "20.00",
      },
    ],
    gates: [
      {
        feature: "ai_insights",
        scenarioId: "ai-credits",
        householdId: "solo-paid",
        allowed: true,
      },
      {
        feature: "ai_chat",
        scenarioId: "ai-credits",
        householdId: "solo-paid",
        allowed: true,
      },
      {
        feature: "advanced_reports",
        scenarioId: "morning",
        householdId: "family",
        allowed: true,
      },
      {
        feature: "momentum_radar",
        scenarioId: "fleet",
        householdId: "solo-paid",
        allowed: true,
      },
      {
        feature: "priority_price_refresh",
        scenarioId: "quotes",
        householdId: "family",
        allowed: true,
      },
      {
        feature: "household_invites",
        scenarioId: "gates",
        householdId: "empty-free",
        allowed: false,
      },
      {
        feature: "budget_intelligence",
        scenarioId: "budget-plan",
        householdId: "family",
        allowed: true,
      },
      {
        feature: "bank_open_banking",
        scenarioId: "ais",
        householdId: "family",
        allowed: true,
      },
      {
        feature: "data_export",
        scenarioId: "import-workbook",
        householdId: "family",
        allowed: true,
      },
      {
        feature: "household_contracts",
        scenarioId: "contracts",
        householdId: "family",
        allowed: true,
      },
      {
        feature: "two_factor",
        scenarioId: "two-factor",
        householdId: "solo-paid",
        allowed: true,
      },
    ],
  };

  return dataset;
}
