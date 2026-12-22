import { Skeleton } from "@/components/ui/skeleton";

/** Shared Suspense / route skeleton for `/ops/login` and `/ops/mfa`. */
export function OpsAuthFallback() {
  return (
    <div className="ops-surface ops-flow-shell flex min-h-dvh flex-col bg-[var(--ops-bg)]">
      <div className="flex flex-1 items-center justify-center px-4 pb-8 sm:px-6">
        <div
          className="w-full max-w-md space-y-4 rounded-xl border border-[var(--ops-border)] bg-[var(--ops-panel)] p-6 shadow-[var(--shadow-soft)]"
          role="status"
          aria-live="polite"
        >
          <span className="sr-only">Loading</span>
          <Skeleton className="h-5 w-28 bg-[var(--ops-hover)]" />
          <Skeleton className="h-4 w-3/4 bg-[var(--ops-hover)]" />
          <Skeleton className="mt-2 h-11 w-full bg-[var(--ops-hover)]" />
          <Skeleton className="h-11 w-full bg-[var(--ops-hover)]" />
          <Skeleton className="mx-auto h-4 w-24 bg-[var(--ops-hover)]" />
        </div>
      </div>
    </div>
  );
}
