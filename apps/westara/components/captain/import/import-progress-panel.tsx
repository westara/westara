"use client";

import { Loader2 } from "lucide-react";

import { CaptainProgress } from "@/components/captain/captain-progress";
import { useImportCopy } from "@/hooks/use-import-copy";
import type { ImportProgress } from "@/lib/captain/core/types";

type ImportProgressPanelProps = {
  filename: string;
  progress: ImportProgress | null | undefined;
  rowsImported: number | null | undefined;
  rowsTotal: number | null | undefined;
  detail?: string;
};

export function ImportProgressPanel({
  filename,
  progress,
  rowsImported,
  rowsTotal,
  detail,
}: ImportProgressPanelProps) {
  const copy = useImportCopy();
  const phase = progress?.phase ?? "importing";
  const pct =
    rowsTotal && rowsTotal > 0 && rowsImported != null
      ? Math.min(100, Math.round((rowsImported / rowsTotal) * 100))
      : null;
  const phaseLabel = copy.progress.phaseLabel(phase);

  return (
    <div
      className="space-y-4 rounded-xl border border-border/50 bg-card/30 p-5 sm:p-6"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="flex items-center gap-3">
        <Loader2
          className="size-5 animate-spin text-[var(--captain-gold)] motion-reduce:animate-none"
          aria-hidden
        />
        <div>
          <p className="text-sm font-semibold tracking-tight">{phaseLabel}</p>
          <p className="captain-type-meta text-muted-foreground">{filename}</p>
        </div>
      </div>

      {detail ? (
        <p className="text-sm text-muted-foreground">{detail}</p>
      ) : progress?.step ? (
        <p className="text-sm text-muted-foreground">
          {copy.progress.step(progress.step)}
        </p>
      ) : null}

      <div className="space-y-2">
        <CaptainProgress
          value={pct ?? 0}
          indeterminate={pct == null}
          caption={phaseLabel}
          aria-label={phaseLabel}
        />
        {rowsImported != null && rowsTotal != null ? (
          <p className="font-mono captain-type-meta tabular-nums text-muted-foreground">
            {copy.progress.rowsProcessed(rowsImported, rowsTotal)}
          </p>
        ) : (
          <p className="captain-type-meta text-muted-foreground">
            {copy.progress.largeWorkbookHint}
          </p>
        )}
      </div>
    </div>
  );
}
