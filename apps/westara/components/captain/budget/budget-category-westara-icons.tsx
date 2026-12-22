/**
 * Westara symbol set for budget categories.
 * Stroke 1.5 · round caps · 24 viewBox · currentColor.
 * Shared objects live in westara-shared-symbols.tsx.
 * Cart, cap, car, piggy, and cutlery paths are adapted from Lucide (ISC).
 */

import type { ReactNode } from "react";

import { WestaraGlyph } from "@/components/captain/budget/westara-glyph";
import {
  CarSymbol,
  ChartBarsSymbol,
} from "@/components/captain/budget/westara-shared-symbols";
import type { BudgetCategoryIconKey } from "@/lib/captain/budget/budget-category-icons-shared";

type SymbolProps = { className?: string };

/** House with a door — rent. Property accounts use the shell alone. */
function RentIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M4.5 11.5 12 5l7.5 6.5" />
      <path d="M7 11v8h10v-8" />
      <path d="M10.5 19v-4h3v4" />
    </WestaraGlyph>
  );
}

/** Shopping cart — groceries. Lucide `shopping-cart`. */
function GroceriesIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <circle cx="8" cy="21" r="1" />
      <circle cx="19" cy="21" r="1" />
      <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
    </WestaraGlyph>
  );
}

/** Bolt in a circle — utilities. */
function UtilitiesIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <circle cx="12" cy="12" r="8" />
      <path d="M12.8 7.6 9.6 12.4h2.3l-.7 4 3.2-4.8h-2.3l.7-4Z" />
    </WestaraGlyph>
  );
}

/** School cap — childcare and school. Lucide `graduation-cap`. */
function ChildcareIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" />
      <path d="M22 10v6" />
      <path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
    </WestaraGlyph>
  );
}

/** Shield with a check — insurance. */
function InsuranceIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M12 4 6 6.6v5c0 3.8 2.6 6.5 6 7.8 3.4-1.3 6-4 6-7.8v-5L12 4Z" />
      <path d="M9.2 12.1 11.1 14l3.7-4" />
    </WestaraGlyph>
  );
}

/** Even cross — health. */
function HealthIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M9 4.5h6V9h4.5v6H15v4.5H9V15H4.5V9H9V4.5Z" />
    </WestaraGlyph>
  );
}

/** Heart — donations. */
function DonationsIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M12 18.8 6.2 13.2a3.6 3.6 0 0 1 5.1-5.1L12 9.1l.7-1a3.6 3.6 0 0 1 5.1 5.1Z" />
    </WestaraGlyph>
  );
}

/** Ticket — entertainment and sport. A dumbbell read as 0-0 at 16px. */
function EntertainmentIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M7.2 6.4h9.6a1.4 1.4 0 0 1 1.4 1.4v1.6a1.8 1.8 0 0 0 0 3.6v1.6a1.4 1.4 0 0 1-1.4 1.4H7.2a1.4 1.4 0 0 1-1.4-1.4v-1.6a1.8 1.8 0 0 0 0-3.6V7.8a1.4 1.4 0 0 1 1.4-1.4Z" />
      <path d="M12 7.6v8.8" strokeDasharray="1.5 1.7" />
    </WestaraGlyph>
  );
}

/**
 * Fork and knife — restaurants.
 * Lucide `utensils`, shortened so the handles meet a plate.
 * A full-height plate swallowed the knife at 16 px, so the plate stays shallow.
 */
function RestaurantsIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <ellipse cx="12" cy="19.4" rx="7.2" ry="1.7" />
      <path d="M5.2 3.2v4.6c0 .9.7 1.6 1.6 1.6h2.6c.9 0 1.6-.7 1.6-1.6V3.2" />
      <path d="M8.1 3.2v14" />
      <path d="M15.6 3.2c1.7 1.2 2.3 2.6 2.3 4 0 1.2-1 2.1-2.3 2.1v7.9" />
    </WestaraGlyph>
  );
}

/** Stacked cards — subscriptions. */
function SubscriptionsIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <rect x="5.5" y="6" width="11" height="13" rx="1.5" />
      <path d="M16.5 8.5h1.2a1.3 1.3 0 0 1 1.3 1.3v8.2a1.3 1.3 0 0 1-1.3 1.3H9" />
    </WestaraGlyph>
  );
}

