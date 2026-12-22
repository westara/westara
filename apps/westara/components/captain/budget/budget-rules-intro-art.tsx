"use client";

import { BookmarkPlus } from "lucide-react";
import type { ReactNode } from "react";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { BankSymbol } from "@/components/captain/budget/westara-shared-symbols";
import { useIntroSceneCopy } from "@/components/captain/intro-scene/intro-scene";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { categoryTileTintCss } from "@/lib/captain/budget/budget-category-tiles-shared";
import type { BudgetRulesIntroSlideId } from "@/lib/captain/budget/budget-rules-intro-shared";
import { cn } from "@/lib/utils";

type BudgetRulesIntroArtProps = {
  slide: BudgetRulesIntroSlideId;
  sheetTitle: string;
  expenseLabel: string;
  incomeLabel: string;
  rememberLabel: string;
  amountLabel: string;
};

const CARD_WIDTH = "w-full max-w-[14.75rem] xl:max-w-[16.25rem]";

function IntroStage({ children }: { children: ReactNode }) {
  return (
    <div className="relative mx-auto flex h-[16.5rem] w-full min-w-0 max-w-[20rem] items-center justify-center md:mx-0 md:max-w-none xl:h-[18rem]">
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-1/2 size-44 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[color-mix(in_srgb,var(--captain-navy)_16%,var(--background))] md:size-48 xl:size-56 dark:bg-[color-mix(in_srgb,var(--captain-gold)_14%,var(--background))]"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute top-[14%] right-[11%] size-2.5 rounded-full bg-[color-mix(in_srgb,var(--captain-gold)_55%,transparent)]"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute bottom-[16%] left-[12%] size-1.5 rounded-full bg-[color-mix(in_srgb,var(--captain-navy)_40%,transparent)] dark:bg-[color-mix(in_srgb,var(--captain-gold)_35%,transparent)]"
      />
      {children}
    </div>
  );
}

function GhostLines() {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1.5">
      <span className="h-1.5 w-[68%] rounded-full bg-foreground/15" />
      <span className="h-1.5 w-[38%] rounded-full bg-foreground/10" />
    </span>
  );
}

function TintChip({ category }: { category: string }) {
  return (
    <span
      className="h-1.5 w-7 shrink-0 rounded-full"
      style={{ backgroundColor: categoryTileTintCss(category) }}
    />
  );
}

function LeadingMark({ category }: { category: string }) {
  return (
    <span className="relative shrink-0">
      <BudgetCategoryTile category={category} tone="wash" className="size-6" />
    </span>
  );
}

function CategoryPanel() {
  const copy = useIntroSceneCopy();
  const rows = [
    { payee: copy.payeeShop, category: "Groceries" },
    { payee: copy.payeeUtility, category: "Utilities" },
    { payee: copy.payeeEmployer, category: "Salary — Full-time" },
  ];
  return (
    <IntroStage>
      <div
        className={cn(
          CARD_WIDTH,
          "relative z-10 divide-y divide-border/40 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-[0_12px_32px_-20px_rgba(0,0,0,0.45)]",
        )}
      >
        {rows.map((row) => (
          <div key={row.payee} className="flex items-center gap-2 px-3 py-2.5">
            <span className="min-w-0 flex-1 truncate text-sm text-foreground">
              {row.payee}
            </span>
            <span className="text-sm text-muted-foreground" aria-hidden>
              →
            </span>
            <BudgetCategoryTile
              category={row.category}
              tone="wash"
              className="size-6"
            />
          </div>
        ))}
      </div>
    </IntroStage>
  );
}

