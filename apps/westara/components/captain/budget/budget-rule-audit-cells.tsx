"use client";

import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import type { BudgetRuleAuditStats } from "@/lib/captain/budget/budget-rules-analytics-shared";
import { cn } from "@/lib/utils";

/**
 * Rules list audit columns: Matches · Not applied · Taken (last 90 days).
 * The header and every row use the same widths, so the numbers stand in
 * straight columns. Phones have no room for columns: there the counts are a
 * line under the rule name (BudgetRuleAuditInline).
 */
// One width for all three: the labels are long in de / el / pl / ru
// ("Übernommen", "Αντιστοιχίσεις"). The left padding keeps neighbours apart.
const CELL = "w-28 shrink-0 pl-2 text-right tabular-nums";
const CELL_MATCHES = CELL;
const CELL_NOT_APPLIED = CELL;
const CELL_TAKEN = CELL;

function Count({
  value,
  tone = "plain",
}: {
  value: number | null;
  tone?: "plain" | "attention";
}) {
  if (value == null || value === 0) {
    return <span className="text-muted-foreground/40">–</span>;
  }
  return (
    <span
      className={cn(
        tone === "attention"
          ? "font-semibold text-[var(--captain-gold)]"
          : "text-foreground/80",
      )}
    >
      {value}
    </span>
  );
}

export function BudgetRuleAuditCells({
  audit,
  takenByLabel,
}: {
  audit: BudgetRuleAuditStats | null;
  /** "visa abrechnung (2), ga (1)" — rules that win this rule's matches. */
  takenByLabel: string | null;
}) {
  const copy = useBudgetAutopilotCopy().audit;
  const shadowed =
    audit != null && audit.matches > 0 && audit.taken === audit.matches;
  return (
    // Row button's label carries the same numbers for screen readers.
    <div
      className="hidden shrink-0 items-center captain-type-meta sm:flex"
      aria-hidden
      data-testid="budget-rule-audit"
    >
      <span className={CELL_MATCHES} title={copy.colMatchesTip}>
        <Count value={audit?.matches ?? null} />
      </span>
      <span className={CELL_NOT_APPLIED} title={copy.colNotAppliedTip}>
        <Count value={audit?.notApplied ?? null} tone="attention" />
      </span>
      <span
        className={CELL_TAKEN}
        title={takenByLabel ? copy.takenBy(takenByLabel) : copy.colTakenTip}
      >
        <Count
          value={audit?.taken ?? null}
          tone={shadowed ? "attention" : "plain"}
        />
      </span>
    </div>
  );
}

/**
 * Phones: the same counts as one line under the rule name, zeros left out
 * ("Matches 4 · Not applied 4"); "No matches" when nothing matched.
 */
export function BudgetRuleAuditInline({
  audit,
}: {
  audit: BudgetRuleAuditStats | null;
}) {
  const copy = useBudgetAutopilotCopy().audit;
  if (!audit) return null;
  const shadowed = audit.matches > 0 && audit.taken === audit.matches;
  return (
    <p
      className="mt-0.5 flex min-w-0 flex-wrap gap-x-1.5 captain-type-meta tabular-nums text-muted-foreground sm:hidden"
      aria-hidden
      data-testid="budget-rule-audit-inline"
    >
      {audit.matches === 0 ? (
        <span>{copy.chipNoMatches}</span>
      ) : (
        <span>
          {copy.colMatches} {audit.matches}
        </span>
      )}
      {audit.notApplied > 0 ? (
        <span className="font-semibold text-[var(--captain-gold)]">
          <span aria-hidden>· </span>
          {copy.colNotApplied} {audit.notApplied}
        </span>
      ) : null}
      {audit.taken > 0 ? (
        <span
          className={cn(shadowed && "font-semibold text-[var(--captain-gold)]")}
        >
          <span aria-hidden>· </span>
          {copy.colTaken} {audit.taken}
        </span>
      ) : null}
    </p>
  );
}

/** Column labels over the list, matching the row cells and the ⋯ column. */
export function BudgetRulesAuditHeader() {
  const copy = useBudgetAutopilotCopy().audit;
  return (
    <div
      className="hidden items-end gap-2 px-3 pt-3 pb-2 captain-type-label text-muted-foreground sm:flex sm:gap-3 sm:px-4 [&_div>span]:break-words [&_div>span]:hyphens-auto [&_div>span]:leading-tight"
      data-testid="budget-rules-audit-header"
    >
      <span className="min-w-0 flex-1 truncate">{copy.windowLabel}</span>
      <div className="flex shrink-0 items-end">
        <span className={CELL_MATCHES} title={copy.colMatchesTip}>
          {copy.colMatches}
        </span>
        <span className={CELL_NOT_APPLIED} title={copy.colNotAppliedTip}>
          {copy.colNotApplied}
        </span>
        <span className={CELL_TAKEN} title={copy.colTakenTip}>
          {copy.colTaken}
        </span>
      </div>
      {/* The ⋯ column. */}
      <span className="w-8 shrink-0" aria-hidden />
    </div>
  );
}
