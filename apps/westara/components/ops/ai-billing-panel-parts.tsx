"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  type Wallet,
} from "lucide-react";
import { OpsDayBars, OpsShareBar } from "@/components/ops/ops-bar-chart";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatUsdFromDollars,
  type OpsXaiBillingHealth,
  type OpsXaiUsageDay,
  type OpsXaiUsageModelRow,
} from "@/lib/ops/xai-billing-shared";
import { cn } from "@/lib/utils";

export function xaiBillingHealthStyles(status: OpsXaiBillingHealth): {
  banner: string;
  icon: string;
  progress: string;
} {
  switch (status) {
    case "healthy":
      return {
        banner:
          "border-[var(--ops-border)] bg-[var(--ops-panel)] text-[var(--ops-fg)]",
        icon: "text-emerald-600 dark:text-emerald-400",
        progress: "bg-emerald-500/80",
      };
    case "low_balance":
      return {
        banner: "border-amber-500/30 bg-amber-500/[0.06] text-[var(--ops-fg)]",
        icon: "text-amber-600 dark:text-amber-400",
        progress: "bg-amber-500/85",
      };
    case "critical":
    case "error":
      return {
        banner:
          "border-destructive/30 bg-destructive/[0.06] text-[var(--ops-fg)]",
        icon: "text-destructive",
        progress: "bg-destructive/80",
      };
    case "partial":
      return {
        banner:
          "border-amber-500/25 bg-[var(--ops-panel)] text-[var(--ops-fg)]",
        icon: "text-amber-600 dark:text-amber-400",
        progress: "bg-amber-500/70",
      };
    default:
      return {
        banner:
          "border-[var(--ops-border)] bg-[var(--ops-panel)] text-[var(--ops-fg)]",
        icon: "text-[var(--ops-muted)]",
        progress: "bg-[var(--ops-muted)]/60",
      };
  }
}

export function xaiHealthToOps(
  status: OpsXaiBillingHealth,
): "ok" | "warn" | "error" {
  if (status === "healthy") return "ok";
  if (status === "critical" || status === "error") return "error";
  return "warn";
}

export function xaiBillingHealthLabel(status: OpsXaiBillingHealth): string {
  switch (status) {
    case "healthy":
      return "Healthy";
    case "low_balance":
      return "Low balance";
    case "critical":
      return "Critical";
    case "error":
      return "Error";
    case "partial":
      return "Partial";
    case "not_configured":
      return "Not configured";
    default:
      return status;
  }
}

export function AiBillingStatusIcon({
  status,
  className,
}: {
  status: OpsXaiBillingHealth;
  className?: string;
}) {
  if (status === "healthy") {
    return <CheckCircle2 className={className} aria-hidden />;
  }
  if (status === "not_configured") {
    return <Sparkles className={className} aria-hidden />;
  }
  return <AlertTriangle className={className} aria-hidden />;
}

export function AiBillingKpiCard({
  label,
  value,
  hint,
  icon: Icon,
  emphasis,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: typeof Wallet;
  emphasis?: boolean;
}) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl border border-[var(--ops-border)] bg-card/40 p-4",
        emphasis && "ring-1 ring-[var(--ops-border)]",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-medium tracking-wide text-[var(--ops-muted)] uppercase">
            {label}
          </p>
          <p
            className={cn(
              "font-semibold tracking-tight tabular-nums",
              emphasis ? "text-2xl sm:text-3xl" : "text-xl sm:text-2xl",
            )}
          >
            {value}
          </p>
          {hint ? (
            <p className="text-xs text-[var(--ops-muted)] leading-relaxed">
              {hint}
            </p>
          ) : null}
        </div>
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-[var(--ops-border)] bg-background/60">
          <Icon className="size-4 text-[var(--ops-muted)]" aria-hidden />
        </div>
      </div>
    </div>
  );
}

export function AiBillingLoadingSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-16 w-full rounded-xl" />
      <div className="grid gap-3 sm:grid-cols-3">
        <Skeleton className="h-28 rounded-xl" />
        <Skeleton className="h-28 rounded-xl" />
        <Skeleton className="h-28 rounded-xl" />
      </div>
      <Skeleton className="h-24 w-full rounded-xl" />
    </div>
  );
}

export function AiBillingSetupHints() {
  return (
    <div className="space-y-3 rounded-xl border border-dashed border-[var(--ops-border)] bg-background/40 p-4 text-sm">
      <p className="font-medium">Wire live credits in two steps</p>
      <ol className="list-decimal space-y-2 pl-5 text-[var(--ops-muted)] leading-relaxed">
        <li>
          Create a <span className="text-[var(--ops-fg)]">Management Key</span>{" "}
          in the xAI console (Settings → Management Keys) — separate from{" "}
          <code className="font-mono text-xs">XAI_API_KEY</code>.
        </li>
        <li>
          Set <code className="font-mono text-xs">XAI_MANAGEMENT_KEY</code> and{" "}
          <code className="font-mono text-xs">XAI_TEAM_ID</code> in Vercel /
          env, then refresh this panel.
        </li>
      </ol>
      <p className="text-xs text-[var(--ops-muted)] leading-relaxed">
        This is <span className="text-[var(--ops-fg)]">platform team</span>{" "}
        billing only — not per-household usage. Household estimates stay in the
        report below.
      </p>
    </div>
  );
}

export function AiBillingSpendSparkline({ days }: { days: OpsXaiUsageDay[] }) {
  return (
    <OpsDayBars
      ariaLabel="Daily API spend over the selected window"
      days={days.map((day) => ({ day: day.day, value: day.usd }))}
      valueLabel={(usd) => formatUsdFromDollars(usd)}
    />
  );
}

export function AiBillingModelSpendRows({
  rows,
}: {
  rows: OpsXaiUsageModelRow[];
}) {
  if (rows.length === 0) return null;
  const max = Math.max(...rows.map((r) => r.usd), 0.0001);

  return (
    <div className="space-y-2.5">
      {rows.map((row) => (
        <OpsShareBar
          key={row.label}
          mono
          label={row.label}
          value={formatUsdFromDollars(row.usd)}
          pct={Math.round((row.usd / max) * 100)}
        />
      ))}
    </div>
  );
}