/** Suitcase — traveling. */
function TravelingIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <rect x="5" y="9" width="14" height="9.5" rx="1.5" />
      <path d="M9.2 9V7.4A1.6 1.6 0 0 1 10.8 5.8h2.4A1.6 1.6 0 0 1 14.8 7.4V9" />
      <path d="M6.2 13.2h11.6" />
    </WestaraGlyph>
  );
}

/** Hanger — clothing. */
function ClothingIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M12.5 6.2a1.5 1.5 0 1 0-1.7 1.5" />
      <path d="M10.8 7.7 12 8.6" />
      <path d="M12 8.6 5.2 14a1 1 0 0 0 .65 1.75h12.3a1 1 0 0 0 .65-1.75L12 8.6" />
    </WestaraGlyph>
  );
}

/** Piggy bank — savings. Lucide `piggy-bank`. */
function SavingsIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M11 17h3v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a3.16 3.16 0 0 0 2-2h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1a5 5 0 0 0-2-4V3a4 4 0 0 0-3.2 1.6l-.3.4H11a6 6 0 0 0-6 6v1a5 5 0 0 0 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1z" />
      <path d="M16 10h.01" />
      <path d="M2 8v1a2 2 0 0 0 2 2h1" />
    </WestaraGlyph>
  );
}

/** Card with a down mark — debt repayment. */
function DebtIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <rect x="4.5" y="5.5" width="15" height="11" rx="1.5" />
      <path d="M6 9.2h12" />
      <path d="M14 12.4 16.2 14.6 18.4 12.4" />
      <path d="M16.2 11.2v3.4" />
    </WestaraGlyph>
  );
}

/** Gift — gifts and events. */
function GiftsIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M12 10.5c-1.2-2.4-3.8-2-3.8-.2 0 1.3 1.8 1.8 3.8.2Z" />
      <path d="M12 10.5c1.2-2.4 3.8-2 3.8-.2 0 1.3-1.8 1.8-3.8.2Z" />
      <rect x="5" y="10.5" width="14" height="8" rx="1.3" />
      <path d="M5.8 14h12.4" />
      <path d="M12 10.5v8" />
    </WestaraGlyph>
  );
}

/** House and a hammer — home repairs. */
function HomeRepairsIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M3.6 12.4 9.6 7 15.6 12.4" />
      <path d="M5.3 11.7V19.6h8.6V11.7" />
      <path d="M14.2 13.4h5.4v2.5h-5.4z" />
      <path d="M16.9 15.9v4" />
    </WestaraGlyph>
  );
}

/** Four cells, last one a plus — projects. */
function ProjectsIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.25" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.25" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.25" />
      <path d="M16.75 13.5v6.5" />
      <path d="M13.5 16.75h6.5" />
    </WestaraGlyph>
  );
}

/** Exchange arrows — account transfer. */
function TransferIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M4 9h13" />
      <path d="M14 6.5 17 9l-3 2.5" />
      <path d="M20 15.5H7" />
      <path d="M10 13 7 15.5 10 18" />
    </WestaraGlyph>
  );
}

/** Circle, triangle, square — miscellaneous. Calm, not an asterisk. */
function MiscIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <circle cx="8.2" cy="8.2" r="3.2" />
      <path d="M16.3 4.8 19.8 10.9h-7Z" />
      <rect x="9" y="13.4" width="6.4" height="6.4" rx="1.3" />
    </WestaraGlyph>
  );
}

/** Map pin — other. */
function OtherIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M12 20.4C8.2 16.8 6.6 14.4 6.6 11.8a5.4 5.4 0 0 1 10.8 0c0 2.6-1.6 5-5.4 8.6Z" />
      <circle cx="12" cy="11.8" r="1.15" fill="currentColor" stroke="none" />
    </WestaraGlyph>
  );
}

/** Briefcase — full-time salary. */
function SalaryFullIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <rect x="4" y="8" width="16" height="11" rx="1.5" />
      <path d="M9 8V6.6A1.5 1.5 0 0 1 10.5 5.1h3A1.5 1.5 0 0 1 15 6.6V8" />
      <path d="M5.2 12.4h13.6" />
    </WestaraGlyph>
  );
}

/** Closed dial at three — part-time salary. Hours, beside the full-time briefcase. */
function SalaryPartIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <circle cx="12" cy="12" r="7.5" />
      <path d="M12 12V8.2" />
      <path d="M12 12h3.6" />
    </WestaraGlyph>
  );
}

/** Rising line — dividends and interest. */
function DividendsIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M4.5 16.5 9 11.8l3.2 3L18.5 7.5" />
      <path d="M14.8 7.5H18.5V11.2" />
    </WestaraGlyph>
  );
}

