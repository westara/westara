"use client";

import { Dialog as SheetPrimitive } from "@base-ui/react/dialog";
import { XIcon } from "lucide-react";
import type * as React from "react";
import { createContext, useCallback, useContext, useRef } from "react";
import { Button } from "@/components/ui/button";
import { DialogChromeText } from "@/components/ui/dialog-chrome-text";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePointerAxisGesture } from "@/hooks/use-pointer-axis-gesture";
import { shouldCaptureSheetDrag } from "@/lib/captain/core/gesture-lock-shared";
import {
  overlayOpacityForSheetDrag,
  resolveSheetDismiss,
} from "@/lib/captain/core/gesture-physics-shared";
import { captainHapticTap } from "@/lib/captain/core/haptic-shared";
import { cn } from "@/lib/utils";

const HANDLE_ZONE_PX = 72;

function assignRef<T>(ref: React.Ref<T> | undefined, node: T | null) {
  if (!ref) return;
  if (typeof ref === "function") {
    ref(node);
    return;
  }
  (ref as React.MutableRefObject<T | null>).current = node;
}

type SheetActions = { close: () => void; unmount: () => void };

const SheetActionsContext =
  createContext<React.RefObject<SheetActions | null> | null>(null);

function Sheet({
  actionsRef: actionsRefProp,
  ...props
}: SheetPrimitive.Root.Props) {
  const internalActionsRef = useRef<SheetActions | null>(null);
  const actionsRef = actionsRefProp ?? internalActionsRef;
  return (
    <SheetActionsContext.Provider value={actionsRef}>
      <SheetPrimitive.Root
        data-slot="sheet"
        actionsRef={actionsRef}
        {...props}
      />
    </SheetActionsContext.Provider>
  );
}

function SheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetPortal({ ...props }: SheetPrimitive.Portal.Props) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />;
}

function SheetOverlay({
  className,
  ref,
  ...props
}: SheetPrimitive.Backdrop.Props & {
  ref?: React.Ref<HTMLDivElement>;
}) {
  return (
    <SheetPrimitive.Backdrop
      ref={ref}
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-black/10 transition-opacity duration-captain-whisper ease-captain-calm data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs",
        className,
      )}
      {...props}
    />
  );
}

function isSheetHandleStart(
  target: EventTarget | null,
  localY: number,
  side: "top" | "right" | "bottom" | "left",
  height: number,
): boolean {
  if (target instanceof Element) {
    if (target.closest("[data-sheet-drag-handle]")) return true;
    if (side !== "top" && target.closest("[data-slot='sheet-header']")) {
      return true;
    }
  }
  if (side === "top") return localY >= height - HANDLE_ZONE_PX;
  return localY <= HANDLE_ZONE_PX;
}

