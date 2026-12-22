/** Illustrative household budget data for welcome/auth marketing previews. */

export type HouseholdMarketingDemoCategory = {
  id: "rent" | "groceries" | "transport" | "childcare";
  /** Canonical budget category value (icon map + i18n). */
  categoryKey: string;
  actual: number;
  planned: number;
  sharePct: number;
  spentPct: number;
};

export const HOUSEHOLD_MARKETING_DEMO_KPIS = {
  incomeActual: 3_100,
  incomePlanned: 6_200,
  expenseActual: 2_180,
  expensePlanned: 4_850,
  netActual: 920,
  netPlanned: 1_350,
  expenseSpentPct: 45,
  categoryCount: 12,
} as const;

export const HOUSEHOLD_MARKETING_DEMO_CATEGORIES: HouseholdMarketingDemoCategory[] =
  [
    {
      id: "rent",
      categoryKey: "Rent",
      actual: 1_200,
      planned: 1_200,
      sharePct: 55.1,
      spentPct: 100,
    },
    {
      id: "groceries",
      categoryKey: "Groceries",
      actual: 380,
      planned: 520,
      sharePct: 17.4,
      spentPct: 73,
    },
    {
      id: "transport",
      categoryKey: "Transport",
      actual: 145,
      planned: 280,
      sharePct: 6.7,
      spentPct: 52,
    },
    {
      id: "childcare",
      categoryKey: "Childcare & School",
      actual: 455,
      planned: 480,
      sharePct: 20.9,
      spentPct: 95,
    },
  ];
