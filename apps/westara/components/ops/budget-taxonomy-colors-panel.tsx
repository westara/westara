"use client";

import { useMemo } from "react";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  BUDGET_EXPENSE_CATEGORY_OPTIONS,
  BUDGET_INCOME_CATEGORY_OPTIONS,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  CATEGORY_TILE_INCOME_TINTS,
  CATEGORY_TILE_TINT_IDS,
} from "@/lib/captain/budget/budget-category-tiles-shared";
import { BUDGET_SUBCATEGORIES } from "@/lib/captain/budget/budget-subcategories-shared";
import {
  type OpsTaxonomyLabelLocale,
  opsTaxonomyUiLabel,
} from "@/lib/ops/ops-taxonomy-labels-shared";
import {
  buildTaxonomyColorBuckets,
  type TaxonomyColorBucket,
} from "@/lib/ops/ops-taxonomy-tabs-shared";
import { cn } from "@/lib/utils";

type OpsBudgetTaxonomyColorsPanelProps = {
  labelLocale: OpsTaxonomyLabelLocale;
};

function hueAngle(hsl: string): string {
  const match = /^hsl\((\d+)/.exec(hsl);
  return match?.[1] ? `${match[1]}°` : "";
}

function ColorBucketCard({
  bucket,
  labelLocale,
  twoColumnItems = false,
}: {
  bucket: TaxonomyColorBucket;
  labelLocale: OpsTaxonomyLabelLocale;
  twoColumnItems?: boolean;
}) {
  const { meta, fillVarName, items } = bucket;

  return (
    <Card className="border-[var(--ops-border)]">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="size-3.5 shrink-0 rounded-[4px] ring-1 ring-black/10 dark:ring-white/15"
              style={{ backgroundColor: `var(${fillVarName})` }}
              aria-hidden
            />
            <div className="min-w-0">
              <CardTitle className="text-sm font-semibold">
                {meta.id}{" "}
                <span className="font-normal text-[var(--ops-muted)]">
                  · {meta.hueName} ({hueAngle(meta.dayFillHsl)})
                </span>
              </CardTitle>
              <CardDescription className="mt-0.5 text-xs">
                {meta.role}
              </CardDescription>
            </div>
          </div>
          <span className="shrink-0 rounded-full border border-[var(--ops-border)] bg-[var(--ops-panel)] px-2 py-0.5 font-mono text-xs text-[var(--ops-muted)]">
            {items.length}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs text-[var(--ops-muted)]">
          <span>Day: {meta.dayFillHsl}</span>
          <span>Night: {meta.nightFillHsl}</span>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <ul
          className={cn(
            "grid gap-2.5",
            twoColumnItems ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1",
          )}
        >
          {items.map((item) => {
            const localized = item.hasLocalizedUiLabel
              ? opsTaxonomyUiLabel(item.tileCategory, labelLocale)
              : null;
            const showSub = localized != null && localized !== item.label;

            return (
              <li
                key={`${item.flow}:${item.tileCategory}`}
                className="flex min-w-0 items-center gap-2.5"
              >
                <BudgetCategoryTile
                  category={item.tileCategory}
                  flow={item.flow}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-[var(--ops-fg)]">
                    {item.label}
                  </p>
                  {showSub ? (
                    <p className="truncate captain-type-chrome text-[var(--ops-muted)]">
                      {localized}
                    </p>
                  ) : null}
                </div>
                {item.badge ? (
                  <span className="shrink-0 rounded border border-[var(--ops-border)] bg-[var(--ops-panel)] px-1.5 py-0.5 text-xs font-medium text-[var(--ops-muted)]">
                    {item.badge}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

export function OpsBudgetTaxonomyColorsPanel({
  labelLocale,
}: OpsBudgetTaxonomyColorsPanelProps) {
  const buckets = useMemo(() => buildTaxonomyColorBuckets(), []);
  const incomeBuckets = buckets.filter((b) => b.meta.flowGroup === "income");
  const spendBuckets = buckets.filter((b) => b.meta.flowGroup === "spend");
  const spendMultiBuckets = spendBuckets.filter((b) => b.items.length > 1);
  const spendSoloBuckets = spendBuckets.filter((b) => b.items.length === 1);

  const distinctBuiltInCount = useMemo(
    () =>
      new Set([
        ...BUDGET_INCOME_CATEGORY_OPTIONS.map((o) => o.value),
        ...BUDGET_EXPENSE_CATEGORY_OPTIONS.map((o) => o.value),
      ]).size,
    [],
  );

  const totalTints = CATEGORY_TILE_TINT_IDS.length;
  const incomeTintCount = CATEGORY_TILE_INCOME_TINTS.length;
  const spendTintCount = totalTints - incomeTintCount;

  return (
    <div className="space-y-6">
      <Card className="border-[var(--ops-border)]">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <CardTitle className="text-base">
                Category tile palette ({totalTints} fills)
              </CardTitle>
              <CardDescription className="mt-1">
                {incomeTintCount} income golds + {spendTintCount}{" "}
                spend/bookkeeping fills for {distinctBuiltInCount} built-in
                categories, system cash spent, and custom fallbacks.{" "}
                {BUDGET_SUBCATEGORIES.length} subcategories inherit their parent
                tile.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2 text-xs text-[var(--ops-muted)]">
              <span className="rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)] px-2.5 py-1 font-medium text-[var(--ops-fg)]">
                ≥ 4.0:1 WCAG (day &amp; night)
              </span>
              <span className="rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)] px-2.5 py-1">
                Off BTC orange &amp; P&amp;L green
              </span>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12">
            {buckets.map((bucket) => (
              <div
                key={bucket.meta.id}
                className="flex flex-col items-center rounded-lg border border-[var(--ops-border)] bg-[var(--ops-panel)] px-2 py-2.5 text-center"
              >
                <BudgetCategoryTile
                  category={bucket.meta.sampleCategory}
                  flow={bucket.meta.sampleFlow}
                />
                <span className="mt-2 text-xs font-semibold text-[var(--ops-fg)]">
                  {bucket.meta.id}
                </span>
                <span className="font-mono text-xs text-[var(--ops-muted)]">
                  {hueAngle(bucket.meta.dayFillHsl)} · {bucket.items.length}
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <section
        className="space-y-3"
        aria-labelledby="ops-colors-income-heading"
      >
        <div>
          <h2
            id="ops-colors-income-heading"
            className="text-sm font-semibold tracking-tight text-[var(--ops-fg)]"
          >
            Income buckets ({incomeTintCount} gold fills)
          </h2>
          <p className="text-xs text-[var(--ops-muted)]">
            Dark glyph ink on gold. Flow-aware tinting places income Other and
            custom income in goldDim; Account transfer stays neutral taupe.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
          {incomeBuckets.map((bucket, index) => (
            <div
              key={bucket.meta.id}
              className={index === 0 ? "lg:col-span-3" : "lg:col-span-2"}
            >
              <ColorBucketCard
                bucket={bucket}
                labelLocale={labelLocale}
                twoColumnItems={index === 0}
              />
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3" aria-labelledby="ops-colors-spend-heading">
        <div>
          <h2
            id="ops-colors-spend-heading"
            className="text-sm font-semibold tracking-tight text-[var(--ops-fg)]"
          >
            Spending &amp; bookkeeping buckets ({spendTintCount} fills)
          </h2>
          <p className="text-xs text-[var(--ops-muted)]">
            Cream glyph ink. Groceries (olive) and Personal &amp; family (muted
            sage) sit as household neighbors while keeping every pair clearly
            separable.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {spendMultiBuckets.map((bucket) => (
            <ColorBucketCard
              key={bucket.meta.id}
              bucket={bucket}
              labelLocale={labelLocale}
            />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {spendSoloBuckets.map((bucket) => (
            <ColorBucketCard
              key={bucket.meta.id}
              bucket={bucket}
              labelLocale={labelLocale}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
