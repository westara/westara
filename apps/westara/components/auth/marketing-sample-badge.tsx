import { cn } from "@/lib/utils";

type MarketingSampleBadgeProps = {
  label: string;
  /** Longer description for title + screen readers. */
  ariaLabel: string;
  className?: string;
  /** Quiet gold tint so it reads as “demo”, not a status chip. */
  tone?: "muted" | "gold";
};

/**
 * Quiet “Sample / Beispiel” pill for marketing / conversion demo numbers.
 * Not a live-data status — always illustrative.
 */
export function MarketingSampleBadge({
  label,
  ariaLabel,
  className,
  tone = "gold",
}: MarketingSampleBadgeProps) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-[0.14em]",
        tone === "gold"
          ? "border border-[var(--captain-gold)]/28 bg-[var(--captain-gold)]/10 text-[var(--captain-gold-dim)]"
          : "border border-border/60 bg-muted/35 text-muted-foreground",
        className,
      )}
      title={ariaLabel}
    >
      <span className="sr-only">{ariaLabel}. </span>
      {label}
    </span>
  );
}
