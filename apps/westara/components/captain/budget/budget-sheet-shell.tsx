"use client";

import { Loader2, X } from "lucide-react";
import {
  type ComponentProps,
  type CSSProperties,
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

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

const DRAG_BLUR_THRESHOLD_PX = 14;

type BudgetSheetChromeContextValue = {
  isMobileBottom: boolean;
  keyboardOpen: boolean;
  headerActionSlot: HTMLDivElement | null;
  setHeaderActionSlot: (node: HTMLDivElement | null) => void;
};

const BudgetSheetChromeContext = createContext<BudgetSheetChromeContextValue>({
  isMobileBottom: false,
  keyboardOpen: false,
  headerActionSlot: null,
  setHeaderActionSlot: () => {},
});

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
  /** Where the focus goes on close, when the opener is not the place. */
  finalFocus?: ComponentProps<typeof SheetContent>["finalFocus"];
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
  finalFocus,
}: BudgetSheetProps) {
  const isMobile = useIsMobile();
  const side = sideProp ?? (isMobile ? "bottom" : "right");
  const isBottom = side === "bottom";
  const isMobileBottom = isBottom && isMobile;
  const keyboard = useMobileFormSheetKeyboardLayout(open && isMobileBottom);
  const keyboardOpen = keyboard.maxHeightPx != null;
  const [headerActionSlot, setHeaderActionSlot] =
    useState<HTMLDivElement | null>(null);

  const keyboardStyle: CSSProperties | undefined = keyboardOpen
    ? {
        maxHeight: `${keyboard.maxHeightPx}px`,
        ...(keyboard.bottomPx > 0 ? { bottom: `${keyboard.bottomPx}px` } : {}),
      }
    : undefined;

  const chrome = useMemo<BudgetSheetChromeContextValue>(
    () => ({
      isMobileBottom,
      keyboardOpen,
      headerActionSlot,
      setHeaderActionSlot,
    }),
    [isMobileBottom, keyboardOpen, headerActionSlot],
  );

  return (
    <BudgetSheetChromeContext.Provider value={chrome}>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        disablePointerDismissal={disablePointerDismissal}
      >
        <SheetContent
          side={side}
          dismiss={dismiss}
          finalFocus={finalFocus}
          showCloseButton={false}
          data-keyboard-open={keyboardOpen ? "true" : undefined}
          style={keyboardStyle}
          className={cn(
            "captain-sheet captain-trade-sheet flex min-h-0 flex-col gap-0 overflow-hidden overscroll-y-contain p-0",
            // SheetContent sets data-[side=bottom]:h-auto (0,2,0). A plain
            // h-[…] loses that fight, so flex-1 + overflow-y-auto never
            // activate and the list clips. Match the data-side variant.
            isBottom && "data-[side=bottom]:max-h-[95dvh] rounded-t-2xl",
            isBottom && !fit && "data-[side=bottom]:h-[min(95dvh,max-content)]",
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
    </BudgetSheetChromeContext.Provider>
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
  const { isMobileBottom, keyboardOpen, setHeaderActionSlot } = useContext(
    BudgetSheetChromeContext,
  );

  return (
    <SheetHeader
      className={cn(
        "budget-sheet-header shrink-0 space-y-0 border-b border-border/30 px-5 pt-5 pb-3 md:px-7 md:py-5",
        isMobileBottom && keyboardOpen && "px-4 py-2",
        className,
      )}
    >
      <div className="budget-sheet-header-row flex items-center justify-between gap-2.5">
        <div className="budget-sheet-header-copy order-1 min-w-0 flex-1 space-y-0.5">
          <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight text-foreground sm:text-lg">
            {title}
          </SheetTitle>
          {subtitle && !(isMobileBottom && keyboardOpen) ? (
            <SheetDescription className="budget-sheet-subtitle m-0 truncate">
              {subtitle}
            </SheetDescription>
          ) : null}
        </div>
        <SheetClose
          render={
            <Button
              variant="ghost"
              type="button"
              className="budget-sheet-header-close captain-sheet-header-close captain-touch order-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full md:size-10 md:rounded-md"
            />
          }
        >
          <X className="size-4" aria-hidden />
          <span className="sr-only">{closeAria}</span>
        </SheetClose>
        {isMobileBottom ? (
          <div
            ref={setHeaderActionSlot}
            className="budget-sheet-header-action order-3 shrink-0 empty:hidden"
          />
        ) : null}
      </div>
    </SheetHeader>
  );
}

export function BudgetSheetBody({
  children,
  className,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  ...props
}: React.ComponentProps<"div">) {
  const { isMobileBottom, keyboardOpen } = useContext(BudgetSheetChromeContext);
  const touchStartYRef = useRef<number | null>(null);

  return (
    <div
      className={cn(
        "budget-form-body flex min-h-0 flex-1 flex-col gap-3 overflow-x-hidden overflow-y-auto overscroll-y-contain px-5 py-4 md:px-7 md:py-5 [-webkit-overflow-scrolling:touch]",
        isMobileBottom && keyboardOpen && "px-4 py-3",
        className,
      )}
      onTouchStart={(event) => {
        onTouchStart?.(event);
        if (
          isMobileBottom &&
          keyboardOpen &&
          event.touches.length === 1 &&
          event.target !== document.activeElement
        ) {
          touchStartYRef.current = event.touches[0]?.clientY ?? null;
        } else {
          touchStartYRef.current = null;
        }
      }}
      onTouchMove={(event) => {
        onTouchMove?.(event);
        if (!isMobileBottom || !keyboardOpen) return;
        const startY = touchStartYRef.current;
        const currentY = event.touches[0]?.clientY;
        if (startY == null || currentY == null) return;
        if (Math.abs(currentY - startY) < DRAG_BLUR_THRESHOLD_PX) return;
        touchStartYRef.current = null;
        const active = document.activeElement;
        if (
          active instanceof HTMLInputElement ||
          active instanceof HTMLTextAreaElement
        ) {
          active.blur();
        }
      }}
      onTouchEnd={(event) => {
        onTouchEnd?.(event);
        touchStartYRef.current = null;
      }}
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
        "budget-sheet-footer shrink-0 flex-col gap-2 border-t border-border/30 px-5 py-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-7 md:py-4 sm:flex-col",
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
  /** Keep Cancel/Back + Save in the bottom footer on mobile (e.g. sub-step back flow). */
  keepFooterOnMobile?: boolean;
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
  keepFooterOnMobile = false,
}: BudgetSheetFooterSplitProps) {
  const { isMobileBottom, headerActionSlot } = useContext(
    BudgetSheetChromeContext,
  );

  // On phone bottom sheets, portal Save into the compact top header (iOS modal bar)
  // so Cancel does not duplicate X and the form keeps maximum vertical viewport.
  if (
    isMobileBottom &&
    !keepFooterOnMobile &&
    formId != null &&
    headerActionSlot
  ) {
    return createPortal(
      <Button
        variant="gold"
        type="submit"
        form={formId}
        className="captain-touch h-11 min-h-11 rounded-full px-4 text-sm font-semibold captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
        disabled={saving || disabled || submitDisabled}
        aria-busy={saving}
        data-testid={submitTestId}
      >
        {saving ? (
          <>
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            {savingLabel ?? submitLabel}
          </>
        ) : (
          submitLabel
        )}
      </Button>,
      headerActionSlot,
    );
  }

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
  keepFooterOnMobile = false,
}: {
  submitLabel: string;
  savingLabel?: string;
  saving?: boolean;
  formId?: string;
  disabled?: boolean;
  keepFooterOnMobile?: boolean;
}) {
  const { isMobileBottom, headerActionSlot } = useContext(
    BudgetSheetChromeContext,
  );

  if (
    isMobileBottom &&
    !keepFooterOnMobile &&
    formId != null &&
    headerActionSlot
  ) {
    return createPortal(
      <Button
        variant="gold"
        type="submit"
        form={formId}
        className="captain-touch h-11 min-h-11 rounded-full px-4 text-sm font-semibold captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
        disabled={saving || disabled}
        aria-busy={saving}
      >
        {saving ? (
          <>
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            {savingLabel ?? submitLabel}
          </>
        ) : (
          submitLabel
        )}
      </Button>,
      headerActionSlot,
    );
  }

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
