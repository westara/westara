/**
 * Westara symbol set for budget categories.
 * One grid: 24 viewBox, art inside 3-21, centred, stroke 1.6, round caps,
 * currentColor. Every symbol fills the same share of the grid, so no row of a
 * list looks heavier than the next.
 * Light: calm line. Dark: the same line, its main shape softly filled.
 * The wrench is adapted from Lucide (ISC), the piggy bank too.
 */

import type { ReactNode } from "react";

import { WestaraGlyph } from "@/components/captain/budget/westara-glyph";
import type { BudgetCategoryIconKey } from "@/lib/captain/budget/budget-category-icons-shared";

type SymbolProps = { className?: string };

function CategoryGlyph({
  className,
  shape,
  children,
}: SymbolProps & {
  /** The closed main shape. It carries the soft fill in dark mode. */
  shape?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <WestaraGlyph className={className} strokeWidth={1.6}>
      {shape ? (
        <g className="dark:fill-current dark:[fill-opacity:0.24]">{shape}</g>
      ) : null}
      {children}
    </WestaraGlyph>
  );
}

/** House with a door. */
function RentIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <path d="M4.4 10.6a2 2 0 0 1 .7-1.5l5.6-4.9a2 2 0 0 1 2.6 0l5.6 4.9a2 2 0 0 1 .7 1.5v7.6a2.2 2.2 0 0 1-2.2 2.2H6.6a2.2 2.2 0 0 1-2.2-2.2Z" />
      }
    >
      <path d="M9.6 20.4v-4a2.4 2.4 0 0 1 4.8 0v4" />
    </CategoryGlyph>
  );
}

/** Shopping basket. */
function GroceriesIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <path d="M3.4 9.6h17.2l-1.5 8.7a2.4 2.4 0 0 1-2.4 2H7.3a2.4 2.4 0 0 1-2.4-2Z" />
      }
    >
      <path d="M7.6 9.6 10.9 3.8" />
      <path d="M16.4 9.6 13.1 3.8" />
      <path d="M9.4 13.2v3.4" />
      <path d="M14.6 13.2v3.4" />
    </CategoryGlyph>
  );
}

/** Bolt. */
function UtilitiesIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <path d="M13.4 3.4 5.2 13.3a.5.5 0 0 0 .4.8h5l-1 6.5 8.9-10.3a.5.5 0 0 0-.4-.8h-5.4Z" />
      }
    />
  );
}

/** School cap. */
function ChildcareIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={<path d="M12 5 3 9.4l9 4.4 9-4.4Z" />}
    >
      <path d="M6.5 11.4v4.5c0 1.6 2.5 2.9 5.5 2.9s5.5-1.3 5.5-2.9v-4.5" />
      <path d="M21 9.4v5.4" />
    </CategoryGlyph>
  );
}

/** Car from the front. */
function TransportIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <path d="M5.6 10.8h12.8a2.2 2.2 0 0 1 2.2 2.2v4.4H3.4V13a2.2 2.2 0 0 1 2.2-2.2Z" />
      }
    >
      <path d="m5.6 10.8 1.5-4.4A2.2 2.2 0 0 1 9.2 4.9h5.6a2.2 2.2 0 0 1 2.1 1.5l1.5 4.4" />
      <path d="M5.8 17.4v2" />
      <path d="M18.2 17.4v2" />
      <path d="M7 14.1h1.2" />
      <path d="M15.8 14.1H17" />
    </CategoryGlyph>
  );
}

/** Shield with a check. */
function InsuranceIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <path d="M12 3.4 5 6v5.6c0 4.4 2.9 7.5 7 9 4.1-1.5 7-4.6 7-9V6Z" />
      }
    >
      <path d="m8.9 12 2.2 2.2 4-4.4" />
    </CategoryGlyph>
  );
}

/** Even cross. */
function HealthIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <path d="M9.4 3.5h5.2a.6.6 0 0 1 .6.6v4.7h4.7a.6.6 0 0 1 .6.6v5.2a.6.6 0 0 1-.6.6h-4.7v4.7a.6.6 0 0 1-.6.6H9.4a.6.6 0 0 1-.6-.6v-4.7H4.1a.6.6 0 0 1-.6-.6V9.4a.6.6 0 0 1 .6-.6h4.7V4.1a.6.6 0 0 1 .6-.6Z" />
      }
    />
  );
}

