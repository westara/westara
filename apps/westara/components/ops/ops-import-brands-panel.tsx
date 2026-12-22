"use client";

import Link from "next/link";
import { useLocale } from "next-intl";
import { type ReactNode, useMemo, useRef, useState } from "react";

import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { StatusPill } from "@/components/ops/status-pill";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMerchantLogoDomain } from "@/hooks/use-merchant-logo-domain";
import {
  localBrandCatalog,
  localBrandMatch,
  localBrandNeedleCount,
} from "@/lib/captain/budget/budget-local-brand-categories-shared";
import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";
import {
  opsBrandLockCategoryDetail,
  opsBrandLockCategoryTitle,
  opsBrandLocksCopy,
  opsBrandShopsSummary,
  opsBrandTryLabel,
} from "@/lib/ops/ops-import-brands-shared";
import {
  formatOpsEuNumber,
  opsStaffLocale,
} from "@/lib/ops/ops-staff-locale-shared";
import { opsTaxonomyUiLabel } from "@/lib/ops/ops-taxonomy-labels-shared";
import { OPS_CARD_CLASS } from "@/lib/ops/ops-ui-shared";
import { cn } from "@/lib/utils";

const OPS_TEXT_LINK =
  "captain-focus-ring rounded-sm font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline";

const TRY_EXAMPLES = [
  "REWE SAGT DANKE",
  "Mastercard Lastschrift",
  "Gasthaus Zur Post",
  "Nettobetrag 12,40",
] as const;

