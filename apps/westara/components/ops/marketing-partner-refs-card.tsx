"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Copy, Share2 } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { copyText } from "@/components/ops/marketing-gtm-ui-shared";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { OpsMarketingPulseSnapshot } from "@/lib/ops/marketing-pulse-shared";
import { normalizeUtmSegment } from "@/lib/ops/marketing-utm-shared";

/**
 * Partner & creator referral code helper (`/e/<code>`) + rolling 28-day
 * attributed sign-ups, paired with Comped Grants on `/ops/billing`.
 */
export function OpsMarketingPartnerRefsCard() {
  const [rawCode, setRawCode] = useState("");
  const normalizedCode = useMemo(() => normalizeUtmSegment(rawCode), [rawCode]);
  const shareUrl = normalizedCode
    ? `https://www.westara.io/e/${normalizedCode}`
    : "https://www.westara.io/e/partner-code";

  const pulseQuery = useQuery({
    queryKey: ["ops-marketing-pulse"],
    queryFn: async () => {
      const body = await captainFetchJson<{ pulse: OpsMarketingPulseSnapshot }>(
        "/api/ops/marketing/pulse",
      );
      if (!body.pulse) throw new Error("Invalid pulse response");
      return body.pulse;
    },
    staleTime: 60_000,
  });

  const refs = pulseQuery.data?.topRefs ?? [];
  const windowDays = pulseQuery.data?.windowDays ?? 28;

  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0 pb-3">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-base">
            <Share2 className="size-4 text-[var(--ops-muted)]" aria-hidden />
            Partner &amp; creator referrals
          </CardTitle>
          <CardDescription>
            Short invite links (<code>westara.io/e/&lt;code&gt;</code>) for
            gifted grants, podcasts, or creators. Rolling {windowDays}-day
            aggregate outcomes only.
          </CardDescription>
        </div>
        <Link
          href="/ops/funnel"
          className="captain-focus-ring inline-flex items-center gap-1 text-sm font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline"
        >
          Full funnel
          <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <Label
              htmlFor="ops-partner-ref-code"
              className="text-xs font-medium text-[var(--ops-muted)]"
            >
              Partner code
            </Label>
            <Input
              id="ops-partner-ref-code"
              className="captain-input h-10 font-mono text-sm"
              value={rawCode}
              onChange={(e) => setRawCode(e.target.value)}
              placeholder="podcast-finanzen"
            />
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-[var(--ops-border)] bg-[var(--ops-bg)]/50 px-3 py-2">
            <code className="break-all font-mono text-xs text-[var(--ops-fg)]">
              {shareUrl}
            </code>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="shrink-0 gap-1.5"
              disabled={!normalizedCode}
              onClick={() => void copyText(shareUrl, "Partner link copied")}
            >
              <Copy className="size-3.5" aria-hidden />
              Copy
            </Button>
          </div>
        </div>

        {pulseQuery.isLoading ? (
          <p className="text-sm text-[var(--ops-muted)]">
            Loading referral counts…
          </p>
        ) : refs.length === 0 ? (
          <p className="rounded-lg border border-[var(--ops-border)] bg-[var(--ops-bg)]/40 px-3 py-2.5 text-sm text-[var(--ops-muted)]">
            No referral-code sign-ups in the last {windowDays} days yet.
          </p>
        ) : (
          <OpsTableFrame>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ref code</TableHead>
                  <TableHead>Sign-ups</TableHead>
                  <TableHead>Trials</TableHead>
                  <TableHead>Imports</TableHead>
                  <TableHead>D7</TableHead>
                  <TableHead>Paid</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {refs.map((row) => (
                  <TableRow key={row.key}>
                    <TableCell
                      data-label="Ref code"
                      className="font-mono text-xs font-medium"
                    >
                      {row.key}
                    </TableCell>
                    <TableCell
                      data-label="Sign-ups"
                      className="font-mono tabular-nums"
                    >
                      {row.signUps}
                    </TableCell>
                    <TableCell
                      data-label="Trials"
                      className="font-mono tabular-nums"
                    >
                      {row.trialStarts}
                    </TableCell>
                    <TableCell
                      data-label="Imports"
                      className="font-mono tabular-nums"
                    >
                      {row.firstImports}
                    </TableCell>
                    <TableCell
                      data-label="D7"
                      className="font-mono tabular-nums"
                    >
                      {row.day7Returns}
                    </TableCell>
                    <TableCell
                      data-label="Paid"
                      className="font-mono tabular-nums"
                    >
                      {row.conversions}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </OpsTableFrame>
        )}
      </CardContent>
    </Card>
  );
}
