"use client";

import { Info } from "lucide-react";
import type { ReactNode } from "react";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useCanHover } from "@/hooks/use-can-hover";
import { cn } from "@/lib/utils";

const DEFAULT_TRIGGER =
  "inline-flex shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35";

const DEFAULT_PANEL =
  "w-auto max-w-[16rem] px-3 py-2 text-left text-xs leading-relaxed text-popover-foreground";

export type CaptainHelpInfotipProps = {
  ariaLabel: string;
  help: string;
  triggerClassName?: string;
  iconClassName?: string;
  contentClassName?: string;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  /**
   * Stop click/pointer from bubbling (table header sort, mobile list-card rows).
   * Does not call preventDefault — Base UI still needs the click to open.
   */
  stopPropagation?: boolean;
  /** One quiet action under the help text. */
  footer?: ReactNode;
};

/**
 * Tap/click (and hover on fine pointers) for help copy.
 * Global tooltips are disabled on touch — Popover keeps the body reachable.
 */
export function CaptainHelpInfotip({
  ariaLabel,
  help,
  triggerClassName,
  iconClassName = "size-3.5",
  contentClassName,
  side = "top",
  align = "start",
  stopPropagation = false,
  footer = null,
}: CaptainHelpInfotipProps) {
  const canHover = useCanHover();

  return (
    <Popover>
      <PopoverTrigger
        type="button"
        className={cn(DEFAULT_TRIGGER, triggerClassName)}
        aria-label={ariaLabel}
        openOnHover={canHover}
        delay={200}
        onClick={
          stopPropagation
            ? (event) => {
                event.stopPropagation();
              }
            : undefined
        }
        onPointerDown={
          stopPropagation ? (event) => event.stopPropagation() : undefined
        }
      >
        <Info className={iconClassName} aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        side={side}
        align={align}
        sideOffset={6}
        className={cn(DEFAULT_PANEL, contentClassName)}
      >
        {help}
        {footer ? <div className="mt-1.5">{footer}</div> : null}
      </PopoverContent>
    </Popover>
  );
}
