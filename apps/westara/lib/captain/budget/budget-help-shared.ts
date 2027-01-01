/**
 * Plain-language budget copy — client-safe, low cognitive load.
 */

import type {
  BudgetEntryKind,
  BudgetFlow,
  BudgetRecurrence,
} from "@/lib/captain/budget/budget-categories-shared";

export const BUDGET_PLAIN_GUIDE = {
  title: "How does this work? (30 seconds)",
  intro:
    "No finance degree needed. Just three ideas: money in, money out, what's left for you.",
  steps: [
    {
      label: "Money in",
      emoji: "💰",
      text: "Salary, part-time pay, government benefits — anything that lands in your account.",
    },
    {
      label: "Money out",
      emoji: "🛒",
      text: "Rent, food, school, car, donations — everything that leaves your account.",
    },
    {
      label: "What's left",
      emoji: "🐷",
      text: "In minus out. That's your breathing room for saving or surprises.",
    },
  ],
  workflow: {
    title: "Two pages, one workflow",
    steps: [
      {
        label: "Income & expenses",
        emoji: "📝",
        text: "Log what really happened — import a bank statement on Income & expenses (or Import), or rare single rows via ⋯.",
      },
      {
        label: "Budget",
        emoji: "📅",
        text: "Your year forecast table. Click any cell to edit the plan, or use Build plan to draft from logged actuals.",
      },
      {
        label: "Build plan",
        emoji: "✨",
        text: "Toolbar → Build plan copies logged months into planned amounts and can estimate the rest of the year (smart projection by bill type).",
      },
    ],
  },
  expenseTypes: [
    {
      label: "Fixed bill",
      emoji: "📅",
      text: "Same-ish amount on a schedule — rent, phone, insurance. Hard to skip.",
    },
    {
      label: "Flexible spending",
      emoji: "🥕",
      text: "You set a monthly target, but groceries and similar costs go up and down.",
    },
    {
      label: "One-off",
      emoji: "🎁",
      text: "Once in a while — birthday, repair, new appliance.",
    },
  ],
} as const;

export const BUDGET_FORM_COPY = {
  spendCreateTitle: "Add line",
  spendEditTitle: "Edit line",
  forecastCreateIncome: "Planned income line",
  forecastCreateExpense: "Planned expense line",
  forecastEdit: "Edit plan",
  saveSpend: "Save",
  saveForecast: "Save",
  advanced: "More options",
  applyScopeLegend: "Apply to",
  applyScopeMixedHint:
    "Some months in this range have different amounts. Saving will overwrite them.",
} as const;

export function budgetFlowHelp(flow: BudgetFlow): string {
  return flow === "income"
    ? "Money coming into your household."
    : "Money leaving your household.";
}

export function budgetEntryKindHelp(kind: BudgetEntryKind): string {
  switch (kind) {
    case "fixed":
      return "A bill or promise to pay on a schedule — rent, insurance, phone, loan. The amount stays roughly the same.";
    case "variable":
      return "Everyday spending you control week by week. You plan a monthly target, but groceries and similar costs go up and down.";
    case "one_time":
      return "Happens once or only now and then — not a regular monthly habit.";
  }
}

export function budgetEntryKindShort(kind: BudgetEntryKind): string {
  switch (kind) {
    case "fixed":
      return "Must-pay bill on a schedule";
    case "variable":
      return "Monthly plan, amount varies";
    case "one_time":
      return "Single or rare cost";
  }
}

export function budgetRecurrenceHelp(recurrence: BudgetRecurrence): string {
  switch (recurrence) {
    case "monthly":
      return "Due every month — like rent or salary.";
    case "quarterly":
      return "Due every 3 months — some insurance or dividend payouts.";
    case "half_yearly":
      return "Due twice a year.";
    case "yearly":
      return "Due once a year — annual insurance or membership.";
  }
}

