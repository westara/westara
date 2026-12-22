"use client";

import { useMutation } from "@tanstack/react-query";
import { ExternalLink, Radar } from "lucide-react";

import { StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { formatEur, formatMoney } from "@/lib/captain/core/formatters";
import { XBT_LIVE_CREDIT_URL } from "@/lib/captain/pricing/xbt-live-shared";
import {
  type OpsXbtReferenceProbe,
  type OpsXbtReferenceStatus,
  opsXbtReferenceNote,
} from "@/lib/ops/market-data-xbt-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";

function formatUsd(value: number): string {
  return formatMoney(value, "USD", true);
}

function probePill(probe: OpsXbtReferenceProbe): {
  status: "ok" | "warn" | "failed";
  label: string;
} {
  if (!probe.ok) return { status: "failed", label: "No reference" };
  if (!probe.fxOk) return { status: "warn", label: "FX missing" };
  return { status: "ok", label: "OK" };
}

export function MarketDataXbtCard({
  status,
}: {
  status: OpsXbtReferenceStatus;
}) {
  const probe = useMutation({
    mutationFn: async () => {
      const body = await captainFetchJson<{ probe?: OpsXbtReferenceProbe }>(
        "/api/ops/market-data-integration/xbt-probe",
        { method: "POST" },
      );
      if (!body.probe) throw new Error("XBT probe returned no report");
      return body.probe;
    },
  });
  const result = probe.data ?? null;
  const pill = result ? probePill(result) : null;

  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Bitcoin XBT reference</CardTitle>
        <CardDescription>
          Bitcoin on the Blake2b Chain, booked as BTCB2. No key. The price cron
          writes the daily reference. This probe uses that same one-minute
          cache.
        </CardDescription>
        <CardAction className="self-center">
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={probe.isPending}
            aria-busy={probe.isPending || undefined}
            onClick={() => probe.mutate()}
          >
            <Radar
              className={
                probe.isPending
                  ? "size-3.5 animate-pulse motion-reduce:animate-none"
                  : "size-3.5"
              }
              aria-hidden
            />
            {probe.isPending ? "Probing…" : "Probe xbt.live"}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <dl className="grid gap-2 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-[var(--ops-muted)]">Cache</dt>
            <dd className="font-mono text-sm text-[var(--ops-fg)]">
              {status.cachePresent
                ? `BTCB2:bitcoin · ${status.source}`
                : status.source
                  ? status.source
                  : "No row"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--ops-muted)]">Reference day</dt>
            <dd className="font-mono text-sm text-[var(--ops-fg)]">
              {status.referenceDate ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--ops-muted)]">EUR mark</dt>
            <dd className="text-sm text-[var(--ops-fg)]">
              {status.priceEur != null ? formatEur(status.priceEur, true) : "—"}
              {status.ageMinutes != null ? (
                <span className="text-[var(--ops-muted)]">
                  {" "}
                  · {status.ageMinutes}m
                </span>
              ) : null}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--ops-muted)]">Books</dt>
            <dd className="text-sm text-[var(--ops-fg)]">
              {status.bookCount === 0
                ? "No BTCB2 book"
                : status.bookCount === 1
                  ? "1 book"
                  : `${status.bookCount} books`}
            </dd>
          </div>
        </dl>
        <p className="text-xs leading-relaxed text-[var(--ops-muted)]">
          {opsXbtReferenceNote(status)}
        </p>
        {probe.isError ? (
          <p className="text-xs text-[var(--ops-muted)]" role="alert">
            {probe.error instanceof Error
              ? probe.error.message
              : "Probe failed"}
          </p>
        ) : null}
        {result && pill ? (
          <div className="space-y-1.5 rounded-lg border border-border/60 px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusPill status={pill.status} label={pill.label} />
              <span className="text-xs text-[var(--ops-muted)]">
                {result.latencyMs} ms
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[var(--ops-muted)]">
              {result.detail}
            </p>
            <p className="text-xs tabular-nums text-[var(--ops-fg)]">
              Reference{" "}
              {result.priceUsd != null ? formatUsd(result.priceUsd) : "—"}
              {result.fxOk && result.priceEur != null
                ? ` · mark ${formatEur(result.priceEur, true)}`
                : ""}
            </p>
            <p className="text-xs tabular-nums text-[var(--ops-muted)]">
              Live print{" "}
              {result.livePrintUsd != null
                ? formatUsd(result.livePrintUsd)
                : "—"}
              {" · not the mark"}
            </p>
          </div>
        ) : null}
        <a
          href={XBT_LIVE_CREDIT_URL}
          target="_blank"
          rel="noreferrer"
          className="captain-focus-ring inline-flex items-center gap-1 text-sm font-medium underline-offset-2 hover:underline"
        >
          xbt.live reference
          <ExternalLink className="size-3" aria-hidden />
        </a>
        {result ? (
          <p className="text-[11px] text-[var(--ops-muted)]">
            Probe at {formatOpsWhen(result.generatedAt)}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