function TransferStack() {
  return (
    <IntroStage>
      <div className={cn(CARD_WIDTH, "relative z-10 flex flex-col")}>
        <div className="flex items-center gap-2.5 rounded-xl border border-border/50 bg-card px-2.5 py-2 shadow-[0_8px_18px_-16px_rgba(0,0,0,0.45)]">
          <LeadingMark category="Groceries" />
          <GhostLines />
          <TintChip category="Groceries" />
        </div>
        <div className="relative z-10 -my-2 flex items-center gap-2.5 rounded-xl border border-[var(--captain-gold)]/35 bg-card px-2.5 py-2.5 shadow-[0_14px_28px_-16px_rgba(0,0,0,0.5)]">
          <LeadingMark category="Account transfer" />
          <GhostLines />
          <span
            className="inline-flex shrink-0 items-center gap-1 text-sm text-foreground/70"
            aria-hidden
          >
            <span className="h-2 w-8 rounded-full bg-foreground/40" />⇄
          </span>
        </div>
        <div className="flex items-center gap-2.5 rounded-xl border border-border/50 bg-card px-2.5 py-2 shadow-[0_8px_18px_-16px_rgba(0,0,0,0.45)]">
          <LeadingMark category="Utilities" />
          <GhostLines />
          <TintChip category="Utilities" />
        </div>
      </div>
    </IntroStage>
  );
}

function SheetLine({
  icon,
  framed = true,
}: {
  icon: ReactNode;
  framed?: boolean;
}) {
  return (
    <div className="flex items-center gap-2.5">
      {framed ? (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted/70 text-muted-foreground">
          {icon}
        </span>
      ) : (
        icon
      )}
      <GhostLines />
      <span className="h-1.5 w-4 shrink-0 rounded-full bg-foreground/10" />
    </div>
  );
}

function BookingSheet({
  sheetTitle,
  expenseLabel,
  incomeLabel,
  rememberLabel,
  amountLabel,
}: Omit<BudgetRulesIntroArtProps, "slide">) {
  return (
    <IntroStage>
      <div className={cn(CARD_WIDTH, "relative z-10")}>
        <div className="rounded-2xl border border-border/70 bg-card px-3 pt-2.5 pb-4 shadow-[0_16px_36px_-22px_rgba(0,0,0,0.5)]">
          <p className="truncate px-2 text-center text-[0.8125rem] font-medium text-muted-foreground">
            {sheetTitle}
          </p>
          <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-muted/55 p-1">
            <span className="min-w-0 truncate rounded-md bg-background px-2 py-1 text-center text-[0.8125rem] font-medium text-foreground shadow-sm">
              {expenseLabel}
            </span>
            <span className="min-w-0 truncate px-2 py-1 text-center text-[0.8125rem] text-muted-foreground">
              {incomeLabel}
            </span>
          </div>
          <div className="mt-2 flex min-w-0 justify-center overflow-hidden px-1">
            <FormattedAmount
              text={amountLabel}
              announce={false}
              className="max-w-full text-[clamp(1.15rem,2.4vw,1.65rem)] leading-none font-medium"
            />
          </div>
          <div className="mt-2 space-y-1.5 border-t border-border/40 pt-2">
            <SheetLine icon={<BankSymbol className="size-4" />} />
            <SheetLine
              framed={false}
              icon={
                <BudgetCategoryTile category="Subscriptions" tone="saturated" />
              }
            />
          </div>
        </div>
        <div className="relative z-10 mx-3 -mt-3.5 flex min-w-0 items-center justify-center gap-2 rounded-xl border border-border/70 bg-card px-3 py-2 shadow-[0_10px_24px_-16px_rgba(0,0,0,0.45)]">
          <BookmarkPlus
            className="size-4 shrink-0 text-[var(--captain-gold)]"
            aria-hidden
          />
          <span className="truncate text-base font-semibold text-[var(--captain-gold)]">
            {rememberLabel}
          </span>
        </div>
      </div>
    </IntroStage>
  );
}

/** Decorative pictures for the Regeln intro. Not a control. */
export function BudgetRulesIntroArt(props: BudgetRulesIntroArtProps) {
  return (
    <div className="select-none" aria-hidden>
      {props.slide === "categories" ? <CategoryPanel /> : null}
      {props.slide === "transfers" ? <TransferStack /> : null}
      {props.slide === "booking" ? (
        <BookingSheet
          sheetTitle={props.sheetTitle}
          expenseLabel={props.expenseLabel}
          incomeLabel={props.incomeLabel}
          rememberLabel={props.rememberLabel}
          amountLabel={props.amountLabel}
        />
      ) : null}
    </div>
  );
}
