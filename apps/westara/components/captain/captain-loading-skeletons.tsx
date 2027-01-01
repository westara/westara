"use client";

import { useTranslations } from "next-intl";
import type { CSSProperties, ReactNode } from "react";
import { BridgeSkeletonCrane } from "@/components/captain/bridge/bridge-skeleton-crane";
import { Skeleton } from "@/components/ui/skeleton";
import { CALCULATORS_NAV_TAB_IDS } from "@/lib/captain/calculators/calculators-nav-shared";
import { REPORTS_NAV_TABS } from "@/lib/captain/reports/reports-nav-shared";
import { cn } from "@/lib/utils";

export {
  BridgeHouseholdDashboardSkeleton,
  BridgeWealthDashboardSkeleton,
} from "@/components/captain/bridge-loading-skeletons";

const WORKLIST_IDS = ["a", "b", "c", "d", "e", "f", "g"] as const;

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

/** Label + figure. Same job as a KpiCard, without a solid gray brick. */
function KpiBone({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "flex min-h-[4.75rem] flex-col justify-center gap-2 rounded-xl border border-card-line/40 px-3 py-3",
        className,
      )}
    >
      <Skeleton className="h-3 w-16 max-w-full" aria-hidden />
      <Skeleton className="h-6 w-24 max-w-full" aria-hidden />
    </div>
  );
}

/** Mark, name, whisper, amount — phone tiles and desktop rows. */
function WorklistSkeleton({
  mobileCount = 4,
  desktopRows = 6,
}: {
  mobileCount?: number;
  desktopRows?: number;
}) {
  return (
    <>
      <div className="captain-mobile-only fleet-mobile-tile-list">
        {WORKLIST_IDS.slice(0, mobileCount).map((id) => (
          <div
            key={id}
            className="fleet-mobile-row flex items-center gap-3 px-3 py-3"
          >
            <Skeleton className="size-9 shrink-0 rounded-[0.55rem]" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-4 w-32 max-w-[75%]" />
              <Skeleton className="h-3 w-20 max-w-[50%]" />
            </div>
            <Skeleton className="h-4 w-16 shrink-0" />
          </div>
        ))}
      </div>
      <div className="captain-desktop-only overflow-hidden rounded-xl border border-card-line/40">
        <div className="flex items-center gap-6 border-b border-border/40 px-4 py-3">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="ml-auto h-3 w-16" />
          <Skeleton className="h-3 w-14" />
        </div>
        {WORKLIST_IDS.slice(0, desktopRows).map((id) => (
          <div
            key={id}
            className="flex items-center gap-3 border-b border-border/30 px-4 py-3 last:border-b-0"
          >
            <Skeleton className="size-8 shrink-0 rounded-[0.55rem]" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-36 max-w-[70%]" />
              <Skeleton className="h-2.5 w-24 max-w-[45%]" />
            </div>
            <Skeleton className="h-3.5 w-16 shrink-0" />
            <Skeleton className="h-3.5 w-12 shrink-0" />
          </div>
        ))}
      </div>
    </>
  );
}

function FilterRowSkeleton() {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Skeleton className="h-10 min-w-[10rem] flex-1 rounded-md" />
      <Skeleton className="h-10 w-24 rounded-md" />
      <Skeleton className="size-10 rounded-md" />
    </div>
  );
}

/**
 * Route loading chrome — same band as CaptainPageShell (eyebrow, H1, icon wells).
 * Sync. Children carry the page-shaped body and the status label.
 */
