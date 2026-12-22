"use client";

import { CaptainHelpInfotip } from "@/components/captain/captain-help-infotip";
import { cn } from "@/lib/utils";

type CaptainInfoTipProps = {
  text: string;
  ariaLabel: string;
  className?: string;
};

/**
 * Whisper ⓘ for profile, badges, page shells — Popover so touch can open help.
 */
export function CaptainInfoTip({
  text,
  ariaLabel,
  className,
}: CaptainInfoTipProps) {
  return (
    <CaptainHelpInfotip
      help={text}
      ariaLabel={ariaLabel}
      side="bottom"
      iconClassName="size-3"
      contentClassName="max-w-xs"
      triggerClassName={cn(
        "size-5 rounded-md text-muted-foreground/80 hover:bg-muted/40 hover:text-muted-foreground",
        "focus-visible:ring-[var(--captain-gold)]/40",
        className,
      )}
    />
  );
}