function nearestScrollable(
  start: EventTarget | null,
  root: HTMLElement,
): HTMLElement | null {
  let el: HTMLElement | null =
    start instanceof HTMLElement
      ? start
      : start instanceof Element
        ? start.parentElement
        : null;
  while (el && el !== root) {
    const overflowY = window.getComputedStyle(el).overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      el.scrollHeight > el.clientHeight + 1
    ) {
      return el;
    }
    el = el.parentElement;
  }
  return null;
}

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  closeLabel,
  overlayClassName,
  motion = "slide",
  dismiss = "overlay",
  onPointerDown: onPointerDownProp,
  ref: consumerRef,
  ...props
}: SheetPrimitive.Popup.Props & {
  side?: "top" | "right" | "bottom" | "left";
  showCloseButton?: boolean;
  /** Localised sr-only label for the X button. */
  closeLabel?: string;
  overlayClassName?: string;
  /** Desktop ⌘K uses fade — no 1.25rem slide on a keyboard surface. */
  motion?: "slide" | "fade";
  /** Phone bottom/top sheets opt in to drag-to-dismiss. Default is overlay / X. */
  dismiss?: "overlay" | "drag";
  ref?: React.Ref<HTMLDivElement>;
}) {
  const isMobile = useIsMobile();
  const actionsRef = useContext(SheetActionsContext);
  const sheetRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const isTop = side === "top";
  const dragEnabled =
    dismiss === "drag" && (side === "bottom" || isTop) && isMobile;

  const getBounds = useCallback(
    (target: HTMLElement) => {
      const height = Math.max(1, target.getBoundingClientRect().height);
      if (isTop) return { min: -height, max: 0, dimension: height };
      return { min: 0, max: height, dimension: height };
    },
    [isTop],
  );

  const resolveRelease = useCallback(
    (position: number, velocity: number, target: HTMLElement) => {
      const height = Math.max(1, target.getBoundingClientRect().height);
      if (
        resolveSheetDismiss({
          positionY: position,
          velocityY: velocity,
          sheetHeight: height,
          edge: isTop ? "negative" : "positive",
        })
      ) {
        const close = actionsRef?.current?.close;
        if (!close) return { to: 0 };
        // Finish the swipe in JS. Tap / overlay / X keep the 1.25rem
        // ending travel — a CSS translateY(100%) throw on every close
        // shoved the whole panel off-screen.
        return {
          to: isTop ? -height : height,
          after: () => {
            captainHapticTap();
            close();
          },
        };
      }
      return { to: 0 };
    },
    [actionsRef, isTop],
  );

  const onOffset = useCallback((px: number) => {
    const overlay = overlayRef.current;
    const sheet = sheetRef.current;
    if (!overlay) return;
    if (!overlay.hasAttribute("data-sheet-dragging")) return;
    const height = Math.max(1, sheet?.getBoundingClientRect().height ?? 1);
    overlay.style.opacity = String(overlayOpacityForSheetDrag(px, height));
  }, []);

  const onDraggingChange = useCallback((dragging: boolean) => {
    const overlay = overlayRef.current;
    if (!overlay) return;
    overlay.toggleAttribute("data-sheet-dragging", dragging);
    if (dragging) {
      overlay.style.transition = "none";
      return;
    }
    overlay.style.opacity = "";
    overlay.style.transition = "";
  }, []);

  const shouldCapture = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return false;
      }
      const sheet = sheetRef.current;
      if (!sheet) return false;
      const rect = sheet.getBoundingClientRect();
      const localY = event.clientY - rect.top;
      const fromHandle = isSheetHandleStart(
        event.target,
        localY,
        side,
        rect.height,
      );
      if (
        event.target instanceof Element &&
        !fromHandle &&
        getComputedStyle(event.target).touchAction === "none"
      ) {
        return false;
      }
      if (isTop) return fromHandle;
      const scrollable = nearestScrollable(event.target, sheet);
      return shouldCaptureSheetDrag({
        fromHandle,
        scrollTop: scrollable ? scrollable.scrollTop : null,
      });
    },
    [isTop, side],
  );

  const drag = usePointerAxisGesture({
    axis: "y",
    enabled: dragEnabled,
    targetRef: sheetRef,
    getBounds,
    onOffset,
    onDraggingChange,
    rubberband: isTop ? "max" : "min",
    lock: isTop ? "negative" : "positive",
    shouldCapture,
    resolveRelease,
  });

  return (
    <SheetPortal>
      <SheetOverlay ref={overlayRef} className={overlayClassName} />
      <SheetPrimitive.Popup
        {...props}
        ref={(node) => {
          sheetRef.current = node;
          assignRef(consumerRef, node);
        }}
        data-slot="sheet-content"
        data-side={side}
        data-motion={motion}
        data-dismiss={dismiss}
        onPointerDown={(event) => {
          onPointerDownProp?.(event);
          if (dragEnabled) drag.onPointerDown(event);
        }}
        onPointerMove={dragEnabled ? drag.onPointerMove : undefined}
        onPointerUp={dragEnabled ? drag.onPointerUp : undefined}
        onPointerCancel={dragEnabled ? drag.onPointerCancel : undefined}
        onClickCapture={dragEnabled ? drag.onClickCapture : undefined}
        className={cn(
          // Positioning + motion. Safe-area padding lives in globals.css on
          // [data-slot="sheet-content"][data-side=…] so p-0 full-bleed sheets
          // still clear notch / home indicator on iPhone + Android.
          "fixed z-50 flex flex-col gap-4 bg-card bg-clip-padding text-sm text-card-foreground shadow-lg transition duration-captain-step ease-captain-out data-ending-style:opacity-0 data-starting-style:opacity-0 data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-r data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:border-l data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b data-[side=left]:sm:max-w-sm data-[side=right]:sm:max-w-sm",
          motion === "slide" &&
            "data-[side=bottom]:data-ending-style:translate-y-[1.25rem] data-[side=bottom]:data-starting-style:translate-y-[1.25rem] data-[side=left]:data-ending-style:translate-x-[-1.25rem] data-[side=left]:data-starting-style:translate-x-[-1.25rem] data-[side=right]:data-ending-style:translate-x-[1.25rem] data-[side=right]:data-starting-style:translate-x-[1.25rem] data-[side=top]:data-ending-style:translate-y-[-1.25rem] data-[side=top]:data-starting-style:translate-y-[-1.25rem]",
          className,
        )}
      >
        {dragEnabled && !isTop ? (
          <div
            data-sheet-drag-handle
            className="captain-sheet-grabber absolute inset-x-0 top-0 z-20 flex h-6 items-center justify-center md:hidden"
            aria-hidden
          >
            <span className="captain-sheet-grabber__pill" />
          </div>
        ) : null}
        {children}
        {dragEnabled && isTop ? (
          <div
            data-sheet-drag-handle
            className="captain-sheet-grabber relative z-20 flex h-6 shrink-0 items-center justify-center md:hidden"
            aria-hidden
          >
            <span className="captain-sheet-grabber__pill" />
          </div>
        ) : null}
        {showCloseButton ? (
          <SheetPrimitive.Close
            data-slot="sheet-close"
            render={
              <Button
                variant="ghost"
                className="captain-sheet-dismiss captain-touch absolute top-3 right-3 z-50 size-11 md:size-10"
                size="icon"
              />
            }
          >
            <XIcon />
            <span className="sr-only">
              {closeLabel ?? <DialogChromeText messageKey="dialog.close" />}
            </span>
          </SheetPrimitive.Close>
        ) : null}
      </SheetPrimitive.Popup>
    </SheetPortal>
  );
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-0.5 p-4", className)}
      {...props}
    />
  );
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  );
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn(
        "font-heading text-base font-medium text-foreground",
        className,
      )}
      {...props}
    />
  );
}

function SheetDescription({
  className,
  ...props
}: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
};
