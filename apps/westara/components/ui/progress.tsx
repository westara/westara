"use client";

import type { ComponentPropsWithoutRef } from "react";

import { cn } from "@/lib/utils";

type ProgressProps = ComponentPropsWithoutRef<"div"> & {
  value?: number | null;
  max?: number;
  indeterminate?: boolean;
  indicatorClassName?: string;
  indicatorProps?: ComponentPropsWithoutRef<"div">;
};

function Progress({
  className,
  indicatorClassName,
  indicatorProps,
  indeterminate = false,
  value = 0,
  max = 100,
  ...props
}: ProgressProps) {
  const safeMax = max > 0 ? max : 100;
  const safeValue = Math.min(safeMax, Math.max(0, value ?? 0));
  const pct = Math.round((safeValue / safeMax) * 100);

  return (
    <div
      data-slot="progress"
      role="progressbar"
      aria-valuemin={indeterminate ? undefined : 0}
      aria-valuemax={indeterminate ? undefined : safeMax}
      {...(indeterminate ? {} : { "aria-valuenow": safeValue })}
      aria-busy={indeterminate || undefined}
      className={cn("relative w-full overflow-hidden rounded-full", className)}
      {...props}
    >
      <div
        data-slot="progress-indicator"
        className={cn(
          "h-full flex-1 rounded-full",
          indeterminate
            ? "w-1/3 animate-pulse motion-reduce:animate-none"
            : "w-full transition-[transform] duration-500 ease-out motion-reduce:transition-none",
          indicatorClassName,
        )}
        style={
          indeterminate
            ? undefined
            : { transform: `translateX(-${100 - pct}%)` }
        }
        {...indicatorProps}
      />
    </div>
  );
}

export { Progress };
