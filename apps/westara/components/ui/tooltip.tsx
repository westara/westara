"use client";

import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";

import { useCanHover } from "@/hooks/use-can-hover";
import {
  CAPTAIN_HOVER_PANEL_CLASS,
  CAPTAIN_TOOLTIP_LABEL_CLASS,
  CAPTAIN_TOOLTIP_MOTION_CLASS,
  type CaptainTooltipVariant,
} from "@/lib/captain/core/hover-panel-shared";
import { cn } from "@/lib/utils";

function TooltipProvider({
  delay = 0,
  ...props
}: TooltipPrimitive.Provider.Props) {
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delay={delay}
      {...props}
    />
  );
}

/**
 * Hover/focus labels for fine pointers only.
 * Touch devices never get a reliable pre-tap tooltip — rely on aria-label
 * or a Popover/infotip for content users must be able to open.
 */
function Tooltip({ disabled, ...props }: TooltipPrimitive.Root.Props) {
  const canHover = useCanHover();
  return (
    <TooltipPrimitive.Root
      data-slot="tooltip"
      disabled={disabled || !canHover}
      {...props}
    />
  );
}

function TooltipTrigger({ ...props }: TooltipPrimitive.Trigger.Props) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />;
}

function TooltipContent({
  className,
  side = "top",
  sideOffset = 4,
  align = "center",
  alignOffset = 0,
  variant = "label",
  hideArrow,
  children,
  ...props
}: TooltipPrimitive.Popup.Props &
  Pick<
    TooltipPrimitive.Positioner.Props,
    "align" | "alignOffset" | "side" | "sideOffset"
  > & {
    /**
     * `label` — inverted one-line chrome (Search, Istwerte holen).
     * `panel` — elevated, theme-stable explanation (FX, price, help).
     */
    variant?: CaptainTooltipVariant;
    /** Base UI Arrow is a div (not svg). Panels hide it by default. */
    hideArrow?: boolean;
  }) {
  const isPanel = variant === "panel";
  const showArrow = !(hideArrow ?? isPanel);
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        className="isolate z-50"
      >
        <TooltipPrimitive.Popup
          data-slot="tooltip-content"
          data-variant={variant}
          className={cn(
            CAPTAIN_TOOLTIP_MOTION_CLASS,
            isPanel ? CAPTAIN_HOVER_PANEL_CLASS : CAPTAIN_TOOLTIP_LABEL_CLASS,
            className,
          )}
          {...props}
        >
          {children}
          {showArrow ? (
            <TooltipPrimitive.Arrow
              className={cn(
                "z-50 size-2.5 translate-y-[calc(-50%-2px)] rotate-45 rounded-[2px] data-[side=bottom]:top-1 data-[side=inline-end]:top-1/2! data-[side=inline-end]:-left-1 data-[side=inline-end]:-translate-y-1/2 data-[side=inline-start]:top-1/2! data-[side=inline-start]:-right-1 data-[side=inline-start]:-translate-y-1/2 data-[side=left]:top-1/2! data-[side=left]:-right-1 data-[side=left]:-translate-y-1/2 data-[side=right]:top-1/2! data-[side=right]:-left-1 data-[side=right]:-translate-y-1/2 data-[side=top]:-bottom-2.5",
                isPanel
                  ? "bg-[var(--surface-elevated)] fill-[var(--surface-elevated)]"
                  : "bg-foreground fill-foreground",
              )}
            />
          ) : null}
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  );
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
