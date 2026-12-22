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
export function BridgeWealthDashboardSkeleton() {
  const t = useTranslations("common.loading");
  const label = t("bridge");
  return (
    <LoadingRegion label={label} className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <DashCardBone className="min-h-[22rem]">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-11 w-64 max-w-[80%]" />
          <Skeleton className="h-3 w-44 max-w-[60%]" />
          <Skeleton className="min-h-[8rem] w-full flex-1 rounded-lg" />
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
            <Skeleton className="size-36 shrink-0 rounded-full" />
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

/**
 * Haushalt dashboard, mockup E (2026-12-21): month row, the answer card
 * (Saldo, two flow bars | plan gauge), Kategorien beside „Monat im Blick“,
 * the Saldo chart beside Sparziele (ring rows), bookings beside the
 * Portemonnaie.
 */
export function BridgeHouseholdDashboardSkeleton() {
  const t = useTranslations("common.loading");
  const label = t("bridge");
  return (
    <LoadingRegion label={label} className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-9 w-48 rounded-full" />
      </div>
      <DashCardBone className="md:grid md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] md:items-center md:gap-8">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-3 w-40" />
          <Skeleton className="h-11 w-64 max-w-[80%]" />
          <Skeleton className="h-3 w-72 max-w-[90%]" />
          <div className="mt-2 flex max-w-[34rem] flex-col gap-3">
            <Skeleton className="h-2 w-full rounded-full" />
            <Skeleton className="h-2 w-4/5 rounded-full" />
          </div>
        </div>
        <div className="mt-4 flex items-center gap-5 md:mt-0">
          <Skeleton className="h-[5.5rem] w-44 shrink-0 rounded-t-full" />
          <div className="flex flex-1 flex-col gap-2.5">
            <Skeleton className="h-3 w-32" />
            <Skeleton className="h-4 w-40 max-w-full" />
            <Skeleton className="h-5 w-28 rounded-full" />
          </div>
        </div>
      </DashCardBone>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <DashCardBone>
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-11 w-full rounded-xl" />
          {DASH_WORKLIST_IDS.slice(0, 5).map((id) => (
            <div
              key={id}
              className="flex items-center justify-between gap-4 border-t border-border/30 py-3"
            >
              <Skeleton className="h-3.5 w-32" />
              <div className="flex items-center gap-6">
                <Skeleton className="h-3.5 w-16" />
                <Skeleton className="h-3.5 w-16 max-sm:hidden" />
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
            </div>
          ))}
        </DashCardBone>
        <DashCardBone>
          <Skeleton className="h-3.5 w-28" />
          {DASH_WORKLIST_IDS.slice(0, 4).map((id) => (
            <div
              key={id}
              className="space-y-1.5 border-t border-border/30 pt-3 first-of-type:border-t-0"
            >
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-5 w-28" />
            </div>
          ))}
        </DashCardBone>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <DashCardBone>
          <Skeleton className="h-3.5 w-16" />
          <div className="flex min-h-[11rem] flex-1 items-start gap-6 px-2">
            {["h-2/3", "h-1/2", "h-3/4", "h-1/3", "h-3/5", "h-4/5"].map(
              (height) => (
                <Skeleton
                  key={height}
                  className={cn("w-4 flex-1 rounded-md", height)}
                />
              ),
            )}
          </div>
        </DashCardBone>
        <DashCardBone>
          <Skeleton className="h-3.5 w-20" />
          {DASH_WORKLIST_IDS.slice(0, 3).map((id) => (
            <div key={id} className="flex items-center gap-3.5 py-1">
              <Skeleton className="size-16 shrink-0 rounded-full" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-2.5 w-36 max-w-full" />
                <Skeleton className="h-4 w-20 rounded-full" />
              </div>
            </div>
          ))}
        </DashCardBone>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <DashCardBone>
          <Skeleton className="h-3.5 w-32" />
          <DashRowBones count={5} />
        </DashCardBone>
        <DashCardBone>
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="h-14 w-32 rounded-xl" />
        </DashCardBone>
      </div>
    </LoadingRegion>
  );
}
