"use client";

import { ReceiptText, Split } from "lucide-react";
import { useRef } from "react";

import { Button } from "@/components/ui/button";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";

const ACTION_CHIP_CLASS =
  "captain-quiet-outline captain-touch h-11 min-h-11 gap-1.5 rounded-full px-3.5 text-[0.8125rem] font-medium text-foreground/85 hover:text-foreground sm:h-9 sm:min-h-9 sm:px-3";

type BudgetTransactionSplitStartActionsProps = {
  splitLabel: string;
  receiptLabel: string;
  errorFallback: string;
  onEnterSplit: () => void;
  onReceiptFile: (file: File) => Promise<void>;
};

export function BudgetTransactionSplitStartActions({
  splitLabel,
  receiptLabel,
  errorFallback,
  onEnterSplit,
  onReceiptFile,
}: BudgetTransactionSplitStartActionsProps) {
  const receiptFileRef = useRef<HTMLInputElement>(null);
  const { toastCaptainError } = useCaptainErrorToast();
  return (
    <div className="flex flex-wrap items-center gap-2 pt-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={ACTION_CHIP_CLASS}
        data-testid="budget-tx-split"
        onClick={onEnterSplit}
      >
        <Split
          className="size-3.5 shrink-0 text-muted-foreground"
          aria-hidden
        />
        <span>{splitLabel}</span>
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={ACTION_CHIP_CLASS}
        data-testid="budget-tx-receipt"
        onClick={() => receiptFileRef.current?.click()}
      >
        <ReceiptText
          className="size-3.5 shrink-0 text-muted-foreground"
          aria-hidden
        />
        <span>{receiptLabel}</span>
      </Button>
      <input
        ref={receiptFileRef}
        type="file"
        accept=".csv,text/csv"
        aria-label={receiptLabel}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          void onReceiptFile(file).catch((error: unknown) => {
            toastCaptainError(errorFallback, error);
          });
        }}
      />
    </div>
  );
}