/** Pump bottle. */
function PersonalCareIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={<rect x="6" y="10" width="12" height="10.7" rx="2.6" />}
    >
      <path d="M9.4 10V7.4h5.2V10" />
      <path d="M12 7.4V3.4" />
      <path d="M14.6 3.4H9a2 2 0 0 0-2 2" />
      <path d="M9.4 15.3h5.2" />
    </CategoryGlyph>
  );
}

/** Heart. */
function DonationsIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <path d="M12 20.2 4.9 13.1a4.9 4.9 0 0 1 0-6.9 4.8 4.8 0 0 1 6.8 0l.3.3.3-.3a4.8 4.8 0 0 1 6.8 0 4.9 4.9 0 0 1 0 6.9Z" />
      }
    />
  );
}

/** Ticket. */
function EntertainmentIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <path d="M3.4 7.9a2.2 2.2 0 0 1 2.2-2.2h12.8a2.2 2.2 0 0 1 2.2 2.2v1.8a2.3 2.3 0 0 0 0 4.6v1.8a2.2 2.2 0 0 1-2.2 2.2H5.6a2.2 2.2 0 0 1-2.2-2.2v-1.8a2.3 2.3 0 0 0 0-4.6Z" />
      }
    >
      <path d="M14.2 8.4v1.4" />
      <path d="M14.2 14.2v1.4" />
    </CategoryGlyph>
  );
}

/** Fork and knife. */
function RestaurantsIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={<path d="M18.4 3.5c-2.7 1.4-4.1 4.2-4.1 7.6v2.5h4.1Z" />}
    >
      <path d="M18.4 13.6v6.9" />
      <path d="M4.6 3.5v4.6a3.1 3.1 0 0 0 6.2 0V3.5" />
      <path d="M7.7 3.5v17" />
    </CategoryGlyph>
  );
}

/** Loop. */
function SubscriptionsIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph className={className}>
      <path d="M4 11.4v-1.2a3.6 3.6 0 0 1 3.6-3.6H20" />
      <path d="M16.9 3.4 20 6.6l-3.1 3.2" />
      <path d="M20 12.6v1.2a3.6 3.6 0 0 1-3.6 3.6H4" />
      <path d="M7.1 20.6 4 17.4l3.1-3.2" />
    </CategoryGlyph>
  );
}

/** Suitcase on wheels. */
function TravelingIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={<rect x="5.2" y="7.2" width="13.6" height="12" rx="2.6" />}
    >
      <path d="M9 7.2V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2.2" />
      <path d="M8.4 19.2v1.4" />
      <path d="M15.6 19.2v1.4" />
      <path d="M9.8 11v4.4" />
      <path d="M14.2 11v4.4" />
    </CategoryGlyph>
  );
}

/** T-shirt. */
function ClothingIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <path d="M8.4 3.8 3.3 6.9l1.9 4.2 2-.9v8.1a2 2 0 0 0 2 2h5.6a2 2 0 0 0 2-2v-8.1l2 .9 1.9-4.2-5.1-3.1a3.7 3.7 0 0 1-7.2 0Z" />
      }
    />
  );
}

/** Piggy bank. */
function SavingsIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <path d="M11.2 16.9h2.6v1.8a.9.9 0 0 0 .9.9h1.8a.9.9 0 0 0 .9-.9V16a2.9 2.9 0 0 0 1.8-1.8h.9a.9.9 0 0 0 .9-.9v-1.8a.9.9 0 0 0-.9-.9h-.9a4.5 4.5 0 0 0-1.8-3.6V4.3a3.6 3.6 0 0 0-2.9 1.5l-.3.3h-3a5.4 5.4 0 0 0-5.4 5.4v.9a4.5 4.5 0 0 0 1.8 3.6v2.7a.9.9 0 0 0 .9.9h1.8a.9.9 0 0 0 .9-.9Z" />
      }
    >
      <circle cx="15.7" cy="10.6" r="1" fill="currentColor" stroke="none" />
      <path d="M3 9.7v.5a1.9 1.9 0 0 0 1.9 1.9h.9" />
    </CategoryGlyph>
  );
}

