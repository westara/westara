import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type CaptainBetaBadgeProps = {
  /** Accessible short label (already localized). */
  label: string;
  className?: string;
};

/**
 * Quiet “Beta” chip for features that are live but best-effort support.
 * Gold outline — matches sidebar brand badge, scarce chrome.
 */
export function CaptainBetaBadge({ label, className }: CaptainBetaBadgeProps) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "h-5 shrink-0 rounded-full border-[var(--captain-gold)]/25 bg-[var(--captain-gold)]/8 px-2 text-[11px] font-semibold tracking-wide text-[var(--captain-gold)] uppercase sm:text-[10px]",
        className,
      )}
    >
      {label}
    </Badge>
  );
}
