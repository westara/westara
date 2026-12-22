"use client";

import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/ui/skeleton";

/**
 * /cash loading shape. Same columns as the loaded page: wallet face,
 * Einstellungen paper card, then a short Verlauf of day cards.
 */
export function CashPageSkeleton() {
  const t = useTranslations("common.loading");
  const label = t("page");

  return (
    <div
      className="grid min-w-0 gap-6 lg:grid-cols-2"
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={label}
    >
      <div className="flex min-w-0 flex-col gap-4">
        <div className="relative w-full pt-10 lg:w-4/5" aria-hidden>
          <div className="flex h-36 flex-col justify-center gap-3 rounded-2xl border border-border/70 px-5">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-8 w-40 max-w-[70%]" />
          </div>
        </div>
        <section className="cash-settings" aria-hidden>
          <div className="cash-page-kicker">
            <Skeleton className="h-4 w-28" />
          </div>
          <div className="cash-surface">
            <CashSettingsRowSkeleton control="menu" />
            <CashSettingsRowSkeleton control="switch" />
          </div>
        </section>
      </div>
      <section className="flex min-w-0 flex-col gap-3" aria-hidden>
        <div className="cash-page-kicker">
          <Skeleton className="h-4 w-24" />
        </div>
        <div className="cash-tape">
          <CashTapeDaySkeleton rowIds={["a", "b"]} />
          <CashTapeDaySkeleton rowIds={["c"]} />
        </div>
      </section>
    </div>
  );
}

function CashSettingsRowSkeleton({ control }: { control: "menu" | "switch" }) {
  return (
    <div className="cash-settings-row">
      <div className="cash-settings-copy">
        <Skeleton className="h-4 w-36 max-w-[70%]" />
        <Skeleton className="h-3 w-full max-w-md" />
        <Skeleton className="h-3 w-4/5 max-w-sm" />
      </div>
      <Skeleton
        className={
          control === "switch"
            ? "h-7 w-12 shrink-0 rounded-full"
            : "h-11 w-28 shrink-0 rounded-[0.65rem] md:h-10"
        }
      />
    </div>
  );
}

function CashTapeDaySkeleton({ rowIds }: { rowIds: readonly string[] }) {
  return (
    <section className="cash-tape__day">
      <header className="cash-tape__day-head">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-4 w-20" />
      </header>
      <ul className="cash-surface cash-tape__rows">
        {rowIds.map((id) => (
          <li key={id} className="cash-tape__row">
            <Skeleton className="size-9 rounded-full" />
            <div className="min-w-0">
              <Skeleton className="h-4 w-32 max-w-full" />
            </div>
            <div className="cash-tape__figures">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-3.5 w-[4.5rem]" />
            </div>
            <span className="cash-tape__chevron" />
          </li>
        ))}
      </ul>
    </section>
  );
}
