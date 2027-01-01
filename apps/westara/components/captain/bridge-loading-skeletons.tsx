"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const DASH_WORKLIST_IDS = ["a", "b", "c", "d", "e", "f", "g"] as const;

function LoadingRegion({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={className}
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={label}
    >
      {children}
      <p className="sr-only">{label}</p>
    </div>
  );
}

/** One card frame, as the dashboards draw their cards. */
function DashCardBone({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("bridge-dashboard-card flex flex-col gap-3", className)}>
      {children}
    </div>
  );
}

/** Phone: the Vermögen | Haushalt switch above both dashboards. */
function DashSwitchBone() {
  return <Skeleton className="h-[2.875rem] w-full rounded-full md:hidden" />;
}

/** List rows: a name, a quiet line, an amount. */
function DashRowBones({ count }: { count: number }) {
  return (
    <div className="flex flex-col">
      {DASH_WORKLIST_IDS.slice(0, count).map((id) => (
        <div
          key={id}
          className="flex items-center justify-between gap-4 border-t border-border/30 py-3 first:border-t-0"
        >
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-32 max-w-[70%]" />
            <Skeleton className="h-2.5 w-20 max-w-[50%]" />
          </div>
          <Skeleton className="h-3.5 w-16" />
        </div>
      ))}
    </div>
  );
}

/**
 * Vermögen dashboard (2026-12-21): the hero with its chart beside Konten,
 * then Allokation beside Letzte Transaktionen, in the page's own grid.
 */
export function BridgeWealthDashboardSkeleton({
  showSwitch = true,
}: {
  /** Off in a focus with one dashboard. */
  showSwitch?: boolean;
} = {}) {
  const t = useTranslations("common.loading");
  const label = t("bridge");
  return (
    <LoadingRegion label={label} className="flex min-h-dvh flex-col gap-4">
      {showSwitch ? <DashSwitchBone /> : null}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {/* Phone: the wealth chapter is open, without a card. */}
        <DashCardBone className="min-h-[22rem] max-md:border-0 max-md:bg-transparent max-md:px-0 max-md:shadow-none">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="my-2 h-7 w-44 max-w-[65%]" />
          <Skeleton className="h-3 w-44 max-w-[60%]" />
          {/* The chart: its line, not a slab. */}
          <div className="flex min-h-[8rem] flex-1 items-center">
            <Skeleton className="h-1.5 w-full rounded-full" />
          </div>
          <div className="grid grid-cols-2 gap-4 border-t border-border/30 pt-3">
            <Skeleton className="h-4 w-28 justify-self-center" />
            <Skeleton className="h-4 w-28 justify-self-center" />
          </div>
        </DashCardBone>
        <DashCardBone>
          <Skeleton className="h-3.5 w-16" />
          <Skeleton className="h-1.5 w-full rounded-full" />
          <DashRowBones count={4} />
          <Skeleton className="mt-auto h-3.5 w-full" />
        </DashCardBone>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <DashCardBone>
          <Skeleton className="h-3.5 w-24" />
          <div className="flex items-center gap-6">
            <Skeleton className="captain-skeleton-ring size-36 shrink-0" />
            <div className="flex-1 space-y-3">
              {DASH_WORKLIST_IDS.slice(0, 4).map((id) => (
                <Skeleton key={id} className="h-3.5 w-full" />
              ))}
            </div>
          </div>
        </DashCardBone>
        <DashCardBone>
          <Skeleton className="h-3.5 w-36" />
          <DashRowBones count={4} />
        </DashCardBone>
      </div>
    </LoadingRegion>
  );
}

/** List rows that fade out: how long the list is, nobody knows yet. */
function DashFadingRowBones() {
  return (
    <div className="flex flex-col">
      {["opacity-100", "opacity-75", "opacity-50"].map((opacity) => (
        <div
          key={opacity}
          className={cn(
            "flex h-[3.25rem] items-center justify-between gap-4 border-t border-border/30 first:border-t-0",
            opacity,
          )}
        >
          <Skeleton className="h-3 w-28 max-w-[60%]" />
          <Skeleton className="h-3 w-14" />
        </div>
      ))}
    </div>
  );
}

/**
 * Haushalt dashboard: the month, the answer card (Saldo and its bar beside
 * the plan gauge), then Kategorien beside „Monat im Blick“. Only the first
 * screen is drawn (2026-12-25): the chart, Sparziele and bookings below
 * depend on the captain, and drawing them all made a long, restless page.
 * As tall as the screen, so the scrollbar is there before the page is.
 */
export function BridgeHouseholdDashboardSkeleton({
  showSwitch = true,
}: {
  /** Off in a focus with one dashboard. */
  showSwitch?: boolean;
} = {}) {
  const t = useTranslations("common.loading");
  const label = t("bridge");
  return (
    <LoadingRegion label={label} className="flex min-h-dvh flex-col gap-4">
      {showSwitch ? <DashSwitchBone /> : null}
      <div className="flex h-9 items-center justify-between gap-4">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-7 w-32 rounded-full" />
      </div>
      <DashCardBone className="md:grid md:min-h-[12.5rem] md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] md:items-center md:gap-8">
        <div className="flex flex-col gap-3.5">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="my-1 h-7 w-44 max-w-[65%]" />
          <Skeleton className="mt-2 h-1.5 w-full max-w-[26rem] rounded-full" />
        </div>
        <div className="mt-4 flex items-center gap-5 md:mt-0">
          <div className="h-[4.5rem] w-36 min-w-0 shrink rounded-t-full border-[0.625rem] border-b-0 border-[var(--captain-skeleton)]" />
          <Skeleton className="h-3 w-24" />
        </div>
      </DashCardBone>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <DashCardBone>
          <Skeleton className="h-3.5 w-24" />
          <DashFadingRowBones />
        </DashCardBone>
        <DashCardBone className="max-lg:hidden">
          <Skeleton className="h-3.5 w-28" />
          <DashFadingRowBones />
        </DashCardBone>
      </div>
    </LoadingRegion>
  );
}
