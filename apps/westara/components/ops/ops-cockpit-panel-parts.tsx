"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { OpsAuthTileSwitches } from "@/components/ops/ops-auth-tile-switches";
import { HealthStatusPill, StatusPill } from "@/components/ops/status-pill";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatOpsLiveConnectChip,
  type OpsLiveConnectEffective,
  opsLiveConnectHref,
} from "@/lib/ops/live-connect-ops-shared";
import type {
  OpsCockpitAttentionItem,
  OpsCockpitStackTile,
} from "@/lib/ops/ops-cockpit-shared";
import { formatOpsEuNumber } from "@/lib/ops/ops-staff-locale-shared";
import {
  type OpsStatusKey,
  opsJobHistoryPill,
  opsLiveConnectChipKey,
} from "@/lib/ops/ops-status-tone";
import { formatOpsRelative } from "@/lib/ops/ops-time-shared";
import type {
  OpsHealthStatus,
  OpsPlatformJobStatus,
} from "@/lib/ops/platform-health-shared";
import { cn } from "@/lib/utils";

export function CockpitStatusHero({
  overallStatus,
  pillStatus,
  pillLabel,
  overallSummary,
  generatedAt,
  version,
  release,
  freshness,
  findings,
  stackCounts,
}: {
  overallStatus: OpsHealthStatus;
  /** Display tone. May be grey when overall is ok but a part was not checked. */
  pillStatus: OpsStatusKey;
  pillLabel: string;
  overallSummary: string;
  generatedAt: string;
  version: string | null;
  release: string | null;
  freshness: "live" | "recent" | "stale";
  findings: readonly OpsCockpitAttentionItem[];
  stackCounts: { ok: number; warn: number; error: number; total: number };
}) {
  const quiet = findings.length === 0 && overallStatus === "ok";
  const needsLook = stackCounts.warn + stackCounts.error;
  const stamp = [
    freshness === "stale" ? "Stale" : freshness === "live" ? "Live" : "Recent",
    formatOpsRelative(generatedAt),
    [release, version].filter(Boolean).join(" · "),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section
      id="attention"
      aria-label="Overall status"
      className={cn(
        "scroll-mt-24 rounded-xl border bg-[var(--ops-panel)] px-4 py-3 sm:px-5 lg:scroll-mt-6",
        overallStatus === "ok" && "border-[var(--ops-border)]",
        overallStatus === "warn" &&
          "border-amber-500/35 dark:border-amber-500/30",
        overallStatus === "error" && "border-red-500/35 dark:border-red-500/30",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatusPill status={pillStatus} label={pillLabel} />
          <p className="text-sm text-[var(--ops-muted)]">
            {quiet
              ? "No action"
              : needsLook > 0
                ? `${formatOpsEuNumber(needsLook)} of ${formatOpsEuNumber(stackCounts.total)} need a look`
                : "Needs a look"}
          </p>
        </div>
        <p className="text-sm text-[var(--ops-muted)]">{stamp}</p>
      </div>
      {findings.length > 0 ? (
        <ul className="m-0 mt-3 list-none border-t border-[var(--ops-border)] pt-3">
          {findings.map((item) => (
            <AttentionRow key={item.id} item={item} />
          ))}
        </ul>
      ) : !quiet && overallSummary ? (
        <p className="mt-2 text-sm leading-relaxed text-[var(--ops-muted)]">
          {overallSummary}
        </p>
      ) : null}
    </section>
  );
}

export function CockpitConnectorsStrip({
  rows,
}: {
  rows: readonly OpsLiveConnectEffective[];
}) {
  if (rows.length === 0) return null;
  return (
    <section aria-label="Connectors">
      <SectionHeading
        title="Connectors"
        hint="What's offered — Connect for incidents"
      />
      <div className="flex flex-wrap gap-1.5">
        {rows.map((row) => {
          const href = opsLiveConnectHref(row.family);
          const label = formatOpsLiveConnectChip(row);
          return (
            <Link
              key={row.id}
              href={href}
              className="captain-focus-ring rounded-md"
              aria-label={`Open ${row.label}`}
            >
              <StatusPill status={opsLiveConnectChipKey(row)} label={label} />
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export function ReconcileStrip({
  reconciliation,
}: {
  reconciliation: {
    lastRunAt: string | null;
    usersScanned: number;
    mismatchesFound: number;
    healed: number;
  } | null;
}) {
  if (!reconciliation) return null;
  if (
    !reconciliation.lastRunAt &&
    reconciliation.usersScanned === 0 &&
    reconciliation.mismatchesFound === 0 &&
    reconciliation.healed === 0
  ) {
    return null;
  }
  const noisy = reconciliation.mismatchesFound > 0;
  return (
    <div
      className={cn(
        "mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border bg-[var(--ops-panel)] px-3.5 py-2",
        noisy ? "border-amber-500/25" : "border-[var(--ops-border)]",
      )}
    >
      <StatusPill status={noisy ? "warn" : "ok"} label="Reconcile" />
      <p className="text-sm text-[var(--ops-muted)]">
        {reconciliation.usersScanned} scanned · {reconciliation.mismatchesFound}{" "}
        mismatch · {reconciliation.healed} healed
        {reconciliation.lastRunAt
          ? ` · ${formatOpsRelative(reconciliation.lastRunAt)}`
          : ""}
      </p>
    </div>
  );
}

export function SectionHeading({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
      <div className="min-w-0">
        <h3 className="text-sm font-medium text-[var(--ops-fg)]">{title}</h3>
        {hint ? (
          <p className="text-sm text-[var(--ops-muted)]">{hint}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

/**
 * Same-path hash links (e.g. /ops#jobs) often skip scroll under the App Router.
 * Prevent default and scroll when already on the target path.
 */
export function handleOpsInPageHashClick(
  event: MouseEvent<HTMLAnchorElement>,
  href: string,
) {
  if (typeof window === "undefined") return;
  const hashIdx = href.indexOf("#");
  if (hashIdx < 0) return;
  const path = href.slice(0, hashIdx) || window.location.pathname;
  const hash = href.slice(hashIdx + 1);
  if (!hash) return;
  if (path && path !== window.location.pathname) return;
  event.preventDefault();
  window.history.pushState(null, "", `#${hash}`);
  document
    .getElementById(hash)
    ?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export function StackTileCard({
  tile,
  deprioritized,
}: {
  tile: OpsCockpitStackTile;
  deprioritized?: boolean;
}) {
  const degraded = tile.status !== "ok";
  const className = cn(
    "flex flex-col rounded-lg border bg-[var(--ops-panel)] p-3",
    "border-[var(--ops-border)]",
    tile.href &&
      "captain-focus-ring transition-colors hover:border-[var(--ops-muted)]/35 hover:bg-[var(--ops-hover)]",
    deprioritized && !degraded && "opacity-65",
    tile.status === "error" && "border-red-500/30",
    tile.status === "warn" && "border-amber-500/30",
  );

  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="truncate text-sm font-medium text-[var(--ops-fg)]">
          {tile.label}
        </span>
        <HealthStatusPill status={tile.status} detail={tile.detail} />
      </div>
      {tile.id === "auth" && tile.auth ? (
        <OpsAuthTileSwitches controls={tile.auth} />
      ) : (
        <p className="mt-1.5 line-clamp-2 text-sm leading-snug text-[var(--ops-muted)]">
          {tile.detail}
        </p>
      )}
    </>
  );

  // Auth keeps inner switches — do not wrap the card in a Link.
  if (tile.href && tile.id !== "auth") {
    const href = tile.href;
    return (
      <Link
        href={href}
        className={className}
        onClick={(event) => handleOpsInPageHashClick(event, href)}
      >
        {body}
      </Link>
    );
  }

  return (
    <div className={className}>
      {body}
      {tile.id === "auth" && tile.href ? (
        <Link
          href={tile.href}
          className="captain-focus-ring mt-2 inline-flex text-sm text-[var(--ops-muted)] underline-offset-2 hover:text-[var(--ops-fg)] hover:underline"
        >
          Open Auth
        </Link>
      ) : null}
    </div>
  );
}

export function PulseMetric({
  value,
  label,
  emphasize,
}: {
  value: string | number;
  label: string;
  emphasize?: boolean;
}) {
  return (
    <div>
      <p
        className={cn(
          "font-mono text-lg font-semibold tabular-nums tracking-tight text-[var(--ops-fg)] sm:text-xl",
          emphasize && "text-amber-700 dark:text-amber-300",
        )}
      >
        {typeof value === "number" ? formatOpsEuNumber(value) : value}
      </p>
      <p className="mt-0.5 text-sm leading-snug text-[var(--ops-muted)]">
        {label}
      </p>
    </div>
  );
}

export function JobHistoryBlock({ job }: { job: OpsPlatformJobStatus }) {
  if (!job.recentRuns?.length) {
    return (
      <p className="px-3 py-2 text-sm text-[var(--ops-muted)]">
        No recorded runs yet.
      </p>
    );
  }
  return (
    <ul className="m-0 max-h-36 list-none space-y-1 overflow-y-auto p-2">
      {job.recentRuns.map((run) => {
        const history = opsJobHistoryPill(run.outcome);
        return (
          <li
            key={`${job.jobId}-${run.at}`}
            className="rounded-md border border-[var(--ops-border)] bg-[var(--ops-bg)]/40 px-2 py-1.5 text-sm"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusPill status={history.status} label={history.label} />
              <span className="text-[var(--ops-muted)]">
                {formatOpsRelative(run.at)}
              </span>
              {run.durationMs != null ? (
                <span className="tabular-nums text-[var(--ops-muted)]">
                  {run.durationMs}ms
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-[var(--ops-muted)]">
              {run.detail}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

export function AttentionRow({ item }: { item: OpsCockpitAttentionItem }) {
  const pill =
    item.severity === "error"
      ? { status: "error" as const, label: "Error" }
      : item.severity === "warn"
        ? { status: "warn" as const, label: "Warn" }
        : { status: "idle" as const, label: "Note" };
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--ops-border)] py-2.5 first:pt-0 last:border-b-0 last:pb-0">
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusPill status={pill.status} label={pill.label} />
          <p className="text-sm font-medium text-[var(--ops-fg)]">
            {item.title}
          </p>
        </div>
        <p className="text-sm leading-relaxed text-[var(--ops-muted)]">
          {item.detail}
        </p>
      </div>
      <Link
        href={item.href}
        onClick={(event) => handleOpsInPageHashClick(event, item.href)}
        className="captain-focus-ring inline-flex min-h-10 shrink-0 items-center gap-1 rounded-md border border-[var(--ops-border)] px-2.5 text-sm text-[var(--ops-fg)] transition-colors hover:bg-[var(--ops-hover)]"
      >
        {item.cta}
        <ArrowRight className="size-3 opacity-70" aria-hidden />
      </Link>
    </li>
  );
}

const SKELETON_TILE_IDS = [
  "sk-1",
  "sk-2",
  "sk-3",
  "sk-4",
  "sk-5",
  "sk-6",
] as const;

export function CockpitSkeleton() {
  return (
    <div
      className="space-y-5"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="sr-only">Loading cockpit…</span>
      <Skeleton className="h-16 w-full rounded-xl bg-[var(--ops-hover)]" />
      <Skeleton className="h-10 w-full rounded-lg bg-[var(--ops-hover)]" />
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {SKELETON_TILE_IDS.map((id) => (
          <Skeleton
            key={id}
            className="h-20 rounded-lg bg-[var(--ops-hover)]"
          />
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-5">
        <Skeleton className="h-40 rounded-lg bg-[var(--ops-hover)] lg:col-span-3" />
        <Skeleton className="h-40 rounded-lg bg-[var(--ops-hover)] lg:col-span-2" />
      </div>
    </div>
  );
}
