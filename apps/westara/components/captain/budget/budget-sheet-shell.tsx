"use client";

import { Loader2, X } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useIsMobile } from "@/hooks/use-mobile";
import { useMobileFormSheetKeyboardLayout } from "@/hooks/use-mobile-form-sheet-keyboard-layout";
import { cn } from "@/lib/utils";

type BudgetSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  side?: "bottom" | "right";
  wide?: boolean;
  className?: string;
  /** Keep this sheet open while a nested sheet (e.g. Merken) is in front. */
  disablePointerDismissal?: boolean;
  /** Phone bottom drag-to-dismiss. Default overlay / X — crop/pan sheets stay overlay. */
  dismiss?: "overlay" | "drag";
  /** Short form. The sheet hugs its fields instead of filling the viewport. */
  fit?: boolean;
};

export function BudgetSheet({
  open,
  onOpenChange,
  children,
  side: sideProp,
  wide = false,
  className,
  disablePointerDismissal = false,
  dismiss = "overlay",
  fit = false,
}: BudgetSheetProps) {
  const isMobile = useIsMobile();
  const side = sideProp ?? (isMobile ? "bottom" : "right");
  const isBottom = side === "bottom";
  const keyboard = useMobileFormSheetKeyboardLayout(
    open && isBottom && isMobile,
  );
  const keyboardStyle: CSSProperties | undefined =
    keyboard.maxHeightPx != null
      ? {
          maxHeight: `${keyboard.maxHeightPx}px`,
          ...(keyboard.bottomPx > 0
            ? { bottom: `${keyboard.bottomPx}px` }
            : {}),
        }
      : undefined;

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      disablePointerDismissal={disablePointerDismissal}
    >
      <SheetContent
        side={side}
        dismiss={dismiss}
        showCloseButton={false}
        style={keyboardStyle}
        className={cn(
          "captain-sheet captain-trade-sheet flex min-h-0 flex-col gap-0 overflow-hidden overscroll-y-contain p-0",
          // SheetContent sets data-[side=bottom]:h-auto (0,2,0). A plain
          // h-[…] loses that fight, so flex-1 + overflow-y-auto never
          // activate and the list clips. Match the data-side variant.
          isBottom && "data-[side=bottom]:max-h-[92dvh] rounded-t-2xl",
          isBottom && !fit && "data-[side=bottom]:h-[min(92dvh,max-content)]",
          isBottom && fit && "data-[side=bottom]:h-auto",
          fit && "captain-sheet-fit",
          wide && "captain-position-sheet",
          !wide && "budget-form-sheet",
          className,
        )}
      >
        {children}
      </SheetContent>
    </Sheet>
  );
}

type BudgetSheetHeaderProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  className?: string;
};

export function BudgetSheetHeader({
  title,
  subtitle,
  className,
}: BudgetSheetHeaderProps) {
  const closeAria = useBudgetCopy().form.closeAria;
  return (
    <SheetHeader
      className={cn(
        "budget-sheet-header shrink-0 space-y-0 border-b border-border/30 px-6 pt-7 pb-5 md:px-7 md:py-5",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight text-foreground sm:text-lg">
            {title}
          </SheetTitle>
          {subtitle ? (
            <SheetDescription className="budget-sheet-subtitle m-0">
              {subtitle}
            </SheetDescription>
          ) : null}
        </div>
        <SheetClose
          render={
            <Button
              variant="ghost"
              type="button"
              className="captain-sheet-header-close captain-touch inline-flex size-11 shrink-0 items-center justify-center rounded-md md:size-10"
            />
          }
        >
          <X className="size-4" aria-hidden />
          <span className="sr-only">{closeAria}</span>
        </SheetClose>
      </div>
    </SheetHeader>
  );
}

export function BudgetSheetBody({
  children,
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "budget-form-body flex min-h-0 flex-1 flex-col gap-3 overflow-x-hidden overflow-y-auto overscroll-y-contain px-6 py-5 md:px-7 [-webkit-overflow-scrolling:touch]",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function BudgetSheetFooter({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <SheetFooter
      className={cn(
        "budget-sheet-footer shrink-0 flex-col gap-2 border-t border-border/30 px-6 py-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-7 sm:flex-col",
        className,
      )}
    >
      {children}
    </SheetFooter>
  );
}

type BudgetSheetFooterSplitProps = {
  cancelLabel: string;
  onCancel: () => void;
  submitLabel: string;
  savingLabel?: string;
  saving?: boolean;
  formId?: string;
  /** Both buttons off — a parent action is running. */
  disabled?: boolean;
  /** Save off, Cancel stays — for example nothing changed yet. */
  submitDisabled?: boolean;
  submitTestId?: string;
};

export function BudgetSheetFooterSplit({
  cancelLabel,
  onCancel,
  submitLabel,
  savingLabel,
  saving = false,
  formId,
  disabled = false,
  submitDisabled = false,
  submitTestId,
}: BudgetSheetFooterSplitProps) {
  return (
    <CaptainDecisionRow>
      <Button
        type="button"
        variant="outline"
        className="captain-touch h-11 min-h-11 w-full sm:h-10 sm:min-h-10"
        disabled={saving || disabled}
        onClick={onCancel}
      >
        {cancelLabel}
      </Button>
      <Button
        variant="gold"
        type="submit"
        form={formId}
        className="captain-touch h-11 min-h-11 w-full gap-1.5 font-medium captain-bg-gold captain-bg-gold-hover captain-text-on-gold sm:h-10 sm:min-h-10"
        disabled={saving || disabled || submitDisabled}
        aria-busy={saving}
        data-testid={submitTestId}
      >
        {saving ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {savingLabel ?? submitLabel}
          </>
        ) : (
          submitLabel
        )}
      </Button>
    </CaptainDecisionRow>
  );
}

export function BudgetSheetFooterPrimary({
  submitLabel,
  savingLabel,
  saving = false,
  formId,
  disabled = false,
}: {
  submitLabel: string;
  savingLabel?: string;
  saving?: boolean;
  formId?: string;
  disabled?: boolean;
}) {
  return (
    <Button
      variant="gold"
      type="submit"
      form={formId}
      className={cn(
        "captain-touch h-11 min-h-11 w-full gap-1.5 font-medium sm:h-10 sm:min-h-10",
        "captain-bg-gold captain-bg-gold-hover captain-text-on-gold",
      )}
      disabled={saving || disabled}
      aria-busy={saving}
    >
      {saving ? (
        <>
          <Loader2 className="size-4 animate-spin" aria-hidden />
          {savingLabel ?? submitLabel}
        </>
      ) : (
        submitLabel
      )}
    </Button>
  );
}

export function BudgetSheetSecondaryRow({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid w-full gap-2 sm:grid-cols-2 [&_button]:h-11 [&_button]:min-h-11 sm:[&_button]:h-10 sm:[&_button]:min-h-10",
        className,
      )}
    >
      {children}
    </div>
  );
}