/** Folded document with a round seal — government benefits. No emblem. */
function GovernmentIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M6.2 3.6h8l3.6 3.6v13.2H6.2Z" />
      <path d="M14.2 3.6v3.6h3.6" />
      <circle cx="12" cy="14.6" r="3.05" />
      <circle cx="12" cy="14.6" r="1.55" />
    </WestaraGlyph>
  );
}

/** Plus in a circle — other income. */
function OtherIncomeIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <circle cx="12" cy="12" r="7.5" />
      <path d="M12 8.5v7" />
      <path d="M8.5 12h7" />
    </WestaraGlyph>
  );
}

/** Arrow into a tray — transfers in. */
function TransfersInIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M12 4.5v5.1" />
      <path d="M8.4 9.6 12 13.2 15.6 9.6" />
      <path d="M5 16.2h14v3.3H5Z" />
    </WestaraGlyph>
  );
}

/** Two coins — asset sale proceeds. */
function AssetSaleIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <ellipse cx="12" cy="7.6" rx="6" ry="2" />
      <path d="M6 7.6v2.6c0 1.1 2.7 2 6 2s6-.9 6-2V7.6" />
      <ellipse cx="12" cy="14.8" rx="6" ry="2" />
      <path d="M6 14.8v2.6c0 1.1 2.7 2 6 2s6-.9 6-2v-2.6" />
    </WestaraGlyph>
  );
}

/** Return arrow — refunds. */
function RefundsIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M8.8 8.4 5.2 12 8.8 15.6" />
      <path d="M5.2 12H13.5A4 4 0 0 0 13.5 4H11" />
    </WestaraGlyph>
  );
}

/** Torn receipt with a percent — fees. Not the bank pediment. */
function FeesIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M6.2 5.2h11.6v11.2l-1.45-.95-1.45.95-1.45-.95-1.45.95-1.45-.95-1.45.95-1.45-.95L6.2 16.4Z" />
      <path d="M6.2 5.2 7.65 4.25 9.1 5.2l1.45-.95 1.45.95 1.45-.95 1.45.95 1.45-.95L17.8 5.2" />
      <circle cx="9.6" cy="9.2" r="1.05" fill="currentColor" stroke="none" />
      <circle cx="14.4" cy="12.8" r="1.05" fill="currentColor" stroke="none" />
      <path d="M14.8 8.2 9.2 13.8" />
    </WestaraGlyph>
  );
}

/** Tag — custom and unknown categories. */
function FallbackIcon({ className }: SymbolProps) {
  return (
    <WestaraGlyph className={className}>
      <path d="M5 12.2V7.4A1.2 1.2 0 0 1 6.2 6.2h5.1L19.2 12.2 11.3 19.2 5 12.2Z" />
      <circle cx="8.4" cy="9.4" r="1" fill="currentColor" stroke="none" />
    </WestaraGlyph>
  );
}

export const BUDGET_CATEGORY_WESTARA_ICONS: Record<
  BudgetCategoryIconKey,
  (props: SymbolProps) => ReactNode
> = {
  rent: RentIcon,
  groceries: GroceriesIcon,
  utilities: UtilitiesIcon,
  childcareSchool: ChildcareIcon,
  transport: CarSymbol,
  insurance: InsuranceIcon,
  healthMedical: HealthIcon,
  donations: DonationsIcon,
  entertainment: EntertainmentIcon,
  restaurants: RestaurantsIcon,
  subscriptions: SubscriptionsIcon,
  traveling: TravelingIcon,
  clothing: ClothingIcon,
  savings: SavingsIcon,
  debtRepayment: DebtIcon,
  giftsEvents: GiftsIcon,
  homeRepairs: HomeRepairsIcon,
  projects: ProjectsIcon,
  fees: FeesIcon,
  accountTransfer: TransferIcon,
  miscellaneous: MiscIcon,
  other: OtherIcon,
  salaryFullTime: SalaryFullIcon,
  salaryPartTime: SalaryPartIcon,
  dividendsInterest: DividendsIcon,
  governmentBenefits: GovernmentIcon,
  capitalReturns: ChartBarsSymbol,
  otherIncome: OtherIncomeIcon,
  transfersIn: TransfersInIcon,
  assetSaleProceeds: AssetSaleIcon,
  refunds: RefundsIcon,
  fallback: FallbackIcon,
};