/** Card with a down mark. */
function DebtIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={<rect x="3.4" y="5.2" width="17.2" height="13.6" rx="2.6" />}
    >
      <path d="M3.4 9.6h17.2" />
      <path d="M15.2 12.2v3.6" />
      <path d="m13.4 14.2 1.8 1.8 1.8-1.8" />
    </CategoryGlyph>
  );
}

/** Gift box with a bow. */
function GiftsIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <>
          <path d="M3.6 8.4h16.8V12H3.6Z" />
          <path d="M5.2 12h13.6v6.4a2.2 2.2 0 0 1-2.2 2.2H7.4a2.2 2.2 0 0 1-2.2-2.2Z" />
        </>
      }
    >
      <path d="M12 8.4C10.9 4.6 7.2 3 6.6 5.6c-.4 1.8 2 2.8 5.4 2.8Z" />
      <path d="M12 8.4c1.1-3.8 4.8-5.4 5.4-2.8.4 1.8-2 2.8-5.4 2.8Z" />
      <path d="M12 8.4v12.2" />
    </CategoryGlyph>
  );
}

/** Wrench. Adapted from Lucide `wrench`. */
function HomeRepairsIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <path d="M14.4 6.6a1 1 0 0 0 0 1.4L16 9.6a1 1 0 0 0 1.4 0l3-3a5.5 5.5 0 0 1-7.3 7.3l-6 6a2.05 2.05 0 0 1-3-3l6-6a5.5 5.5 0 0 1 7.3-7.3Z" />
      }
    />
  );
}

/** Three cells and a plus. */
function ProjectsIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <>
          <rect x="3.8" y="3.8" width="6.8" height="6.8" rx="1.8" />
          <rect x="13.4" y="3.8" width="6.8" height="6.8" rx="1.8" />
          <rect x="3.8" y="13.4" width="6.8" height="6.8" rx="1.8" />
        </>
      }
    >
      <path d="M16.8 13.6v6.4" />
      <path d="M13.6 16.8H20" />
    </CategoryGlyph>
  );
}

/** Torn receipt with a percent. Not the bank pediment. */
function FeesIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <path d="M5.6 5.4a1.8 1.8 0 0 1 1.8-1.8h9.2a1.8 1.8 0 0 1 1.8 1.8v15l-2.15-1.4-2.1 1.4L12 19l-2.15 1.4L7.75 19 5.6 20.4Z" />
      }
    >
      <path d="m9.3 13.7 5.4-5.4" />
      <circle cx="9.5" cy="8.6" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="13.4" r="1.1" fill="currentColor" stroke="none" />
    </CategoryGlyph>
  );
}

/** Exchange arrows. */
function TransferIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph className={className}>
      <path d="M4 8h16" />
      <path d="M16.4 4.4 20 8l-3.6 3.6" />
      <path d="M20 16H4" />
      <path d="M7.6 12.4 4 16l3.6 3.6" />
    </CategoryGlyph>
  );
}

/** Circle, triangle, square. */
function MiscIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <>
          <circle cx="7.6" cy="7.6" r="3.9" />
          <path d="M16.7 4.2 20.6 11h-7.8Z" />
          <rect x="8.4" y="13.6" width="7.2" height="7" rx="1.8" />
        </>
      }
    />
  );
}

/** Map pin. */
function OtherIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <path d="M12 20.8c-4.2-3.9-6.6-7-6.6-10.3a6.6 6.6 0 0 1 13.2 0c0 3.3-2.4 6.4-6.6 10.3Z" />
      }
    >
      <circle cx="12" cy="10.4" r="2.2" />
    </CategoryGlyph>
  );
}

/** Briefcase. */
function SalaryFullIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={<rect x="3.4" y="7.6" width="17.2" height="12.4" rx="2.6" />}
    >
      <path d="M8.7 7.6V5.8a1.9 1.9 0 0 1 1.9-1.9h2.8a1.9 1.9 0 0 1 1.9 1.9v1.8" />
      <path d="M3.4 12.4c2.6 1.4 5.5 2.1 8.6 2.1s6-.7 8.6-2.1" />
    </CategoryGlyph>
  );
}

