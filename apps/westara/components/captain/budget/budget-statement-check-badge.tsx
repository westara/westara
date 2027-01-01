"use client";

import { CaptainInfoTip } from "@/components/captain/captain-info-tip";
import { Badge } from "@/components/ui/badge";
import { useBankCsvCopy } from "@/hooks/use-bank-csv-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import type { StatementIntegrityResult } from "@/lib/captain/budget/budget-statement-integrity-shared";
import { formatMoney } from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import { cn } from "@/lib/utils";

/** Does the file add up by itself? Import preview, before anything is saved. */
export function BudgetStatementCheckBadge({
  integrity,
  className,
  hideUnknown = false,
  onlyGap = false,
}: {
  integrity?: StatementIntegrityResult | null;
  className?: string;
  /** Hide muted unknown states (e.g. CSV with no balances). */
  hideUnknown?: boolean;
  /** Only when the math fails, as a plain sentence. */
  onlyGap?: boolean;
}) {
  const copy = useBankCsvCopy().statementCheck;
  const { formatLocale } = useFormatBaseMoney();

  if (!integrity) return null;
  if (hideUnknown && integrity.status === "unknown") return null;

  // Import live preview: onlyGap still hides balanced/unknown.
  if (onlyGap && integrity.status !== "gap") return null;

  const deltaLabel = formatMoney(
    Math.abs(integrity.delta),
    integrity.currency?.trim() || DEFAULT_PORTFOLIO_BASE,
    false,
    formatLocale,
  );
  const statusLabel =
    integrity.status === "balanced"
      ? copy.balanced
      : integrity.status === "gap"
        ? copy.gap(deltaLabel)
        : integrity.reason === "multi_statement"
          ? copy.unknownMulti
          : integrity.reason === "partial_balances"
            ? copy.unknownPartial
            : integrity.reason === "currency_mismatch"
              ? copy.unknownCurrency
              : integrity.reason === "empty_input"
                ? copy.unknownEmpty
                : copy.unknownNoBalances;

  if (onlyGap && integrity.status === "gap") {
    return (
      <div
        className={cn(
          "inline-flex max-w-full items-start gap-1.5 text-xs leading-snug text-amber-700/90 dark:text-amber-400/90",
          className,
        )}
        role="status"
        aria-label={copy.ariaGap(deltaLabel)}
      >
        <span className="min-w-0">{copy.gap(deltaLabel)}</span>
        <CaptainInfoTip
          text={copy.gapHint}
          ariaLabel={copy.gapHint}
          className="mt-0.5 shrink-0"
        />
      </div>
    );
  }

  const ariaLabel =
    integrity.status === "balanced"
      ? copy.ariaBalanced
      : integrity.status === "gap"
        ? copy.ariaGap(deltaLabel)
        : copy.ariaUnknown;

  return (
    <div
      className={cn(
        "inline-flex max-w-full flex-wrap items-center gap-1.5",
        className,
      )}
      role="status"
      aria-label={ariaLabel}
    >
      <span className="captain-type-label text-muted-foreground">
        {copy.label}
      </span>
      <Badge
        variant="outline"
        className={cn(
          "font-mono text-sm tracking-tight",
          integrity.status === "balanced" &&
            "border-emerald-500/35 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400",
          integrity.status === "gap" &&
            "border-amber-500/40 bg-amber-500/5 text-amber-700 dark:text-amber-400",
          integrity.status === "unknown" &&
            "border-border/70 text-muted-foreground",
        )}
      >
        {statusLabel}
      </Badge>
      {integrity.status === "gap" && (
        <CaptainInfoTip text={copy.gapHint} ariaLabel={copy.gapHint} />
      )}
    </div>
  );
}
