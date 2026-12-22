import {
  Bitcoin,
  CandlestickChart,
  Check,
  Landmark,
  Wallet,
} from "lucide-react";
import type { ReactNode } from "react";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { categoryTileTintCss } from "@/lib/captain/budget/budget-category-tiles-shared";
import { cn } from "@/lib/utils";

export const CAPTAIN_EMPTY_PICTURE_SCENES = [
  "bookings",
  "holdings",
  "accounts",
  "property",
  "contracts",
  "trades",
] as const;

export type CaptainEmptyPictureScene =
  (typeof CAPTAIN_EMPTY_PICTURE_SCENES)[number];

const CARD =
  "relative z-10 w-full max-w-[13.25rem] overflow-hidden rounded-2xl border border-border/70 bg-card shadow-[0_12px_32px_-20px_rgba(0,0,0,0.45)]";

const BOOKING_CATEGORIES = [
  "Groceries",
  "Restaurants",
  "Entertainment & Sport",
] as const;
const CONTRACT_CATEGORIES = ["Rent", "Insurance", "Subscriptions"] as const;
const PROPERTY_CATEGORIES = ["Rent", "Home & Repairs", "Projects"] as const;

function PictureStage({ children }: { children: ReactNode }) {
  return (
    <div
      className="relative mx-auto flex h-[9.25rem] w-full max-w-[16rem] items-center justify-center"
      aria-hidden
    >
      <div className="pointer-events-none absolute top-1/2 left-1/2 size-32 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[color-mix(in_srgb,var(--captain-navy)_16%,var(--background))] dark:bg-[color-mix(in_srgb,var(--captain-gold)_14%,var(--background))]" />
      <span className="pointer-events-none absolute top-[12%] right-[14%] size-2 rounded-full bg-[color-mix(in_srgb,var(--captain-gold)_55%,transparent)]" />
      <span className="pointer-events-none absolute bottom-[14%] left-[16%] size-1.5 rounded-full bg-[color-mix(in_srgb,var(--captain-navy)_40%,transparent)] dark:bg-[color-mix(in_srgb,var(--captain-gold)_35%,transparent)]" />
      {children}
    </div>
  );
}

function AssignedMark() {
  return (
    <span className="absolute -right-0.5 -bottom-0.5 flex size-3.5 items-center justify-center rounded-full bg-[var(--captain-gold-cta)] text-[var(--captain-on-gold)] ring-2 ring-card">
      <Check className="size-2.5" strokeWidth={3} aria-hidden />
    </span>
  );
}

function GhostLines() {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="h-1.5 w-[68%] rounded-full bg-foreground/15" />
      <span className="h-1.5 w-[38%] rounded-full bg-foreground/10" />
    </span>
  );
}

function TintChip({ category }: { category: string }) {
  return (
    <span
      className="h-1.5 w-6 shrink-0 rounded-full"
      style={{ backgroundColor: categoryTileTintCss(category) }}
    />
  );
}

function CategoryMark({ category }: { category: string }) {
  return (
    <span className="relative shrink-0">
      <BudgetCategoryTile category={category} tone="saturated" />
      <AssignedMark />
    </span>
  );
}

function CategoryCard({ categories }: { categories: readonly string[] }) {
  return (
    <PictureStage>
      <div className={cn(CARD, "divide-y divide-border/40")}>
        {categories.map((category) => (
          <div key={category} className="flex items-center gap-2 px-2.5 py-1.5">
            <CategoryMark category={category} />
            <GhostLines />
            <TintChip category={category} />
          </div>
        ))}
      </div>
    </PictureStage>
  );
}

function InstrumentMark({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  return (
    <span className="relative shrink-0">
      <span
        className={cn(
          "flex size-8 items-center justify-center rounded-lg",
          className,
        )}
      >
        {children}
      </span>
      <AssignedMark />
    </span>
  );
}

function InstrumentCard({
  rows,
}: {
  rows: { key: string; mark: ReactNode; bar: string }[];
}) {
  return (
    <PictureStage>
      <div className={cn(CARD, "divide-y divide-border/40")}>
        {rows.map((row) => (
          <div key={row.key} className="flex items-center gap-2 px-2.5 py-1.5">
            {row.mark}
            <GhostLines />
            <span className={cn("h-1.5 w-6 shrink-0 rounded-full", row.bar)} />
          </div>
        ))}
      </div>
    </PictureStage>
  );
}

const GOLD_MARK = "bg-[var(--captain-gold-cta)] text-[var(--captain-on-gold)]";
/**
 * Navy #0A2540 vanishes on the dark card — lift it to a steel blue in dark
 * mode (same hue family) so the bank tile and its bar stay legible.
 */
const NAVY_DARK_LIFT =
  "dark:bg-[color-mix(in_srgb,var(--captain-navy)_30%,hsl(210_55%_78%))]";
const NAVY_MARK = `bg-[var(--captain-navy)] text-[hsl(40_28%_98%)] ${NAVY_DARK_LIFT} dark:text-[var(--captain-navy)]`;
const NAVY_BAR = `bg-[var(--captain-navy)]/70 ${NAVY_DARK_LIFT}`;
const BTC_MARK = "bg-[var(--captain-btc)] text-[var(--captain-on-gold)]";

/** Compact Regeln-style picture for a first-run empty panel. */
export function CaptainEmptyPicture({
  scene,
}: {
  scene: CaptainEmptyPictureScene;
}) {
  if (scene === "bookings") {
    return <CategoryCard categories={BOOKING_CATEGORIES} />;
  }
  if (scene === "contracts") {
    return <CategoryCard categories={CONTRACT_CATEGORIES} />;
  }
  if (scene === "property") {
    return <CategoryCard categories={PROPERTY_CATEGORIES} />;
  }
  if (scene === "accounts") {
    return (
      <InstrumentCard
        rows={[
          {
            key: "cash",
            mark: (
              <InstrumentMark className={NAVY_MARK}>
                <Landmark className="size-4" aria-hidden />
              </InstrumentMark>
            ),
            bar: NAVY_BAR,
          },
          {
            key: "wallet",
            mark: (
              <InstrumentMark className={GOLD_MARK}>
                <Wallet className="size-4" aria-hidden />
              </InstrumentMark>
            ),
            bar: "bg-[var(--captain-gold-cta)]",
          },
          {
            key: "portfolio",
            mark: (
              <InstrumentMark className={BTC_MARK}>
                <CandlestickChart className="size-4" aria-hidden />
              </InstrumentMark>
            ),
            bar: "bg-[var(--captain-btc)]",
          },
        ]}
      />
    );
  }
  return (
    <InstrumentCard
      rows={[
        {
          key: "equity",
          mark: (
            <InstrumentMark className={GOLD_MARK}>
              <CandlestickChart className="size-4" aria-hidden />
            </InstrumentMark>
          ),
          bar: "bg-[var(--captain-gold-cta)]",
        },
        {
          key: "btc",
          mark: (
            <InstrumentMark className={BTC_MARK}>
              <Bitcoin className="size-4" aria-hidden />
            </InstrumentMark>
          ),
          bar:
            scene === "trades"
              ? "bg-[var(--captain-crimson)]/80"
              : "bg-[var(--captain-btc)]",
        },
        {
          key: "cash",
          mark: (
            <InstrumentMark className={NAVY_MARK}>
              <Landmark className="size-4" aria-hidden />
            </InstrumentMark>
          ),
          bar: NAVY_BAR,
        },
      ]}
    />
  );
}