/** Clock. Hours, beside the full-time briefcase. */
function SalaryPartIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={<circle cx="12" cy="12" r="8.4" />}
    >
      <path d="M12 7.4V12l3.1 1.9" />
    </CategoryGlyph>
  );
}

/** Rising line on a base. */
function DividendsIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph className={className}>
      <path d="M3.8 14.8 9 9.6l3.2 3.2 7.8-7.8" />
      <path d="M15.2 4.8H20v4.8" />
      <path d="M3.8 19.8h16.4" />
    </CategoryGlyph>
  );
}

/** Document with a round seal. No emblem. */
function GovernmentIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <path d="M7.6 3.4h6l5 5v10a2.2 2.2 0 0 1-2.2 2.2H7.6a2.2 2.2 0 0 1-2.2-2.2V5.6a2.2 2.2 0 0 1 2.2-2.2Z" />
      }
    >
      <path d="M13.6 3.4v2.8a2.2 2.2 0 0 0 2.2 2.2h2.8" />
      <circle cx="12" cy="14.4" r="2.6" />
    </CategoryGlyph>
  );
}

/** Rising bars. */
function CapitalReturnsIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <>
          <rect x="3.8" y="12.8" width="3.4" height="7.6" rx="1.3" />
          <rect x="10.3" y="8.4" width="3.4" height="12" rx="1.3" />
          <rect x="16.8" y="3.8" width="3.4" height="16.6" rx="1.3" />
        </>
      }
    />
  );
}

/** Plus in a circle. */
function OtherIncomeIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={<circle cx="12" cy="12" r="8.4" />}
    >
      <path d="M12 8.2v7.6" />
      <path d="M8.2 12h7.6" />
    </CategoryGlyph>
  );
}

/** Arrow into a tray. */
function TransfersInIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <path d="M3.6 14.2h4.1l1.6 2.6h5.4l1.6-2.6h4.1v4a2.2 2.2 0 0 1-2.2 2.2H5.8a2.2 2.2 0 0 1-2.2-2.2Z" />
      }
    >
      <path d="M12 3.6v8.6" />
      <path d="M8.6 8.8 12 12.2l3.4-3.4" />
    </CategoryGlyph>
  );
}

/** Two coins. */
function AssetSaleIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={<circle cx="9.2" cy="9.2" r="5.7" />}
    >
      <path d="M17.2 9.6a5.7 5.7 0 1 1-7.6 7.6" />
      <path d="M9.2 7.1v4.2" />
    </CategoryGlyph>
  );
}

/** Return arrow. */
function RefundsIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph className={className}>
      <path d="M8 4 3.8 8.2 8 12.4" />
      <path d="M3.8 8.2h10.6a5.9 5.9 0 0 1 0 11.8H8.6" />
    </CategoryGlyph>
  );
}

/** Banknote, for Portemonnaie system `cash_spent`. */
function CashSpentIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={<rect x="3.4" y="6.2" width="17.2" height="11.6" rx="2.4" />}
    >
      <circle cx="12" cy="12" r="2.6" />
      <path d="M6.8 9.2v5.6" />
      <path d="M17.2 9.2v5.6" />
    </CategoryGlyph>
  );
}

/** Tag, for custom and unknown categories. */
function FallbackIcon({ className }: SymbolProps) {
  return (
    <CategoryGlyph
      className={className}
      shape={
        <path d="M3.6 11V5.8a2.2 2.2 0 0 1 2.2-2.2H11a2.4 2.4 0 0 1 1.7.7l7 7a2.4 2.4 0 0 1 0 3.4l-5 5a2.4 2.4 0 0 1-3.4 0l-7-7a2.4 2.4 0 0 1-.7-1.7Z" />
      }
    >
      <circle cx="8.3" cy="8.3" r="1.15" fill="currentColor" stroke="none" />
    </CategoryGlyph>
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
  transport: TransportIcon,
  insurance: InsuranceIcon,
  healthMedical: HealthIcon,
  personalCare: PersonalCareIcon,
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
  capitalReturns: CapitalReturnsIcon,
  otherIncome: OtherIncomeIcon,
  transfersIn: TransfersInIcon,
  assetSaleProceeds: AssetSaleIcon,
  refunds: RefundsIcon,
  cashSpent: CashSpentIcon,
  fallback: FallbackIcon,
};
