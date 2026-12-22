"use client";

import type { ReactNode } from "react";

import { CaptainInfoTip } from "@/components/captain/captain-info-tip";

export function HubOverviewStat({
  label,
  tip,
  children,
}: {
  label: string;
  tip?: { text: string; ariaLabel: string };
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 shrink-0">
      <dt className="flex h-5 items-center gap-0.5 captain-type-meta leading-none text-muted-foreground">
        <span className="leading-none">{label}</span>
        {tip ? (
          <CaptainInfoTip
            text={tip.text}
            ariaLabel={tip.ariaLabel}
            className="relative size-5 shrink-0 after:absolute after:-inset-3 sm:after:inset-0"
          />
        ) : null}
      </dt>
      <dd className="mt-0.5 font-mono text-base font-semibold leading-none tabular-nums text-foreground">
        {children}
      </dd>
    </div>
  );
}
