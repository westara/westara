"use client";

import { ChevronRight } from "lucide-react";

export type CalculatorFormula = {
  id: string;
  /** Result the line produces, in the screen's own words. */
  label: string;
  /** The math, in symbols. */
  math: string;
};

/**
 * "How it's calculated": folded by default, one quiet line until opened, so
 * the captain can check the math without it crowding the figures.
 */
export function CalculatorFormulas({
  title,
  formulas,
  legend,
  testId,
}: {
  title: string;
  formulas: readonly CalculatorFormula[];
  legend: string;
  testId: string;
}) {
  return (
    <details className="group" data-testid={testId}>
      <summary className="captain-focus-ring captain-type-meta -mx-1 inline-flex h-11 cursor-pointer list-none items-center gap-1.5 rounded-md px-1 text-muted-foreground transition-colors duration-[var(--duration-captain-whisper)] hover:text-foreground md:h-9 [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden
          className="size-3.5 transition-transform duration-[var(--duration-captain-whisper)] group-open:rotate-90 motion-reduce:transition-none"
        />
        {title}
      </summary>
      <div className="mt-2 space-y-3 border-l border-border/50 pl-4">
        <dl className="space-y-2.5">
          {formulas.map((formula) => (
            <div key={formula.id} className="space-y-0.5">
              <dt className="captain-type-meta text-muted-foreground">
                {formula.label}
              </dt>
              <dd className="break-words font-mono text-xs text-foreground/90">
                {formula.math}
              </dd>
            </div>
          ))}
        </dl>
        <p className="captain-type-meta max-w-prose text-muted-foreground">
          {legend}
        </p>
      </div>
    </details>
  );
}
