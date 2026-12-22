"use client";

import { ChartColumnIncreasing, ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";

import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import { YearEndAumImportPreviewTable } from "@/components/captain/year-end-aum-import-preview";
import { Badge } from "@/components/ui/badge";
import { useImportCopy } from "@/hooks/use-import-copy";
import type { ImportYearEndAumBundle } from "@/lib/captain/import/import-year-end-aum-shared";
import {
  formatYearEndImportPreviewSummary,
  YEAR_END_AUM_HELP_HREF,
  type YearEndAumImportConflictPolicy,
  type YearEndAumRowOverride,
  type YearEndAumRowOverrides,
} from "@/lib/captain/reports/year-end-aum-import-shared";
import { cn } from "@/lib/utils";

type ImportYearEndAumSectionProps = {
  bundle: ImportYearEndAumBundle;
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  conflictPolicy: YearEndAumImportConflictPolicy;
  onConflictPolicyChange: (policy: YearEndAumImportConflictPolicy) => void;
  rowOverrides: YearEndAumRowOverrides;
  onRowOverrideChange: (year: number, action: YearEndAumRowOverride) => void;
  variant?: "inspect" | "confirm";
  initialPreviewExpanded?: boolean;
};

export function ImportYearEndAumSection({
  bundle,
  enabled,
  onEnabledChange,
  conflictPolicy,
  onConflictPolicyChange,
  rowOverrides,
  onRowOverrideChange,
  variant = "inspect",
  initialPreviewExpanded = false,
}: ImportYearEndAumSectionProps) {
  const copy = useImportCopy();
  const [previewOpen, setPreviewOpen] = useState(
    () => variant === "inspect" && initialPreviewExpanded,
  );
  const existingYears = useMemo(
    () => new Set(bundle.existingYears),
    [bundle.existingYears],
  );
  const summaryText = formatYearEndImportPreviewSummary(
    bundle.summary,
    bundle.preview.sheetName,
  );

  return (
    <div
      className={cn(
        "rounded-xl border p-4 transition-colors",
        enabled
          ? "border-[var(--captain-gold)]/30 bg-[var(--captain-gold)]/[0.04]"
          : "border-border/70 bg-card/30",
      )}
      data-testid="import-year-end-aum-section"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <input
            id="import-year-end-aum-enabled"
            type="checkbox"
            checked={enabled}
            onChange={(e) => onEnabledChange(e.target.checked)}
            className="mt-1 size-4 shrink-0 rounded border-border accent-[var(--captain-gold)]"
            aria-describedby="import-year-end-aum-summary"
          />
          <label htmlFor="import-year-end-aum-enabled" className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <ChartColumnIncreasing
                className="size-4 text-[var(--captain-gold)]"
                aria-hidden
              />
              <p className="text-sm font-medium">{copy.yearEndAum.title}</p>
              <Badge variant="outline" className="captain-type-label">
                {copy.yearEndAum.advanced}
              </Badge>
              <Badge
                variant="secondary"
                className="font-mono text-xs tabular-nums"
                data-testid="import-year-end-aum-count"
              >
                {copy.yearEndAum.snapshots(bundle.summary.total)}
              </Badge>
            </div>
            <p
              id="import-year-end-aum-summary"
              className="mt-1 captain-type-meta text-muted-foreground"
            >
              {summaryText}
            </p>
          </label>
        </div>
        {variant === "confirm" && enabled ? (
          <Badge className="shrink-0 bg-[var(--captain-gold)]/15 text-[var(--captain-gold)]">
            {copy.yearEndAum.included}
          </Badge>
        ) : null}
      </div>

      {variant === "inspect" && bundle.summary.total > 0 ? (
        <div className="mt-4 space-y-3 border-t border-border/50 pt-4">
          <button
            type="button"
            className="flex w-full items-center justify-between text-left text-sm"
            aria-expanded={previewOpen}
            data-testid="import-year-end-aum-preview-toggle"
            onClick={() => setPreviewOpen((open) => !open)}
          >
            <span className="font-medium">
              {copy.yearEndAum.snapshotPreview}
            </span>
            <ChevronDown
              className={cn(
                "size-4 text-muted-foreground transition-transform",
                previewOpen && "rotate-180",
              )}
              aria-hidden
            />
          </button>
          {previewOpen ? (
            <YearEndAumImportPreviewTable
              preview={bundle.preview}
              existingYears={existingYears}
              conflictPolicy={conflictPolicy}
              onConflictPolicyChange={
                enabled ? onConflictPolicyChange : undefined
              }
              rowOverrides={rowOverrides}
              onRowOverrideChange={enabled ? onRowOverrideChange : undefined}
              showPolicyControls={enabled}
              showRowOverrides={enabled}
            />
          ) : null}
        </div>
      ) : null}

      {enabled && variant === "confirm" ? (
        <p className="mt-3 border-t border-border/50 pt-3 text-sm text-muted-foreground">
          {copy.yearEndAum.confirmSummary(
            bundle.summary.newCount,
            bundle.summary.updateCount,
          )}
        </p>
      ) : null}

      <div className="mt-3 border-t border-border/40 pt-3">
        <CaptainHelpTopicLink
          href={YEAR_END_AUM_HELP_HREF}
          label={copy.yearEndAum.helpLink}
          ariaLabel={copy.yearEndAum.helpLinkAria}
        />
      </div>
    </div>
  );
}
