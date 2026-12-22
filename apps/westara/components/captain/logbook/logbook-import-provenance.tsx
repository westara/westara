"use client";

import { FileDown } from "lucide-react";

import {
  formatLogbookProvenanceSourceLine,
  type LogbookProvenanceChannel,
  resolveLogbookImportProvenance,
} from "@/lib/captain/reports/logbook-import-provenance-shared";
import { cn } from "@/lib/utils";

export type LogbookImportProvenanceLabels = {
  imported: string;
  openBanking: string;
  fileImport: string;
  watchOnly: string;
};

type LogbookImportProvenanceProps = {
  hasImportHash?: boolean;
  externalRef?: string | null;
  importHash?: string | null;
  labels: LogbookImportProvenanceLabels;
  className?: string;
};

function channelLabel(
  channel: LogbookProvenanceChannel,
  labels: LogbookImportProvenanceLabels,
): string {
  switch (channel) {
    case "open_banking":
      return labels.openBanking;
    case "file":
      return labels.fileImport;
    case "watch_only":
      return labels.watchOnly;
    default:
      return labels.imported;
  }
}

/**
 * Calm read-only strip when a logbook row came from import (or has a broker ref).
 * Open Banking / file / watch-only — never show internal bankais hashes as order id.
 */
export function LogbookImportProvenance({
  hasImportHash = false,
  externalRef,
  importHash,
  labels,
  className,
}: LogbookImportProvenanceProps) {
  const view = resolveLogbookImportProvenance({
    hasImportHash,
    externalRef,
    importHash,
  });
  if (!view) return null;

  const source = formatLogbookProvenanceSourceLine(
    channelLabel(view.channel, labels),
    view.providerBrand,
  );
  const ref = view.orderId;

  if (!ref || !view.longRef) {
    return (
      <p
        className={cn(
          "flex min-w-0 items-center gap-1.5 captain-type-meta text-muted-foreground",
          className,
        )}
        data-testid="logbook-import-provenance"
      >
        <FileDown
          className="size-3.5 shrink-0 text-[var(--captain-gold-dim)]"
          aria-hidden
        />
        <span className="min-w-0 truncate">
          <span className="font-medium text-foreground/80">{source}</span>
          {ref ? (
            <>
              <span className="mx-1 text-border" aria-hidden>
                ·
              </span>
              <span className="font-mono tabular-nums text-foreground/85">
                {ref}
              </span>
            </>
          ) : null}
        </span>
      </p>
    );
  }

  return (
    <div
      className={cn(
        "min-w-0 rounded-lg border border-border/50 bg-muted/15 px-3 py-2.5",
        className,
      )}
      data-testid="logbook-import-provenance"
    >
      <div className="flex items-center gap-1.5 captain-type-label text-[var(--captain-gold-dim)]">
        <FileDown className="size-3.5 shrink-0" aria-hidden />
        {source}
      </div>
      <p
        className={cn(
          "mt-1.5 min-w-0 font-mono text-foreground/90",
          "text-[11px] leading-relaxed tracking-tight",
          "break-all [overflow-wrap:anywhere] select-all",
        )}
        title={ref}
      >
        {ref}
      </p>
    </div>
  );
}
