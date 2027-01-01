"use client";

import { ArrowLeftRight, CandlestickChart, Landmark } from "lucide-react";
import type { ReactNode } from "react";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import {
  SceneAmount,
  SceneCard,
  SceneMark,
} from "@/components/captain/intro-scene/intro-scene-parts";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import type { IntroSceneCopy } from "@/lib/captain/intro-scene/intro-scene-copy";
import { INTRO_SCENE_DEMO } from "@/lib/captain/intro-scene/intro-scene-demo-data";
import { introSceneFill } from "@/lib/captain/intro-scene/intro-scene-shared";

const RING = 2 * Math.PI * 16;

function SleeveRing() {
  const sleeves = [
    {
      pct: INTRO_SCENE_DEMO.sleeves[0].pct,
      className: "text-[var(--captain-navy)] dark:text-[hsl(210_55%_78%)]",
    },
    {
      pct: INTRO_SCENE_DEMO.sleeves[1].pct,
      className: "text-foreground/45",
    },
    {
      pct: INTRO_SCENE_DEMO.sleeves[2].pct,
      className:
        "text-[color-mix(in_srgb,var(--captain-gold)_40%,var(--muted-foreground))]",
    },
  ];
  let cursor = 0;
  return (
    <svg viewBox="0 0 44 44" className="size-11 shrink-0" aria-hidden>
      <title>62 / 23 / 15</title>
      {sleeves.map((sleeve) => {
        const length = (sleeve.pct / 100) * RING;
        const node = (
          <circle
            key={sleeve.pct}
            cx="22"
            cy="22"
            r="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="5"
            strokeDasharray={`${length} ${RING - length}`}
            strokeDashoffset={-cursor}
            className={sleeve.className}
            transform="rotate(-90 22 22)"
          />
        );
        cursor += length;
        return node;
      })}
    </svg>
  );
}

function sleeveLabel(copy: IntroSceneCopy, id: string) {
  if (id === "equity") return copy.etfWorld;
  if (id === "bonds") return copy.etfBonds;
  return copy.sleeveCash;
}

export function SceneDepotSlides({
  copy,
}: {
  copy: IntroSceneCopy;
}): ReactNode[] {
  const depotTotal = INTRO_SCENE_DEMO.positions.reduce(
    (sum, item) => sum + item.amount,
    0,
  );
  const positions = (
    <SceneCard className="flex flex-col gap-2.5 px-3.5 py-3">
      {INTRO_SCENE_DEMO.positions.map((holding) => (
        <div
          key={holding.id}
          className="flex items-center justify-between gap-2.5"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-foreground/8 text-foreground">
              <CandlestickChart className="size-3.5" aria-hidden />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-medium leading-tight text-foreground">
                {sleeveLabel(copy, holding.id)}
              </div>
              <div className="truncate text-[0.6875rem] leading-tight text-muted-foreground">
                {introSceneFill(copy.shares, {
                  count: String(holding.shares),
                })}
              </div>
            </div>
          </div>
          <SceneAmount
            amount={holding.amount}
            precise={false}
            className="text-xs font-medium text-foreground"
          />
        </div>
      ))}
      <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2">
        <span className="text-xs font-medium text-[var(--captain-gold-dim)]">
          {copy.total}
        </span>
        <SceneAmount
          amount={depotTotal}
          precise={false}
          className="text-xs font-semibold text-[var(--captain-gold-dim)]"
        />
      </div>
    </SceneCard>
  );

  const sleeveDots = [
    "bg-[var(--captain-navy)] dark:bg-[hsl(210_55%_78%)]",
    "bg-foreground/45",
    "bg-[color-mix(in_srgb,var(--captain-gold)_40%,var(--muted-foreground))]",
  ] as const;

  const ring = (
    <SceneCard className="flex items-center gap-3 px-3.5 py-3">
      <SleeveRing />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {INTRO_SCENE_DEMO.sleeves.map((sleeve, idx) => (
          <div
            key={sleeve.id}
            className="flex items-center justify-between gap-2 text-xs"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <span
                className={`size-2 shrink-0 rounded-full ${sleeveDots[idx] ?? sleeveDots[1]}`}
                aria-hidden
              />
              <span className="truncate text-foreground">
                {sleeveLabel(copy, sleeve.id)}
              </span>
            </span>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {sleeve.pct}%
            </span>
          </div>
        ))}
      </div>
    </SceneCard>
  );

  const transfer = (
    <SceneCard className="flex items-start justify-between gap-2 py-3">
      <SceneMark label={copy.giro}>
        <Landmark className="size-4" aria-hidden />
      </SceneMark>
      <ArrowLeftRight
        className="mt-2 size-3.5 shrink-0 text-muted-foreground"
        aria-hidden
      />
      <SceneMark label={copy.depot}>
        <CandlestickChart className="size-4" aria-hidden />
      </SceneMark>
    </SceneCard>
  );

  return [positions, ring, transfer];
}

function contractLabel(copy: IntroSceneCopy, id: string) {
  if (id === "rent") return copy.rent;
  if (id === "power") return copy.power;
  return copy.streaming;
}

function contractCategory(id: string) {
  if (id === "rent") return "Rent";
  if (id === "power") return "Utilities";
  return "Subscriptions";
}

