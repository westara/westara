"use client";

import { Radio } from "lucide-react";

import { cn } from "@/lib/utils";

type LiveBadgeProps = {
  status?: "live" | "pending" | "offline";
  label?: string;
  className?: string;
  pulse?: boolean;
};

const STATUS_STYLES = {
  live: "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  pending:
    "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  offline: "border-border/80 bg-muted/30 text-muted-foreground",
} as const;

export function LiveBadge({
  status = "live",
  label,
  className,
  pulse = true,
}: LiveBadgeProps) {
  const resolvedLabel =
    label ??
    (status === "live"
      ? "Live market"
      : status === "pending"
        ? "Feed pending"
        : "Offline");

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium uppercase tracking-wide sm:text-xs",
        STATUS_STYLES[status],
        className,
      )}
    >
      <span className="relative flex size-2 shrink-0" aria-hidden>
        {pulse && status === "live" ? (
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500/60 opacity-75" />
        ) : null}
        <Radio
          className={cn(
            "relative size-2",
            status === "live" && "fill-emerald-500 text-emerald-500",
            status === "pending" && "fill-amber-500 text-amber-500",
          )}
        />
      </span>
      {resolvedLabel}
    </span>
  );
}
