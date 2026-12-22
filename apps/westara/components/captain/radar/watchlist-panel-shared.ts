import type { RadarXaiConnectionStatus } from "@/lib/captain/ai/stock-intelligence-status-shared";
import type { WatchlistRow } from "@/lib/captain/radar/watchlist-shared";
import { cn } from "@/lib/utils";

export type WatchlistPanelProps = {
  initialRows: WatchlistRow[];
  captainName: string;
  xaiStatus: RadarXaiConnectionStatus;
};

export function formatScannedRelative(iso: string, locale: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

export function chipClass(active: boolean, tone: "filter" | "sort" = "filter") {
  return cn(
    "captain-premium-chip captain-filter-chip captain-focus-ring shrink-0 rounded-full border font-medium transition-[background-color,border-color,color,opacity] duration-150",
    !active && [
      "!border-transparent",
      "!bg-transparent",
      "text-foreground/70",
      "hover:text-foreground",
    ],
    active &&
      tone === "filter" && [
        "!border-[color-mix(in_srgb,var(--captain-gold)_28%,var(--border))]",
        "!bg-[color-mix(in_srgb,var(--captain-gold)_5%,var(--background))]",
        "shadow-[0_0_0_1px_color-mix(in_srgb,var(--captain-gold)_12%,transparent)]",
        "text-foreground",
      ],
    active &&
      tone === "sort" && [
        "!border-border/60",
        "!bg-muted/80",
        "text-foreground",
        "ring-1 ring-border/50",
      ],
  );
}