export function budgetMonthFieldHelp(
  entryKind: BudgetEntryKind,
  recurrence: BudgetRecurrence,
): string {
  if (entryKind === "variable" || entryKind === "one_time") {
    return "Which month does this plan or payment belong to?";
  }
  if (recurrence === "monthly") {
    return "Which month is this line for?";
  }
  return "First month this bill is due in the year — later payments follow the schedule you pick.";
}

export function budgetForecastSectionHelp(
  section: "income" | "fixed" | "variable" | "one_time",
): string {
  switch (section) {
    case "income":
      return "Expected money in — salaries, benefits, dividends.";
    case "fixed":
      return "Committed bills: rent, contracts, insurance, loans. These are the hardest to change.";
    case "variable":
      return "Day-to-day costs you can adjust — food, transport, fun.";
    case "one_time":
      return "Special purchases or events that do not repeat every month.";
  }
}

export const BUDGET_CATEGORY_HINTS: Record<string, string> = {
  Rent: "Your lease payment — usually the same each month.",
  Groceries: "Supermarket and food — changes every week.",
  Utilities:
    "Power, gas, water, internet — often a fixed monthly advance (Abschlag).",
  "Childcare & School":
    "Kita, school, or childcare fees — often a signed contract.",
  Transport: "Fuel, parking, and transit — flexible month to month.",
  Insurance:
    "Car, home, or liability — plan a steady monthly set-aside; use yearly if you pay once a year.",
  "Health & Medical":
    "Doctors, dentists, pharmacy, medical aids, supplemental health.",
  "Personal Care": "Drugstore, skincare, cosmetics, haircuts, spa.",
  Donations: "Giving you choose each month — church, charity, sponsorship.",
  "Entertainment & Sport": "Cinema, sport, hobbies — flexible.",
  Entertainment: "Cinema, sport, hobbies — flexible.",
  Restaurants: "Dining out and cafés — separate from supermarket groceries.",
  Subscriptions: "Streaming, apps, and recurring memberships.",
  Traveling: "Flights, hotels, and holiday spend.",
  Clothing: "Clothes and shoes — flexible.",
  Savings: "Money you try to set aside — a goal, not a bill to a company.",
  "Debt Repayment": "Loan or credit payment — fixed until paid off.",
  "Gifts & Events": "Birthdays, holidays, celebrations — one-off.",
  "Home & Repairs": "Appliance or repair — one-off.",
  Projects: "Bigger one-off efforts — renovation, gear, contractor work.",
  Fees: "Bank charges and account service fees — not card bill paydowns.",
  "Account transfer":
    "Credit card settlements, internal moves, and family SEPA — not real spending or income.",
  Miscellaneous: "Small items: pets, postage, odds and ends.",
  Other: "Not categorized yet — last resort when nothing else fits.",
  "Salary — Full-time": "Net pay from main job — usually the same each month.",
  "Salary — Part-time": "Net pay from reduced hours job.",
  "Dividends & Interest":
    "Payouts from savings or investments — timing and amount vary.",
  "Government Benefits":
    "Child benefit, pension, unemployment, housing aid, and other government support.",
  "Other Income":
    "Bonus, side gig, or leftover income that is not a named source.",
  "Transfers In":
    "Money received from family — real inflows, not internal shuffles.",
  "Asset Sale Proceeds": "Proceeds from selling stocks, funds, or assets.",
  Refunds: "Merchant refunds, tax repayments, or chargebacks.",
};

export function budgetCategoryPlainHint(category: string): string | undefined {
  return BUDGET_CATEGORY_HINTS[category];
}

export const BUDGET_FORECAST_KPI_HELP = {
  income: "Salary, benefits, dividends",
  expenses: "Fixed, flexible, and one-offs",
  netSurplus: "Planned surplus",
} as const;

export const BUDGET_SPEND_KPI_HELP = {
  income: "Actual income",
  spent: "Actual spending",
  netCashFlow: "Income minus spending",
  spendRate: "Share of spending plan used",
} as const;
