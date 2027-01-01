"use client";

import {
  type CSSProperties,
  type FocusEvent,
  type ReactNode,
  useEffect,
  useRef,
} from "react";

import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { useMobileFormSheetKeyboardLayout } from "@/hooks/use-mobile-form-sheet-keyboard-layout";
import { scrollFocusedSheetField } from "@/hooks/use-sheet-field-above-keyboard";
import { cn } from "@/lib/utils";

/**
 * Phone Portemonnaie dialog. Same shell as a booking sheet.
 * 16px fields (via budget-sheet-form) so iOS does not zoom in.
 * While the keyboard is open the sheet fits the visual viewport.
 * When the field blurs, the page pan is cleared so the sheet sits back on screen.
 */
export const CASH_DIALOG_CLASS =
  "captain-sheet captain-trade-sheet budget-form-sheet budget-sheet-form flex max-h-[min(92dvh,40rem)] min-w-0 flex-col gap-0 overflow-hidden overscroll-y-contain p-0 lg:!inset-x-auto lg:!bottom-auto lg:!left-1/2 lg:!top-1/2 lg:!h-auto lg:!w-[min(32rem,calc(100vw-2rem))] lg:!max-w-none lg:!-translate-x-1/2 lg:!-translate-y-1/2 lg:!rounded-2xl lg:!border lg:!border-border lg:!shadow-lg";

const FIELD_SELECTOR = "input, textarea, select";

function isSheetField(node: EventTarget | null): node is HTMLElement {
  return node instanceof HTMLElement && node.matches(FIELD_SELECTOR);
}

/** iOS leaves the layout viewport scrolled after the keyboard Done key. */
function releasePhoneSheetPan(sheet: HTMLElement) {
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    active !== sheet &&
    sheet.contains(active) &&
    active.matches(FIELD_SELECTOR)
  ) {
    return;
  }
  window.scrollTo(0, 0);
}

type CashFormSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  "aria-label": string;
  closeLabel: string;
  children: ReactNode;
  className?: string;
  "data-cash-spend-sheet"?: true;
  "data-cash-expense-sheet"?: true;
  "data-cash-deposit-sheet"?: true;
  "data-cash-split-sheet"?: true;
  "data-cash-ledger-sheet"?: true;
  "data-cash-created-sheet"?: true;
  "data-step"?: number | string;
};

export function CashFormSheet({
  open,
  onOpenChange,
  "aria-label": ariaLabel,
  closeLabel,
  children,
  className,
  "data-cash-spend-sheet": spendSheet,
  "data-cash-expense-sheet": expenseSheet,
  "data-cash-deposit-sheet": depositSheet,
  "data-cash-split-sheet": splitSheet,
  "data-cash-ledger-sheet": ledgerSheet,
  "data-cash-created-sheet": createdSheet,
  "data-step": step,
}: CashFormSheetProps) {
  const isMobile = useIsMobile();
  const keyboard = useMobileFormSheetKeyboardLayout(open && isMobile);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const fieldRef = useRef<HTMLElement | null>(null);
  const pendingRelease = useRef(false);
  const keyboardStyle: CSSProperties | undefined =
    keyboard.maxHeightPx != null
      ? {
          maxHeight: `${keyboard.maxHeightPx}px`,
          ...(keyboard.bottomPx > 0
            ? { bottom: `${keyboard.bottomPx}px` }
            : {}),
        }
      : undefined;

  useEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    if (!viewport) return;
    const follow = () => {
      requestAnimationFrame(() => {
        const field = fieldRef.current;
        if (field && document.activeElement === field) {
          scrollFocusedSheetField(field);
          return;
        }
        if (!pendingRelease.current) return;
        const sheet = sheetRef.current;
        if (!sheet) return;
        pendingRelease.current = false;
        releasePhoneSheetPan(sheet);
      });
    };
    viewport.addEventListener("resize", follow);
    viewport.addEventListener("scroll", follow);
    return () => {
      viewport.removeEventListener("resize", follow);
      viewport.removeEventListener("scroll", follow);
    };
  }, [open]);

  const onFocusCapture = (event: FocusEvent<HTMLDivElement>) => {
    if (!isSheetField(event.target)) return;
    const field = event.target;
    fieldRef.current = field;
    requestAnimationFrame(() => scrollFocusedSheetField(field));
  };

  const onBlurCapture = (event: FocusEvent<HTMLDivElement>) => {
    const sheet = event.currentTarget;
    if (fieldRef.current === event.target) fieldRef.current = null;
    pendingRelease.current = true;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!pendingRelease.current) return;
        pendingRelease.current = false;
        releasePhoneSheetPan(sheet);
      });
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        ref={sheetRef}
        side="bottom"
        aria-label={ariaLabel}
        closeLabel={closeLabel}
        showCloseButton={false}
        data-keyboard-open={keyboard.maxHeightPx != null ? "true" : undefined}
        style={keyboardStyle}
        className={cn(CASH_DIALOG_CLASS, className)}
        onFocusCapture={onFocusCapture}
        onBlurCapture={onBlurCapture}
        {...(spendSheet ? { "data-cash-spend-sheet": "" } : {})}
        {...(expenseSheet ? { "data-cash-expense-sheet": "" } : {})}
        {...(depositSheet ? { "data-cash-deposit-sheet": "" } : {})}
        {...(splitSheet ? { "data-cash-split-sheet": "" } : {})}
        {...(ledgerSheet ? { "data-cash-ledger-sheet": "" } : {})}
        {...(createdSheet ? { "data-cash-created-sheet": "" } : {})}
        {...(step != null ? { "data-step": step } : {})}
      >
        {children}
      </SheetContent>
    </Sheet>
  );
}
