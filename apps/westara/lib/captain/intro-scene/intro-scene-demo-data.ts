/**
 * Synthetic household figures for Westara Szene pictures (L-33).
 * Labels live in intro-scene-copy. No brands, logos, or return figures.
 */

export const INTRO_SCENE_DEMO = {
  bookings: [
    { id: "shop", category: "Groceries", amount: -64.2 },
    { id: "utility", category: "Utilities", amount: -86 },
    { id: "pay", category: "Salary — Full-time", amount: 2840 },
  ],
  budget: [
    {
      id: "groceries",
      category: "Groceries",
      spent: 312,
      plan: 450,
      tone: "gold" as const,
    },
    {
      id: "leisure",
      category: "Entertainment & Sport",
      spent: 96,
      plan: 150,
      tone: "muted" as const,
    },
    {
      id: "mobility",
      category: "Transport",
      spent: 188,
      plan: 200,
      tone: "amber" as const,
    },
  ],
  accounts: [
    { id: "checking", amount: 2340 },
    { id: "savings", amount: 8500 },
    { id: "cash", amount: 120 },
  ],
  accountTotal: 10960,
  sleeves: [
    { id: "equity", pct: 62 },
    { id: "bonds", pct: 23 },
    { id: "cash", pct: 15 },
  ],
  positions: [
    { id: "equity", mark: "W", shares: 42, amount: 18400 },
    { id: "bonds", mark: "A", shares: 18, amount: 6200 },
  ],
  contracts: [
    { id: "rent", category: "Rent", amount: 1150, day: 1 },
    { id: "power", category: "Utilities", amount: 86, day: 15 },
    { id: "streaming", category: "Subscriptions", amount: 13.99, day: 22 },
  ],
  contractTotal: 1249.99,
  overview: {
    month: 10,
    income: 3420,
    spend: 2180,
    left: 1240,
    wealth: 48600,
  },
} as const;

export type IntroSceneBudgetTone =
  (typeof INTRO_SCENE_DEMO.budget)[number]["tone"];
