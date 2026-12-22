import { Skeleton } from "@/components/ui/skeleton";

/**
 * Sync route-level skeleton for `/ops/*` navigations.
 * Mirrors page header + content chrome so RSC handoff does not flash blank.
 */
export function OpsPageSkeleton() {
  return (
    <div
      className="space-y-5"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="sr-only">Loading Ops…</span>
      <div className="mb-5 space-y-2 border-b border-[var(--ops-border)] pb-4 sm:mb-6 sm:pb-5">
        <Skeleton className="h-3 w-16 bg-[var(--ops-hover)]" />
        <Skeleton className="h-7 w-40 max-w-full bg-[var(--ops-hover)]" />
        <Skeleton className="h-4 w-72 max-w-full bg-[var(--ops-hover)]" />
      </div>
      <Skeleton className="h-24 w-full rounded-xl bg-[var(--ops-hover)]" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-36 rounded-lg bg-[var(--ops-hover)]" />
        <Skeleton className="h-36 rounded-lg bg-[var(--ops-hover)]" />
      </div>
      <Skeleton className="h-48 w-full rounded-lg bg-[var(--ops-hover)]" />
    </div>
  );
}
