"use client";

import { Landmark, PiggyBank, Wallet } from "lucide-react";
import type { ReactNode } from "react";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import {
  SceneAmount,
  SceneArrow,
  SceneBar,
  SceneCard,
  SceneMark,
} from "@/components/captain/intro-scene/intro-scene-parts";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatEur } from "@/lib/captain/core/formatters";
import type { IntroSceneCopy } from "@/lib/captain/intro-scene/intro-scene-copy";
import { INTRO_SCENE_DEMO } from "@/lib/captain/intro-scene/intro-scene-demo-data";
import { introSceneFill } from "@/lib/captain/intro-scene/intro-scene-shared";

export function SceneBookings({ copy }: { copy: IntroSceneCopy }) {
  const booking = INTRO_SCENE_DEMO.bookings[0];
  return (
    <SceneCard className="flex flex-col items-center gap-3 py-2">
      <span className="w-fit rounded-full bg-[var(--captain-gold)] px-2 py-0.5 text-xs font-medium text-[var(--captain-on-gold)]">
        {copy.chipNew}
      </span>
      <span className="flex w-full items-start justify-center gap-3">
        <SceneMark label={copy.bank}>
          <Landmark className="size-4" aria-hidden />
        </SceneMark>
        <SceneArrow />
        <SceneMark bare label={copy.payeeShop}>
          <BudgetCategoryTile category="Groceries" tone="wash" />
        </SceneMark>
      </span>
      <SceneAmount amount={booking.amount} signed />
    </SceneCard>
  );
}

function budgetLabel(copy: IntroSceneCopy, id: string) {
  if (id === "groceries") return copy.groceries;
  if (id === "leisure") return copy.leisure;
  return copy.mobility;
}

function MoneyLeft({ template, amount }: { template: string; amount: number }) {
  const locale = useFormatLocale();
  return (
    <span className="shrink-0 text-xs font-medium text-[var(--captain-gold-dim)]">
      {introSceneFill(template, {
        amount: formatEur(amount, false, locale),
      })}
    </span>
  );
}

const BUDGET_MARKS = [
  { id: "groceries", category: "Groceries" },
  { id: "leisure", category: "Entertainment & Sport" },
  { id: "mobility", category: "Transport" },
] as const;

export function SceneBudgetSlides({
  copy,
}: {
  copy: IntroSceneCopy;
}): ReactNode[] {
  const lead = INTRO_SCENE_DEMO.budget[0];
  const leadPct = Math.round((lead.spent / lead.plan) * 100);
  const left = (
    <SceneCard className="flex flex-col items-center gap-2 py-2">
      <BudgetCategoryTile category="Groceries" tone="wash" />
      <span className="text-xs text-foreground">{copy.groceries}</span>
      <span className="w-full">
        <SceneBar value={leadPct} tone="gold" />
      </span>
      <MoneyLeft template={copy.left} amount={lead.plan - lead.spent} />
    </SceneCard>
  );

  const bars = (
    <SceneCard className="flex flex-col gap-2 py-2">
      <span className="flex items-start justify-between gap-1">
        {BUDGET_MARKS.map((mark) => {
          const row = INTRO_SCENE_DEMO.budget.find(
            (item) => item.id === mark.id,
          );
          const plan = row?.plan ?? 0;
          const first = mark.id === "groceries";
          return (
            <span
              key={mark.id}
              className="flex min-w-0 flex-1 flex-col items-center gap-1"
            >
              <BudgetCategoryTile category={mark.category} tone="wash" />
              <span className="line-clamp-2 text-center text-xs leading-snug text-foreground">
                {budgetLabel(copy, mark.id)}
              </span>
              <SceneAmount
                amount={plan}
                precise={false}
                className={
                  first
                    ? "text-[var(--captain-gold-dim)]"
                    : "text-muted-foreground"
                }
              />
            </span>
          );
        })}
      </span>
    </SceneCard>
  );

  const yearMarks = [40, 55, 48, 62, 58, 70];
  const quiet = (
    <SceneCard>
      <span className="mb-2 block text-xs text-muted-foreground">
        {copy.year}
      </span>
      <span className="flex h-10 items-end gap-1">
        {yearMarks.map((height, index) => {
          const current = index === yearMarks.length - 1;
          return (
            <span
              key={height}
              className={
                current
                  ? "h-full flex-1 rounded-sm bg-[var(--captain-gold)]"
                  : "flex-1 rounded-sm bg-[color-mix(in_srgb,var(--captain-navy)_40%,var(--background))] dark:bg-[color-mix(in_srgb,var(--captain-navy)_30%,hsl(210_55%_78%))]"
              }
              style={{ height: current ? "100%" : `${height}%` }}
            />
          );
        })}
      </span>
    </SceneCard>
  );

  return [left, bars, quiet];
}

export function SceneAccounts({ copy }: { copy: IntroSceneCopy }) {
  const marks = [
    { label: copy.checking, icon: Landmark },
    { label: copy.savings, icon: PiggyBank },
    { label: copy.cash, icon: Wallet },
  ];
  return (
    <SceneCard className="flex flex-col gap-3 py-2">
      <span className="flex items-start justify-between gap-1">
        {marks.map((mark) => {
          const Icon = mark.icon;
          return (
            <SceneMark key={mark.label} label={mark.label}>
              <Icon className="size-4" aria-hidden />
            </SceneMark>
          );
        })}
      </span>
      <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2">
        <span className="text-xs font-medium text-[var(--captain-gold-dim)]">
          {copy.total}
        </span>
        <SceneAmount
          amount={INTRO_SCENE_DEMO.accountTotal}
          precise
          className="text-[var(--captain-gold-dim)]"
        />
      </div>
    </SceneCard>
  );
}
