"use client";

import {
  FileQuestion,
  FileWarning,
  HandCoins,
  HelpCircle,
  NotebookText,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import type {
  ImportFileLane,
  ImportUnsupportedReason,
} from "@/lib/captain/import/import-lane-sniff-shared";

export type ImportFileRouteCardCopy = {
  ambiguousTitle: string;
  ambiguousDetail: (fileName: string) => string;
  openAsBroker: string;
  openAsBank: string;
  unsupportedPdfTitle: string;
  unsupportedPdfDetail: string;
  unsupportedSheetTitle: string;
  unsupportedSheetDetail: (fileName: string) => string;
  unsupportedOtherTitle: string;
  unsupportedOtherDetail: string;
  showExportSteps: string;
  dismiss: string;
};

type AmbiguousCardProps = {
  kind: "ambiguous";
  fileName: string;
  copy: ImportFileRouteCardCopy;
  onChooseLane: (lane: ImportFileLane) => void;
  onDismiss: () => void;
};

type UnsupportedCardProps = {
  kind: "unsupported";
  fileName: string;
  reason: ImportUnsupportedReason;
  copy: ImportFileRouteCardCopy;
  onShowExportGuide: () => void;
  onDismiss: () => void;
};

export type ImportFileRouteCardProps =
  | AmbiguousCardProps
  | UnsupportedCardProps;

export function ImportFileRouteCard(props: ImportFileRouteCardProps) {
  const { copy, fileName, onDismiss } = props;

  if (props.kind === "ambiguous") {
    return (
      <section
        role="status"
        aria-live="polite"
        data-testid="import-ambiguous-route-card"
        className="rounded-xl border border-[var(--captain-gold)]/35 bg-[var(--captain-gold)]/[0.05] px-4 py-4 text-left"
      >
        <div className="flex items-start gap-3">
          <span
            className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-[var(--captain-gold)]/30 bg-[var(--captain-gold)]/10 text-[var(--captain-gold-dim)]"
            aria-hidden
          >
            <FileQuestion className="size-4" strokeWidth={1.6} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-semibold tracking-tight text-foreground text-pretty">
                {copy.ambiguousTitle}
              </p>
              <button
                type="button"
                className="captain-touch captain-focus-ring -mt-1 -mr-1.5 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
                aria-label={copy.dismiss}
                onClick={onDismiss}
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <p className="mt-1 captain-type-meta text-muted-foreground text-pretty">
              {copy.ambiguousDetail(fileName)}
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Button
                type="button"
                variant="outline"
                data-testid="import-route-choose-portfolio"
                className="captain-quiet-outline captain-touch h-11 min-h-11 justify-start gap-2 px-3.5 text-sm font-medium sm:h-10 sm:min-h-10"
                onClick={() => props.onChooseLane("portfolio")}
              >
                <NotebookText
                  className="size-4 shrink-0 text-[var(--captain-gold-dim)]"
                  strokeWidth={1.6}
                  aria-hidden
                />
                <span className="truncate">{copy.openAsBroker}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                data-testid="import-route-choose-cash"
                className="captain-quiet-outline captain-touch h-11 min-h-11 justify-start gap-2 px-3.5 text-sm font-medium sm:h-10 sm:min-h-10"
                onClick={() => props.onChooseLane("cash")}
              >
                <HandCoins
                  className="size-4 shrink-0 text-[var(--captain-gold-dim)]"
                  strokeWidth={1.6}
                  aria-hidden
                />
                <span className="truncate">{copy.openAsBank}</span>
              </Button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const title =
    props.reason === "pdf"
      ? copy.unsupportedPdfTitle
      : props.reason === "spreadsheet"
        ? copy.unsupportedSheetTitle
        : copy.unsupportedOtherTitle;

  const detail =
    props.reason === "pdf"
      ? copy.unsupportedPdfDetail
      : props.reason === "spreadsheet"
        ? copy.unsupportedSheetDetail(fileName)
        : copy.unsupportedOtherDetail;

  return (
    <section
      role="alert"
      data-testid="import-unsupported-file-card"
      className="rounded-xl border border-border/70 bg-muted/20 px-4 py-4 text-left"
    >
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-background/60 text-muted-foreground"
          aria-hidden
        >
          <FileWarning className="size-4" strokeWidth={1.6} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold tracking-tight text-foreground text-pretty">
              {title}
            </p>
            <button
              type="button"
              className="captain-touch captain-focus-ring -mt-1 -mr-1.5 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
              aria-label={copy.dismiss}
              onClick={onDismiss}
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
          <p className="mt-1 captain-type-meta text-muted-foreground text-pretty">
            {detail}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="captain-touch captain-focus-ring inline-flex min-h-9 items-center gap-1.5 rounded-sm captain-type-meta font-medium text-foreground underline-offset-2 hover:underline"
              onClick={props.onShowExportGuide}
            >
              <HelpCircle className="size-3.5 shrink-0" aria-hidden />
              {copy.showExportSteps}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