export function OpsImportBrandsPanel() {
  const locale = opsStaffLocale(useLocale());
  const copy = opsBrandLocksCopy(locale);
  const catalog = useMemo(() => localBrandCatalog(), []);
  const needleCount = localBrandNeedleCount();
  const resultRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState("");
  const [sample, setSample] = useState("");

  const foldedFilter = foldEuropeanLetters(filter.trim());
  const visible = catalog
    .map((group) => ({
      category: group.category,
      labels: group.labels.filter((label) => {
        if (!foldedFilter) return true;
        return (
          foldEuropeanLetters(group.category).includes(foldedFilter) ||
          foldEuropeanLetters(
            opsTaxonomyUiLabel(group.category, locale),
          ).includes(foldedFilter) ||
          foldEuropeanLetters(label).includes(foldedFilter)
        );
      }),
    }))
    .filter((group) => group.labels.length > 0);
  const visibleCount = visible.reduce(
    (sum, group) => sum + group.labels.length,
    0,
  );

  const trimmedSample = sample.trim();
  const match = trimmedSample ? localBrandMatch(trimmedSample) : null;
  const mark = useMerchantLogoDomain(trimmedSample);

  function trySample(next: string) {
    setSample(next);
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    resultRef.current?.scrollIntoView({
      block: "nearest",
      behavior: reduce ? "auto" : "smooth",
    });
  }

  return (
    <>
      <OpsPageHeader
        title="Category locks"
        description={copy.headerDescription}
        backHref="/ops"
      />

      <div className="space-y-4">
        <section
          aria-label="Category locks status"
          className="rounded-xl border border-[var(--ops-border)] bg-[var(--ops-panel)] px-4 py-3 sm:px-5"
        >
          <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
            <StatusPill
              status="idle"
              label={copy.readOnly}
              className="mt-0.5"
            />
            <p className="min-w-0 flex-1 text-sm leading-relaxed text-[var(--ops-muted)]">
              {copy.rule}
            </p>
          </div>
        </section>

        <Card className={OPS_CARD_CLASS}>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{copy.tryTitle}</CardTitle>
            <CardDescription>{copy.tryDescription}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="import-brand-sample" className="text-sm">
                {copy.slipLabel}
              </Label>
              <Input
                id="import-brand-sample"
                value={sample}
                onChange={(event) => setSample(event.target.value)}
                placeholder="REWE SAGT DANKE"
                maxLength={240}
                className="captain-input captain-focus-ring h-11 sm:h-10"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {TRY_EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  aria-label={opsBrandTryLabel(example, locale)}
                  className="captain-focus-ring inline-flex min-h-11 items-center rounded-md border border-[var(--ops-border)] px-3 text-sm text-[var(--ops-fg)] transition-colors hover:bg-[var(--ops-hover)] sm:min-h-10"
                  onClick={() => trySample(example)}
                >
                  {example}
                </button>
              ))}
            </div>
            <div
              ref={resultRef}
              className="grid gap-3 sm:grid-cols-2"
              aria-live="polite"
              data-testid="import-brand-try-result"
            >
              <Verdict
                kicker={copy.category}
                title={opsBrandLockCategoryTitle(match, locale)}
                detail={opsBrandLockCategoryDetail(
                  match,
                  trimmedSample.length > 0,
                  locale,
                )}
                quiet={!match}
              />
              <Verdict
                kicker={copy.mark}
                title={mark ?? copy.noMark}
                detail={mark ? copy.markUsed : copy.noPin}
                quiet={!mark}
              />
            </div>
          </CardContent>
        </Card>

        <Card className={OPS_CARD_CLASS}>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{copy.shopsTitle}</CardTitle>
            <CardDescription>
              {opsBrandShopsSummary(
                locale,
                visibleCount,
                needleCount,
                catalog.length,
                foldedFilter.length > 0,
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="import-brand-filter" className="text-sm">
                {copy.filterLabel}
              </Label>
              <Input
                id="import-brand-filter"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                placeholder={copy.filterPlaceholder}
                maxLength={64}
                className="captain-input captain-focus-ring h-11 sm:h-10"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            {visible.length === 0 ? (
              <p className="m-0 text-sm text-[var(--ops-muted)]">
                {copy.noShops}
              </p>
            ) : (
              <div className="space-y-5">
                {visible.map((group) => (
                  <section key={group.category} aria-label={group.category}>
                    <h2 className="mb-2 text-sm font-semibold text-[var(--ops-fg)]">
                      {opsTaxonomyUiLabel(group.category, locale)}
                      <span className="ml-2 font-mono font-normal tabular-nums text-[var(--ops-muted)]">
                        {formatOpsEuNumber(group.labels.length)}
                      </span>
                    </h2>
                    <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                      {group.labels.map((label) => {
                        const active =
                          match?.label === label &&
                          match.category === group.category;
                        return (
                          <li key={`${group.category}-${label}`}>
                            <button
                              type="button"
                              aria-pressed={active}
                              aria-label={opsBrandTryLabel(label, locale)}
                              onClick={() => trySample(label)}
                              className={cn(
                                "captain-focus-ring inline-flex min-h-10 items-center rounded-md border px-2.5 py-1 font-mono text-sm transition-colors",
                                active
                                  ? "border-[var(--ops-accent)] bg-[color-mix(in_srgb,var(--ops-accent)_16%,transparent)] text-[var(--ops-fg)]"
                                  : "border-[var(--ops-border)] text-[var(--ops-fg)] hover:bg-[var(--ops-hover)]",
                              )}
                            >
                              {label}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <p className="text-sm text-[var(--ops-muted)]">
          <Link href="/ops/budget/categories" className={OPS_TEXT_LINK}>
            {copy.taxonomy}
          </Link>
          <span aria-hidden> · </span>
          <Link href="/ops/logos" className={OPS_TEXT_LINK}>
            {copy.merchantMarks}
          </Link>
        </p>
      </div>
    </>
  );
}

function Verdict({
  kicker,
  title,
  detail,
  quiet,
}: {
  kicker: string;
  title: string;
  detail: ReactNode;
  quiet: boolean;
}) {
  return (
    <div className="rounded-lg border border-[var(--ops-border)] px-3 py-3">
      <p className="m-0 text-sm text-[var(--ops-muted)]">{kicker}</p>
      <p
        className={cn(
          "m-0 mt-1 text-sm font-semibold",
          quiet ? "text-[var(--ops-muted)]" : "text-[var(--ops-fg)]",
        )}
      >
        {title}
      </p>
      <p className="m-0 mt-1 text-sm leading-relaxed text-[var(--ops-muted)]">
        {detail}
      </p>
    </div>
  );
}