export function SceneContractSlides({
  copy,
}: {
  copy: IntroSceneCopy;
}): ReactNode[] {
  const featured = INTRO_SCENE_DEMO.contracts.slice(0, 2);
  const featuredTotal = featured.reduce((sum, row) => sum + row.amount, 0);
  const list = (
    <SceneCard className="flex flex-col gap-2.5 px-3.5 py-3">
      {featured.map((row) => (
        <div key={row.id} className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <BudgetCategoryTile category={contractCategory(row.id)} />
            <div className="min-w-0">
              <div className="truncate text-xs font-medium leading-tight text-foreground">
                {contractLabel(copy, row.id)}
              </div>
              <div className="truncate text-[0.6875rem] leading-tight text-muted-foreground">
                {introSceneFill(copy.onDay, { day: String(row.day) })}
              </div>
            </div>
          </div>
          <SceneAmount
            amount={row.amount}
            precise={false}
            className="text-xs font-medium text-foreground"
          />
        </div>
      ))}
      <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2">
        <span className="text-xs font-medium text-[var(--captain-gold-dim)]">
          {copy.fixedMonth}
        </span>
        <SceneAmount
          amount={featuredTotal}
          precise={false}
          className="text-xs font-semibold text-[var(--captain-gold-dim)]"
        />
      </div>
    </SceneCard>
  );

  const marked = (
    <SceneCard className="flex flex-col items-center gap-2 py-2">
      <span className="flex w-full items-center justify-between gap-2">
        <BudgetCategoryTile category="Utilities" />
        <span className="min-w-0 flex-1 truncate text-xs text-foreground">
          {copy.payeeUtility}
        </span>
        <SceneAmount amount={-86} signed />
      </span>
      <span className="text-xs text-muted-foreground" aria-hidden>
        ↓
      </span>
      <span className="rounded-full bg-[var(--captain-gold)] px-2 py-0.5 text-xs font-medium text-[var(--captain-on-gold)]">
        {introSceneFill(copy.onDay, { day: "15" })}
      </span>
    </SceneCard>
  );

  const days = (
    <SceneCard className="py-2">
      <span className="flex justify-between gap-1">
        {INTRO_SCENE_DEMO.contracts.map((row) => {
          const markedDay = row.day === 15;
          return (
            <span
              key={row.id}
              className="flex flex-1 flex-col items-center gap-1"
            >
              <span
                className={
                  markedDay
                    ? "flex size-8 items-center justify-center rounded-lg bg-[var(--captain-gold)] text-sm font-medium tabular-nums text-[var(--captain-on-gold)]"
                    : "flex size-8 items-center justify-center rounded-lg bg-foreground/8 text-sm font-medium tabular-nums text-foreground"
                }
              >
                {row.day}
              </span>
              <span className="line-clamp-2 text-center text-xs leading-snug text-muted-foreground">
                {contractLabel(copy, row.id)}
              </span>
            </span>
          );
        })}
      </span>
    </SceneCard>
  );

  return [list, marked, days];
}

function MonthLine() {
  const locale = useFormatLocale();
  const name = new Intl.DateTimeFormat(locale, { month: "long" }).format(
    new Date(2026, INTRO_SCENE_DEMO.overview.month - 1, 1),
  );
  return <span className="text-xs text-muted-foreground">{name}</span>;
}

function HouseholdPreview({ copy }: { copy: IntroSceneCopy }) {
  return (
    <div className="flex flex-col gap-2">
      <MonthLine />
      <div className="grid grid-cols-2 gap-2">
        <span className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">
            {copy.incomeLabel}
          </span>
          <SceneAmount
            amount={INTRO_SCENE_DEMO.overview.income}
            precise={false}
          />
        </span>
        <span className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">
            {copy.spendLabel}
          </span>
          <SceneAmount
            amount={INTRO_SCENE_DEMO.overview.spend}
            precise={false}
          />
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-1">
        <span className="text-xs text-[var(--captain-gold-dim)]">
          {copy.leftLabel}
        </span>
        <SceneAmount
          amount={INTRO_SCENE_DEMO.overview.left}
          precise={false}
          className="text-[var(--captain-gold-dim)]"
        />
      </div>
    </div>
  );
}

function WealthPreview({
  copy,
  emphasize,
}: {
  copy: IntroSceneCopy;
  emphasize: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <span className="block text-xs text-muted-foreground">
          {copy.wealth}
        </span>
        <SceneAmount
          amount={INTRO_SCENE_DEMO.overview.wealth}
          precise={false}
          className={emphasize ? "text-[var(--captain-gold-dim)]" : undefined}
        />
      </div>
      <SleeveRing />
    </div>
  );
}

export function SceneOverview({
  copy,
  focus,
}: {
  copy: IntroSceneCopy;
  focus: CaptainFocus;
}) {
  return (
    <SceneCard className="flex flex-col gap-2">
      {focus === "portfolio" ? null : <HouseholdPreview copy={copy} />}
      {focus === "household" ? null : (
        <WealthPreview copy={copy} emphasize={focus === "portfolio"} />
      )}
    </SceneCard>
  );
}
