"use client";

import { Loader2, MoreVertical } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * Borderless 32px vertical overflow trigger.
 * Same muted grey as the Übersicht header menu, with a soft hover wash.
 * Use as `render` on DropdownMenuTrigger / PopoverTrigger so the menu
 * owns keyboard focus. Do not put a border back on this control.
 */
export const CAPTAIN_GHOST_OVERFLOW_CLASS =
  "captain-ghost-overflow relative inline-flex size-8 shrink-0 items-center justify-center self-center rounded-md border-0 bg-transparent p-0 text-muted-foreground shadow-none transition-colors duration-captain-whisper ease-captain-calm hover:bg-muted/50 hover:text-foreground aria-expanded:bg-muted/50 aria-expanded:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40 disabled:opacity-60 motion-reduce:transition-none";

export function CaptainGhostOverflowButton({
  busy = false,
  className,
  children,
  type = "button",
  ...props
}: ComponentProps<"button"> & { busy?: boolean }) {
  return (
    <button
      type={type}
      {...props}
      className={cn(CAPTAIN_GHOST_OVERFLOW_CLASS, className)}
    >
      {busy ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <MoreVertical className="size-4" aria-hidden />
      )}
      {children}
    </button>
  );
}
