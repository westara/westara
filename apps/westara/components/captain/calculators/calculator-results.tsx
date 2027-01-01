"use client";

import type { ReactNode } from "react";

import {
  type CalculatorHelp,
  CalculatorInfoTip,
} from "@/components/captain/calculators/calculator-info-tip";
import { FormattedNumericText } from "@/components/ui/formatted-amount";

/**
 * Results column. On wide screens it stays in view beside a long form, so
 * every keystroke shows its effect without scrolling.
 */
export const CALCULATOR_RESULTS_CLASS =
  "@container min-w-0 space-y-3 lg:sticky lg:top-[calc(var(--captain-shell-header-height)+1.5rem)] lg:self-start";

/** Framed card for calculator inputs and fact rows, same chrome as the charts. */
export const CALCULATOR_CARD_CLASS =
  "fleet-command-panel rounded-xl border border-card-line/70";

/**
 * One or two lead figures; the first carries the gold accent. Splits by the
 * column's own width, so a half-width results column keeps whole labels.
 */
export const CALCULATOR_HERO_GRID_CLASS = "grid gap-3 @xl:grid-cols-2";

export type CalculatorFact = {
  id: string;
  label: string;
  value: string;
  hint?: string | null;
  /** Longer explanation behind an ⓘ beside the label. */
  help?: CalculatorHelp | null;
};

/**
 * Secondary results as quiet label · value rows in one card, instead of a
 * wall of equal tiles. Rows read like a ledger on a phone.
 */
export function CalculatorFactList({
  facts,
  testId,
}: {
  facts: readonly CalculatorFact[];
  testId: string;
}) {
  if (facts.length === 0) return null;
  return (
    <dl
      className={`${CALCULATOR_CARD_CLASS} divide-y divide-border/40 px-4`}
      data-testid={testId}
    >
      {facts.map((fact) => (
        <div
          key={fact.id}
          className="flex items-start justify-between gap-4 py-3"
          data-testid={`${testId}-${fact.id}`}
        >
          <dt className="min-w-0 space-y-0.5">
            <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
              <span className="min-w-0">{fact.label}</span>
              {fact.help ? <CalculatorInfoTip help={fact.help} /> : null}
            </span>
            {fact.hint ? (
              <span className="captain-type-meta block text-muted-foreground">
                <FormattedNumericText text={fact.hint} announce={false} />
              </span>
            ) : null}
          </dt>
          <dd className="shrink-0 whitespace-nowrap text-right text-base font-medium text-foreground">
            <FormattedNumericText text={fact.value} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** What is still missing before the illustration can show. */
export function CalculatorIssues({
  issues,
  testId,
}: {
  issues: readonly string[];
  testId: string;
}) {
  return (
    <ul
      className="space-y-1.5 rounded-xl border border-dashed border-border/60 p-4 sm:p-5"
      data-testid={testId}
    >
      {issues.map((text) => (
        <li key={text} className="captain-type-meta text-muted-foreground">
          {text}
        </li>
      ))}
    </ul>
  );
}

/** Section title + body under the main grid (chart, tables). */
export function CalculatorDetailSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="bridge-section-label">{title}</h2>
      {children}
    </section>
  );
}
