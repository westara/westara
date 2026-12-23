"use client";

import { Download } from "lucide-react";
import { useState } from "react";

import { BankCsvFileGuide } from "@/components/captain/intelligence/bank-csv-file-guide";
import type { BankCsvCopy } from "@/hooks/use-bank-csv-copy";
import { downloadSampleBankCsv } from "@/lib/captain/ai/bank-csv-shared";
import { cn } from "@/lib/utils";

type BankCsvFormatGuidePanelProps = {
  sampleCsvLabel: string;
  supportedFormatsLinkLabel: string;
  guide: BankCsvCopy["fileGuide"];
  className?: string;
};

/** Quiet secondary links under the shared import dropzone. */
export function BankCsvFormatGuidePanel({
  sampleCsvLabel,
  supportedFormatsLinkLabel,
  guide,
  className,
}: BankCsvFormatGuidePanelProps) {
  const [showGuide, setShowGuide] = useState(false);

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <button
          type="button"
          onClick={() => downloadSampleBankCsv()}
          className="captain-type-meta captain-focus-ring captain-touch inline-flex items-center gap-1.5 rounded-sm font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
        >
          <Download className="size-3.5" aria-hidden />
          {sampleCsvLabel}
        </button>
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="captain-type-meta captain-focus-ring captain-touch rounded-sm font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
          aria-expanded={showGuide}
        >
          {supportedFormatsLinkLabel}
        </button>
      </div>

      {showGuide ? (
        <BankCsvFileGuide
          copy={guide}
          className="rounded-lg border border-border/45 bg-muted/10 px-3 py-3"
        />
      ) : null}
    </div>
  );
}
