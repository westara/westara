"use client";

import { Layers, Loader2 } from "lucide-react";
import { useCallback, useState } from "react";

import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import { BankCsvSupercharger } from "@/components/captain/intelligence/bank-csv-supercharger";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useBankCsvCopy } from "@/hooks/use-bank-csv-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useImportCopy } from "@/hooks/use-import-copy";
import { useIsMobile } from "@/hooks/use-mobile";
import { dispatchBankAisConnect } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import type { BankImportModalSaveChrome } from "@/lib/captain/budget/budget-bank-import-shared";
import { BUDGET_BANK_IMPORT_HELP_HREF } from "@/lib/captain/budget/budget-ui-shared";
import { cn } from "@/lib/utils";

type BankStatementImportSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImportComplete?: () => void;
  /** Files chosen before the sheet opened (Import page dropzone). */
  initialFiles?: File[] | null;
};

export function BankStatementImportSheet({
  open,
  onOpenChange,
  onImportComplete,
  initialFiles = null,
}: BankStatementImportSheetProps) {
  const copy = useBankCsvCopy();
  const budgetCopy = useBudgetCopy();
  const importCopy = useImportCopy();
  const isMobile = useIsMobile();
  const side = isMobile ? "bottom" : "right";
  const isBottom = side === "bottom";
  const [saveChrome, setSaveChrome] =
    useState<BankImportModalSaveChrome | null>(null);
  const [sourceFileName, setSourceFileName] = useState<string | null>(null);

  const handleSuccess = () => {
    onImportComplete?.();
  };

  const handleClose = () => {
    setSourceFileName(null);
    onOpenChange(false);
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) setSourceFileName(null);
    onOpenChange(next);
  };

  const handleSaveChromeChange = useCallback(
    (chrome: BankImportModalSaveChrome | null) => {
      setSaveChrome(chrome);
    },
    [],
  );

  // Only show footer save while the sheet is open (no effect-to-clear).
  const footerChrome = open ? saveChrome : null;
  const showPrimarySave = Boolean(footerChrome?.ready);

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side={side}
        dismiss="drag"
        className={cn(
          "flex flex-col gap-0 overflow-hidden p-0",
          "captain-sheet captain-trade-sheet captain-position-sheet captain-bank-import-sheet",
          isBottom && "max-h-[95dvh]",
          isBottom && "rounded-t-2xl",
        )}
      >
        <SheetHeader className="shrink-0 space-y-1 border-b border-border/30 px-6 py-5 pr-12 md:px-7">
          <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
            {copy.importSheet.title}
          </SheetTitle>
          <SheetDescription className="captain-type-meta text-muted-foreground text-pretty">
            {copy.importSheet.description}
          </SheetDescription>
          {open && sourceFileName ? (
            <p
              className="truncate captain-type-meta text-foreground/80"
              title={sourceFileName}
            >
              {sourceFileName}
            </p>
          ) : null}
        </SheetHeader>

        <div className="budget-form-body flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain px-4 py-4 sm:px-5">
          {open ? (
            <BankCsvSupercharger
              key={
                initialFiles?.[0]
                  ? `${initialFiles[0].name}-${initialFiles[0].lastModified}`
                  : "bank-import-idle"
              }
              embedded
              inModal
              initialFiles={initialFiles}
              onImportSuccess={handleSuccess}
              onClose={handleClose}
              onModalSaveChromeChange={handleSaveChromeChange}
              onSourceFileName={setSourceFileName}
            />
          ) : null}
        </div>

        <div className="shrink-0 space-y-2.5 border-t border-border/30 bg-card px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
          {showPrimarySave && footerChrome ? (
            <div className="space-y-2">
              {footerChrome.summary ? (
                <p className="truncate captain-type-meta font-mono tabular-nums text-muted-foreground">
                  {footerChrome.summary}
                </p>
              ) : null}
              <Button
                type="button"
                variant="gold"
                className="captain-touch h-11 w-full gap-2 font-medium"
                disabled={footerChrome.saveDisabled}
                title={footerChrome.disabledTitle}
                aria-busy={footerChrome.applying}
                onClick={() => footerChrome.onSave()}
              >
                {footerChrome.applying ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Layers className="size-4" aria-hidden />
                )}
                {footerChrome.saveLabel}
              </Button>
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-2">
            <CaptainHelpTopicLink
              href={BUDGET_BANK_IMPORT_HELP_HREF}
              label={importCopy.quickImport.helpLink}
              ariaLabel={budgetCopy.spendPage.helpBankImportAria}
            />
            <div className="flex items-center gap-2">
              {!showPrimarySave ? (
                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    dispatchBankAisConnect({ returnTo: "actuals" });
                  }}
                  className="captain-touch rounded-md px-3 py-1.5 text-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
                >
                  {copy.importSheet.connectBank}
                </button>
              ) : null}
              <button
                type="button"
                onClick={handleClose}
                className="captain-touch rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
              >
                {copy.importSheet.close}
              </button>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
