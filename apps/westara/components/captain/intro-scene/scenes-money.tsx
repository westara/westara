"use client";

import { Landmark, PiggyBank, Wallet } from "lucide-react";
import type { ReactNode } from "react";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import {
  SceneAmount,
  SceneBar,
  SceneCard,
  useIntroSceneCurrency,
} from "@/components/captain/intro-scene/intro-scene-parts";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatMoney } from "@/lib/captain/core/formatters";
import type { IntroSceneCopy } from "@/lib/captain/intro-scene/intro-scene-copy";
import { INTRO_SCENE_DEMO } from "@/lib/captain/intro-scene/intro-scene-demo-data";
import { introSceneFill } from "@/lib/captain/intro-scene/intro-scene-shared";

export function SceneBookings({ copy }: { copy: IntroSceneCopy }) {
  const rows = [
    {
      id: "shop",
      payee: copy.payeeShop,
      categoryLabel: copy.groceries,
      category: INTRO_SCENE_DEMO.bookings[0].category,
      amount: INTRO_SCENE_DEMO.bookings[0].amount,
    },
    {
      id: "pay",
      payee: copy.payeeEmployer,
      categoryLabel: copy.income,
      category: INTRO_SCENE_DEMO.bookings[2].category,
      amount: INTRO_SCENE_DEMO.bookings[2].amount,
    },
  ];
  return (
    <SceneCard className="flex flex-col gap-3 px-3.5 py-3">
      {rows.map((row) => (
        <div key={row.id} className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <BudgetCategoryTile category={row.category} />
            <div className="min-w-0">
              <div className="truncate text-xs font-medium leading-tight text-foreground">
                {row.payee}
              </div>
              <div className="truncate text-[0.6875rem] leading-tight text-muted-foreground">
                {row.categoryLabel}
              </div>
            </div>
          </div>
          <SceneAmount
            amount={row.amount}
            signed
            className={
              row.amount > 0
                ? "text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                : "text-xs font-medium text-foreground"
            }
          />
        </div>
      ))}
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
  const currency = useIntroSceneCurrency();
  return (
    <span className="shrink-0 text-xs font-medium text-[var(--captain-gold-dim)]">
      {introSceneFill(template, {
        amount: formatMoney(amount, currency, false, locale),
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
  const featured = [INTRO_SCENE_DEMO.budget[0], INTRO_SCENE_DEMO.budget[2]];
  const left = (
    <SceneCard className="flex flex-col gap-3 px-3.5 py-3">
      {featured.map((row) => {
        const pct = Math.round((row.spent / row.plan) * 100);
        return (
          <div key={row.id} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <BudgetCategoryTile category={row.category} />
                <span className="truncate text-xs font-medium text-foreground">
                  {budgetLabel(copy, row.id)}
                </span>
              </div>
              <MoneyLeft template={copy.left} amount={row.plan - row.spent} />
            </div>
            <SceneBar value={pct} tone={row.tone} />
          </div>
        );
      })}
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
              <BudgetCategoryTile category={mark.category} />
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
  const rows = [
    {
      id: "checking",
      label: copy.checking,
      icon: Landmark,
      amount: INTRO_SCENE_DEMO.accounts[0].amount,
    },
    {
      id: "savings",
      label: copy.savings,
      icon: PiggyBank,
      amount: INTRO_SCENE_DEMO.accounts[1].amount,
    },
    {
      id: "cash",
      label: copy.cash,
      icon: Wallet,
      amount: INTRO_SCENE_DEMO.accounts[2].amount,
    },
  ];
  return (
    <SceneCard className="flex flex-col gap-2 px-3.5 py-3">
      {rows.map((row) => {
        const Icon = row.icon;
        return (
          <div key={row.id} className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-foreground/8 text-foreground">
                <Icon className="size-3.5" aria-hidden />
              </span>
              <span className="truncate text-xs font-medium text-foreground">
                {row.label}
              </span>
            </span>
            <SceneAmount
              amount={row.amount}
              precise={false}
              className="text-xs font-medium text-foreground"
            />
          </div>
        );
      })}
      <div className="mt-0.5 flex items-center justify-between gap-2 border-t border-border/70 pt-2">
        <span className="text-xs font-medium text-[var(--captain-gold-dim)]">
          {copy.total}
        </span>
        <SceneAmount
          amount={INTRO_SCENE_DEMO.accountTotal}
          precise
          className="text-xs font-semibold text-[var(--captain-gold-dim)]"
        />
      </div>
    </SceneCard>
  );
}
