"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

export type BankAisHolenLine = {
  id: string;
  label: string;
  phase: "waiting" | "syncing" | "done" | "failed";
};

export function BankAisHolenProgress({
  title,
  body,
  lines,
  labelFor,
  elapsedLabel,
}: {
  title: string;
  body: string;
  lines: readonly BankAisHolenLine[];
  labelFor: (phase: BankAisHolenLine["phase"]) => string;
  /** Shown once a fetch has been running for at least a minute. */
  elapsedLabel?: (minutes: number) => string;
}) {
  const syncing = lines.some((line) => line.phase === "syncing");
  const [elapsedMin, setElapsedMin] = useState(0);

  useEffect(() => {
    if (!syncing) return;
    const started = Date.now();
    const tick = () => {
      setElapsedMin(Math.floor((Date.now() - started) / 60_000));
    };
    const id = window.setInterval(tick, 15_000);
    return () => window.clearInterval(id);
  }, [syncing]);

  if (lines.length === 0) return null;
  return (
    <div
      className="space-y-2 rounded-lg border border-border/70 px-3 py-3"
      data-testid="bank-ais-holen-progress"
    >
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="captain-type-meta text-pretty text-muted-foreground">
        {body}
      </p>
      {syncing && elapsedMin >= 1 && elapsedLabel ? (
        <p className="captain-type-meta text-foreground">
          {elapsedLabel(elapsedMin)}
        </p>
      ) : null}
      <ul className="space-y-1.5" aria-live="polite">
        {lines.map((line) => (
          <li
            key={line.id}
            className="flex items-center justify-between gap-3"
            data-testid="bank-ais-holen-line"
            data-phase={line.phase}
          >
            <span className="flex min-w-0 items-center gap-2">
              {line.phase === "syncing" ? (
                <Loader2
                  className="size-3.5 shrink-0 animate-spin text-foreground motion-reduce:animate-none"
                  aria-hidden
                />
              ) : null}
              <span className="min-w-0 truncate text-sm text-foreground">
                {line.label}
              </span>
            </span>
            <span
              className={cn(
                "captain-type-meta shrink-0",
                line.phase === "failed"
                  ? "text-destructive"
                  : line.phase === "syncing"
                    ? "text-foreground"
                    : "text-muted-foreground",
              )}
            >
              {labelFor(line.phase)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
