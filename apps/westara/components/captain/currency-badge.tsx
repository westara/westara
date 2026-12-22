import { cn } from "@/lib/utils";

/** Shared BTC asset-class colour. Text uses the cream-safe token, which flips in dark mode. */
export const BTC_CURRENCY_BADGE_CLASS =
  "bg-[color-mix(in_srgb,var(--captain-btc)_15%,transparent)] text-[var(--captain-btc-text)]";

const CURRENCY_STYLES: Record<string, string> = {
  EUR: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  USD: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  CAD: "bg-red-500/15 text-red-700 dark:text-red-300",
  GBP: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  CHF: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  BTC: BTC_CURRENCY_BADGE_CLASS,
};

type CurrencyBadgeProps = {
  currency: string;
  className?: string;
};

export function CurrencyBadge({ currency, className }: CurrencyBadgeProps) {
  const code = currency.trim().toUpperCase() || "—";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded px-1.5 py-0.5 text-xs font-semibold tracking-wide",
        CURRENCY_STYLES[code] ?? "bg-muted text-muted-foreground",
        className,
      )}
    >
      {code}
    </span>
  );
}