export function CaptainPageLoadingShell({
  wide = true,
  compact = true,
  wealth = false,
  actionCount = 1,
  actionShape = "icons",
  showDescription = false,
  showScope = false,
  showSubline = false,
  greeting = false,
  phoneLabel = true,
  className,
  children,
}: {
  wide?: boolean;
  compact?: boolean;
  /**
   * Übersicht dashboards (2026-12-21): the small gold label, then the big
   * greeting, as the page draws it.
   */
  greeting?: boolean;
  /** Off where the phone switch names the dashboard instead of the label. */
  phoneLabel?: boolean;
  /** Übersicht wealth chapter: greeting on every width; actions stay desktop. */
  wealth?: boolean;
  actionCount?: number;
  /** `booking` — add control plus the overflow well (Actuals, Sachwerte). */
  actionShape?: "icons" | "booking";
  showDescription?: boolean;
  /** Period line under the H1 (Actuals). */
  showScope?: boolean;
  /** Product sentence on the header's second row (Sachwerte). */
  showSubline?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const phoneHidden = wealth ? "max-md:hidden" : undefined;

  return (
    <div
      className={cn(
        "captain-page fleet-atmosphere",
        !wide && "captain-page-constrained",
        wealth && "bridge-page-shell--wealth",
        className,
      )}
    >
      <header
        className={cn(
          "captain-page-header",
          wealth ? "captain-page-header--eyebrow" : "captain-page-header--band",
          compact && "captain-page-header--compact",
        )}
      >
        <div
          className={cn(
            "captain-page-header__row",
            showSubline && "captain-page-header__row--subline",
          )}
        >
          <div className="captain-page-header__titles min-w-0 flex-1">
            {greeting ? (
              <div className="space-y-2.5">
                <Skeleton
                  className={cn("h-2.5 w-20", !phoneLabel && "max-md:hidden")}
                  aria-hidden
                />
                {/* Slimmer than the greeting, in a line of its height. */}
                <div
                  className={cn(
                    "flex h-8 items-center md:h-[2.35rem]",
                    // Alone in the row, the menu button sets the height.
                    !phoneLabel && "max-md:h-11",
                  )}
                >
                  <Skeleton
                    className="h-5 w-56 max-w-[65%] md:h-6"
                    aria-hidden
                  />
                </div>
              </div>
            ) : null}
            <div
              className={cn(
                (wealth || showDescription) && "space-y-2",
                greeting && "hidden",
              )}
            >
              <Skeleton className="h-8 w-48 max-w-[70%]" aria-hidden />
              {showScope ? (
                <Skeleton className="mt-1 h-4 w-36 max-w-[55%]" aria-hidden />
              ) : null}
              {wealth || showDescription ? (
                <Skeleton className="h-3.5 w-64 max-w-[80%]" aria-hidden />
              ) : null}
            </div>
          </div>
          {actionCount > 0 ? (
            <div
              className={cn(
                "captain-page-header__actions flex gap-2",
                phoneHidden,
              )}
            >
              {actionShape === "booking" ? (
                <>
                  <Skeleton
                    className="h-11 w-11 rounded-full sm:h-10 sm:w-36"
                    aria-hidden
                  />
                  <Skeleton className="size-8 rounded-md" aria-hidden />
                </>
              ) : (
                WORKLIST_IDS.slice(0, actionCount).map((id) => (
                  <Skeleton
                    key={id}
                    className="size-9 rounded-md"
                    aria-hidden
                  />
                ))
              )}
            </div>
          ) : null}
          {showSubline ? (
            <Skeleton
              className="captain-page-header__subline h-4 w-72 max-w-full"
              aria-hidden
            />
          ) : null}
        </div>
      </header>
      <div className="captain-page-body space-y-3 md:space-y-4">{children}</div>
    </div>
  );
}

/** Title-only header pulse — no decorative icon tile (UI_GUIDELINES). */
export function CaptainPageHeaderSkeleton({
  compact = false,
}: {
  compact?: boolean;
}) {
  const t = useTranslations("common.loading");
  const label = t("page");
  return (
    <div
      className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={label}
    >
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-8 w-40 max-w-[55%]" />
        {!compact ? <Skeleton className="h-4 w-full max-w-md" /> : null}
      </div>
      <div className="flex shrink-0 gap-2">
        <Skeleton className="h-9 w-28 rounded-md" />
        <Skeleton className="size-9 rounded-md" />
      </div>
      <p className="sr-only">{label}</p>
    </div>
  );
}

export function FleetContentSkeleton() {
  const t = useTranslations("common.loading");
  const label = t("fleet");
  return (
    <LoadingRegion label={label} className="fleet-page-calm space-y-3">
      <div className="captain-answer-hero" aria-hidden>
        <div className="captain-answer-hero__card">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-2 h-9 w-40 max-w-full md:h-11 md:w-48" />
          <Skeleton className="mt-2 h-3 w-56 max-w-full" />
        </div>
      </div>
      <FilterRowSkeleton />
      <WorklistSkeleton />
    </LoadingRegion>
  );
}

/** Included total, asset count, then the inventory rows. */
function IlliquidContentSkeleton() {
  const t = useTranslations("common.loading");
  const label = t("page");
  return (
    <LoadingRegion label={label} className="accounts-page-calm">
      <div className="accounts-chapter">
        <section className="fleet-kpi-strip" aria-hidden>
          <div className="captain-kpi-card accounts-kpi overflow-hidden border-card-line/60 px-4 py-3 sm:px-6 sm:py-4">
            <div className="grid min-w-0 grid-cols-2 items-start gap-x-3">
              <div className="flex min-w-0 flex-col gap-2">
                <Skeleton className="h-3 w-28" />
                <Skeleton className="h-7 w-36 max-w-full" />
                <Skeleton className="h-3.5 w-40 max-w-full" />
              </div>
              <div className="flex min-w-0 flex-col items-end gap-2">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-5 w-8" />
              </div>
            </div>
          </div>
        </section>
        <div className="accounts-toolbar-table-stack" aria-hidden>
          <ul className="accounts-mobile-list md:hidden">
            {(["a", "b", "c", "d", "e"] as const).map((id) => (
              <li key={id}>
                <div className="accounts-mobile-row">
                  <div className="grid min-h-[4.5rem] grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2.5 py-3.5">
                    <Skeleton className="row-span-2 size-9 self-center rounded-[0.55rem]" />
                    <Skeleton className="h-4 w-32 max-w-full" />
                    <Skeleton className="h-4 w-16" />
                    <Skeleton className="col-span-2 col-start-2 mt-1 h-3.5 w-40 max-w-full" />
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="captain-desktop-only fleet-table-shell fleet-table-shell--calm overflow-hidden">
            <div className="flex items-center gap-6 border-b border-border/40 px-4 py-3">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-3 w-20" />
              <Skeleton className="ml-auto h-3 w-16" />
              <Skeleton className="h-3 w-16" />
            </div>
            {(["a", "b", "c", "d", "e", "f"] as const).map((id) => (
              <div
                key={id}
                className="flex items-center gap-3 border-b border-border/30 px-4 py-3 last:border-b-0"
              >
                <Skeleton className="size-8 shrink-0 rounded-[0.55rem]" />
                <Skeleton className="h-3.5 w-36 max-w-[30%]" />
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-3 w-10" />
                <Skeleton className="ml-auto h-3.5 w-16" />
                <Skeleton className="h-3 w-16" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </LoadingRegion>
  );
}

/** Konten: net-worth strip, then cards or table. Sachwerte: included total, then rows. */
export function AccountsContentSkeleton({
  variant = "registry",
}: {
  variant?: "registry" | "illiquid";
} = {}) {
  const t = useTranslations("common.loading");
  if (variant === "illiquid") return <IlliquidContentSkeleton />;
  const label = t("accounts");
  return (
    <LoadingRegion label={label} className="accounts-page-calm space-y-3">
      <section className="accounts-nw-band" aria-hidden>
        <div className="accounts-nw-band__mobile">
          <Skeleton className="captain-skeleton-ring size-10" />
          <div className="accounts-nw-band__mobile-copy">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-5 w-28" />
          </div>
        </div>
        <div className="accounts-nw-band__desktop">
          <Skeleton className="captain-skeleton-ring size-[7.25rem]" />
          <div className="accounts-nw-band__total-block">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-8 w-40 max-w-full" />
            <Skeleton className="h-3 w-32 max-w-full" />
          </div>
          <div className="flex min-w-0 flex-col gap-2.5">
            {(["a", "b", "c"] as const).map((id) => (
              <div key={id} className="flex items-center gap-3">
                <Skeleton className="size-2 shrink-0 rounded-full" />
                <Skeleton className="h-3 w-16" />
                <Skeleton className="ml-auto h-3 w-14" />
                <Skeleton className="h-3 w-8" />
              </div>
            ))}
          </div>
        </div>
      </section>
      <WorklistSkeleton mobileCount={5} desktopRows={7} />
    </LoadingRegion>
  );
}

export function RadarContentSkeleton() {
  const t = useTranslations("common.loading");
  const label = t("radar");
  return (
    <LoadingRegion label={label} className="radar-page-calm space-y-3">
      <Skeleton className="h-11 w-full rounded-xl" />
      <Skeleton className="h-3.5 w-48 max-w-full" />
      <WorklistSkeleton mobileCount={5} desktopRows={6} />
    </LoadingRegion>
  );
}

function ReportsTabRailSkeleton() {
  return (
    <div
      className="reports-tabs"
      style={
        {
          "--reports-tab-count": REPORTS_NAV_TABS.length,
        } as CSSProperties
      }
      aria-hidden
    >
      {REPORTS_NAV_TABS.map(({ id }) => (
        <div
          key={id}
          className="reports-tab flex items-center justify-center py-2"
        >
          <Skeleton className="h-4 w-16 max-w-full" />
        </div>
      ))}
    </div>
  );
}

/** Berichte overview: tab rail, then two grouped report lists. */
export function ReportsOverviewSkeleton() {
  const t = useTranslations("common.loading");
  return (
    <LoadingRegion label={t("reports")} className="reports-page-calm space-y-6">
      <ReportsTabRailSkeleton />
      {(["household", "portfolio"] as const).map((id) => (
        <div key={id} className="space-y-3">
          <Skeleton className="h-4 w-32" />
          <div className="divide-y divide-border/50 overflow-hidden rounded-[var(--captain-product-card-radius)] border border-[var(--captain-product-card-border)] bg-[var(--captain-product-card-bg)] shadow-[var(--captain-product-card-shadow)]">
            {(["a", "b", "c", "d", "e"] as const).map((row) => (
              <div
                key={row}
                className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5"
              >
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3.5 w-64" />
                </div>
                <Skeleton className="h-9 w-20 shrink-0 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </LoadingRegion>
  );
}

/** Berichte: tab rail, chart, KPI strip, then the table. */
export function ReportsContentSkeleton() {
  const t = useTranslations("common.loading");
  const label = t("reports");
  return (
    <LoadingRegion label={label} className="reports-page-calm space-y-3">
      <ReportsTabRailSkeleton />
      <Skeleton className="h-48 w-full rounded-xl sm:h-56" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(["a", "b", "c", "d"] as const).map((id) => (
          <KpiBone key={id} />
        ))}
      </div>
      <WorklistSkeleton mobileCount={4} desktopRows={5} />
    </LoadingRegion>
  );
}

/** Rechner: tab rail, then inputs beside results. */
export function CalculatorsContentSkeleton() {
  const t = useTranslations("common.loading");
  return (
    <LoadingRegion label={t("page")} className="reports-page-calm space-y-3">
      <div
        className="reports-tabs"
        style={
          {
            "--reports-tab-count": CALCULATORS_NAV_TAB_IDS.length,
          } as CSSProperties
        }
        aria-hidden
      >
        {CALCULATORS_NAV_TAB_IDS.map((id) => (
          <div
            key={id}
            className="reports-tab flex items-center justify-center py-2"
          >
            <Skeleton className="h-4 w-16 max-w-full" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-96 w-full rounded-xl" />
        <div className="grid grid-cols-2 content-start gap-3">
          {(["a", "b", "c", "d"] as const).map((id) => (
            <KpiBone key={id} />
          ))}
        </div>
      </div>
    </LoadingRegion>
  );
}

/** Tabs, result, open Where it went, folded year row, categories, bookings. */
function SpendContentSkeleton() {
  return (
    <>
      <Skeleton className="h-10 w-56 max-w-[70%] rounded-full" aria-hidden />

      <div className="captain-answer-hero" aria-hidden>
        <section className="captain-answer-hero__card">
          <div className="captain-answer-hero__main captain-answer-hero__main--split">
            <div className="captain-answer-hero__answer min-w-0">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="mt-2 h-9 w-40 max-w-full md:h-11 md:w-48" />
              <Skeleton className="mt-2 h-4 w-64 max-w-full" />
            </div>
            <div className="captain-answer-hero__meter">
              <div className="captain-answer-hero__meter-row">
                <Skeleton className="h-3 w-14" />
                <Skeleton className="h-3 w-10" />
              </div>
              <div className="captain-answer-hero__meter-track">
                <Skeleton className="h-full w-3/5 rounded-full" />
              </div>
              <div className="captain-answer-hero__meter-row">
                <Skeleton className="h-3.5 w-28 max-w-[60%]" />
                <Skeleton className="h-3 w-16" />
              </div>
            </div>
          </div>
        </section>
        <section className="captain-answer-hero__card">
          <div className="flex min-h-10 items-center justify-between gap-3">
            <Skeleton className="h-4 w-32 max-w-[60%]" />
            <Skeleton className="size-4 shrink-0" />
          </div>
          <ul className="captain-answer-hero__legend">
            {(["a", "b", "c", "d"] as const).map((id) => (
              <li
                key={id}
                className="captain-answer-hero__row captain-answer-hero__row--plain captain-answer-hero__row--counts"
              >
                <Skeleton className="captain-answer-hero__name h-4 w-24 max-w-full" />
                <Skeleton className="captain-answer-hero__amount h-4 w-16 justify-self-end" />
                <Skeleton className="captain-answer-hero__count h-3.5 w-8 justify-self-end" />
                <Skeleton className="captain-answer-hero__share h-3.5 w-8 justify-self-end" />
                <Skeleton
                  className="h-2 rounded-full"
                  style={{ gridArea: "meter" }}
                />
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section
        className="budget-trend-chart budget-trend-chart--folded"
        aria-hidden
      >
        <div className="budget-trend-chart__fold">
          <Skeleton className="h-4 w-44 max-w-[70%]" />
          <Skeleton className="size-4 shrink-0" />
        </div>
      </section>

      <section className="budget-panel" aria-hidden>
        <div className="flex min-w-0 items-center justify-between gap-3 pb-3">
          <Skeleton className="h-10 w-52 max-w-[70%] rounded-full" />
          <Skeleton className="size-11 shrink-0 rounded-full md:size-10" />
        </div>
        <ul className="budget-category-index divide-y divide-border/30 sm:hidden">
          {(["a", "b", "c", "d"] as const).map((id) => (
            <li key={id} className="flex items-center gap-3 px-3.5 py-3.5">
              <Skeleton className="size-8 shrink-0 rounded-[0.55rem]" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-4 w-28 max-w-[70%]" />
              </div>
              <Skeleton className="h-4 w-16 shrink-0" />
            </li>
          ))}
        </ul>
        <div className="hidden gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-3">
          {(["a", "b", "c", "d", "e", "f"] as const).map((id) => (
            <div key={id} className="budget-category-card space-y-2">
              <div className="flex items-center justify-between gap-3">
                <Skeleton className="h-4 w-24 max-w-[60%]" />
                <Skeleton className="h-4 w-16 shrink-0" />
              </div>
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-1.5 w-full rounded-full" />
            </div>
          ))}
        </div>
      </section>

      <section
        className="budget-panel budget-transaction-inbox min-w-0 space-y-3 sm:space-y-4"
        aria-hidden
      >
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-3.5 w-40 max-w-full" />
          </div>
          <Skeleton className="h-10 w-full rounded-md sm:w-56" />
        </div>
        <WorklistSkeleton mobileCount={5} desktopRows={6} />
      </section>
    </>
  );
}

export function BudgetContentSkeleton({
  variant = "overview",
}: {
  /**
   * `overview` — year chips, three plan KPIs, forecast table
   * `spend` — period, result, Where it went, folded year, categories, inbox
   * `rules` — analytics, then rule rows
   * `contracts` — contract list
   * `intelligence` — status line and scenario cards
   */
  variant?: "overview" | "spend" | "rules" | "contracts" | "intelligence";
}) {
  const t = useTranslations("common.loading");
  const label = t(
    variant === "spend"
      ? "spend"
      : variant === "rules"
        ? "rules"
        : variant === "contracts"
          ? "contracts"
          : variant === "intelligence"
            ? "insights"
            : "budget",
  );

  return (
    <LoadingRegion
      label={label}
      className={cn(
        variant === "spend" ? "budget-spend" : "space-y-4",
        variant === "overview" && "budget-forecast",
      )}
    >
      {variant === "overview" ? (
        <>
          <Skeleton className="h-28 w-full rounded-xl" aria-hidden />
          <WorklistSkeleton mobileCount={6} desktopRows={8} />
        </>
      ) : null}
      {variant === "spend" ? <SpendContentSkeleton /> : null}
      {variant === "rules" ? (
        <>
          <Skeleton className="h-28 w-full rounded-xl" />
          <div className="overflow-hidden">
            {(["r1", "r2", "r3", "r4", "r5"] as const).map((id) => (
              <div
                key={id}
                className="flex items-center gap-3 border-b border-border/30 py-3.5"
              >
                <Skeleton className="size-4 shrink-0 rounded-sm" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-40 max-w-[70%]" />
                  <Skeleton className="h-3 w-56 max-w-full" />
                </div>
                <Skeleton className="h-6 w-14 shrink-0 rounded-full" />
              </div>
            ))}
          </div>
        </>
      ) : null}
      {variant === "contracts" ? (
        <WorklistSkeleton mobileCount={4} desktopRows={6} />
      ) : null}
      {variant === "intelligence" ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-7 w-24 rounded-full" />
          </div>
          <Skeleton className="h-36 w-full rounded-xl" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </>
      ) : null}
    </LoadingRegion>
  );
}

export function LogbookContentSkeleton() {
  const t = useTranslations("common.loading");
  const label = t("logbook");
  return (
    <LoadingRegion label={label} className="space-y-3">
      <FilterRowSkeleton />
      <WorklistSkeleton mobileCount={5} desktopRows={8} />
    </LoadingRegion>
  );
}

export function BridgeContentSkeleton() {
  const t = useTranslations("common.loading");
  const label = t("bridge");

  return (
    <div
      className="bridge-skeleton"
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={label}
    >
      <BridgeSkeletonCrane />
      <div className="bridge-skeleton__bones" aria-hidden>
        <Skeleton className="h-10 w-[min(100%,16rem)] md:h-12" />
        <span className="bridge-skeleton__hairline" />
      </div>
      <p className="sr-only">{label}</p>
    </div>
  );
}

export function CaptainRouteLoadingSkeleton({
  variant = "fleet",
  className,
}: {
  variant?: "fleet" | "logbook" | "page" | "bridge";
  className?: string;
}) {
  const t = useTranslations("common.loading");
  const actionCount = variant === "bridge" ? 0 : variant === "page" ? 1 : 2;
  return (
    <CaptainPageLoadingShell
      wealth={variant === "bridge"}
      actionCount={actionCount}
      className={cn("captain-route-loading", className)}
    >
      {variant === "fleet" ? <FleetContentSkeleton /> : null}
      {variant === "logbook" ? <LogbookContentSkeleton /> : null}
      {variant === "bridge" ? <BridgeContentSkeleton /> : null}
      {variant === "page" ? (
        <LoadingRegion label={t("page")}>
          <Skeleton className="h-48 w-full rounded-xl" />
        </LoadingRegion>
      ) : null}
    </CaptainPageLoadingShell>
  );
}

/** Compact page header under profile-page-shell (settings / help). */
export function CompactPageHeaderSkeleton() {
  return (
    <header className="captain-page-header captain-page-header--compact captain-page-header--band">
      <div className="captain-page-header__row captain-page-header__row--subline">
        <div className="captain-page-header__titles min-w-0 flex-1">
          <Skeleton className="h-8 w-40 max-w-[55%]" />
        </div>
        <Skeleton className="captain-page-header__subline h-3.5 w-48 max-w-full" />
      </div>
    </header>
  );
}

/** Help home: rail + search + equal-height collection cards. */
export function HelpFaqSkeleton({ className }: { className?: string } = {}) {
  const t = useTranslations("common.loading");
  const label = t("help");

  return (
    <div
      className={cn("w-full min-w-0 max-w-full", className)}
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={label}
    >
      <div className="grid gap-7 lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-7">
        <div className="captain-desktop-only space-y-1.5 pt-1 lg:-ms-2">
          {(["r1", "r2", "r3", "r4", "r5", "r6"] as const).map((id) => (
            <Skeleton key={id} className="h-9 w-full rounded-lg" />
          ))}
        </div>
        <div className="min-w-0 space-y-6 sm:space-y-7">
          <div className="space-y-3">
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-3.5 w-40" />
          </div>
          <Skeleton className="h-4 w-48 max-w-full" />
          {/* Equal min-height with live .help-collection-card */}
          <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3">
            {(["c1", "c2", "c3", "c4"] as const).map((id) => (
              <Skeleton
                key={id}
                className="h-[5.25rem] min-h-[5.25rem] w-full rounded-[0.85rem]"
              />
            ))}
          </div>
        </div>
      </div>
      <p className="sr-only">{label}</p>
    </div>
  );
}

/** Import wizard first-paint — step rail + dropzone card. */
export function ImportContentSkeleton({
  className,
}: {
  className?: string;
} = {}) {
  const t = useTranslations("common.loading");
  const label = t("import");

  return (
    <div
      className={cn("space-y-6", className)}
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={label}
    >
      <div className="flex flex-wrap gap-2">
        {(["s1", "s2", "s3", "s4"] as const).map((id) => (
          <Skeleton key={id} className="h-8 w-20 rounded-full" />
        ))}
      </div>
      <Skeleton className="h-44 w-full rounded-xl sm:h-52" />
      <div className="flex flex-wrap justify-end gap-2">
        <Skeleton className="h-10 w-24 rounded-md" />
        <Skeleton className="h-10 w-28 rounded-md" />
      </div>
      <p className="sr-only">{label}</p>
    </div>
  );
}

/**
 * Profile-menu settings body — matches ProfileSettingsGroup / plan cards.
 * Use under CaptainPageShell (header already real) or inside route loading.
 */
export function SettingsContentSkeleton({
  variant = "groups",
  className,
}: {
  /**
   * `groups` — stacked settings panels
   * `billing` — plan grid + usage
   * `support` — intro + donation cards (sovereign)
   */
  variant?: "groups" | "billing" | "support";
  className?: string;
}) {
  const t = useTranslations("common.loading");
  const label = t("settings");

  return (
    <div
      className={cn(
        // No animate-in: same component is Suspense fallback + client loading;
        // remount fade would double-fire. Route loading.tsx provides chrome.
        "profile-settings-root profile-settings-root--stack space-y-6 pb-12 sm:pb-16",
        className,
      )}
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={label}
    >
      {variant === "billing" ? (
        <>
          {/* Plans tab rail + three equal tier cards (matches PLAN_TIER_CARD_GRID) */}
          <Skeleton className="h-9 w-56 max-w-full rounded-lg" />
          <div className="grid gap-4 lg:grid-cols-3 lg:gap-x-4">
            {(["a", "b", "c"] as const).map((id) => (
              <Skeleton
                key={id}
                className="h-[22rem] w-full rounded-[0.9rem] sm:h-[24rem]"
              />
            ))}
          </div>
        </>
      ) : variant === "support" ? (
        <>
          <div className="space-y-3 rounded-xl border border-card-line/50 p-4 sm:p-5">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-full max-w-md" />
            <Skeleton className="h-3 w-48" />
          </div>
          <div className="space-y-3 rounded-xl border border-card-line/50 p-4 sm:p-5">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-28 w-full rounded-lg" />
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-10 w-28 rounded-md" />
              <Skeleton className="h-10 w-32 rounded-md" />
            </div>
          </div>
        </>
      ) : (
        (["g1", "g2", "g3"] as const).map((groupId) => (
          <div key={groupId} className="space-y-2">
            <Skeleton className="h-3 w-28" />
            <div className="overflow-hidden rounded-xl border border-card-line/50">
              <div className="divide-y divide-border/40">
                {(["r1", "r2", "r3"] as const).map((rowId) => (
                  <div
                    key={rowId}
                    className="flex items-center justify-between gap-4 px-4 py-3.5"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Skeleton className="h-3.5 w-32 max-w-full" />
                      <Skeleton className="h-2.5 w-48 max-w-full" />
                    </div>
                    <Skeleton className="h-8 w-20 shrink-0 rounded-md" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))
      )}
      <p className="sr-only">{label}</p>
    </div>
  );
}

export function SheetDetailSkeleton() {
  return (
    <div className="space-y-4 px-4 pb-8">
      <div className="grid grid-cols-2 gap-2.5">
        {(["a", "b", "c", "d"] as const).map((id) => (
          <Skeleton key={id} className="h-14 rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-[200px] w-full rounded-xl" />
      <Skeleton className="h-[180px] w-full rounded-xl" />
    </div>
  );
}

export {
  AiAssistantReplySkeleton,
  AiInsightsSkeleton,
} from "@/components/captain/ai-loading-skeletons";
