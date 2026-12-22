"use client";

import { useMutation } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { toast } from "@/lib/captain/toast/captain-toast";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { opsXaiTeamPillKey, opsZdrPillKey } from "@/lib/ops/ops-status-tone";
import type { OpsXaiPlatformTeamSnapshot } from "@/lib/ops/xai-platform-team-shared";
import {
  xaiPlatformTeamStatusDetail,
  xaiPlatformTeamStatusLabel,
} from "@/lib/ops/xai-platform-team-shared";
import {
  type OpsXaiZdrProbeResult,
  presentXaiZdrProbe,
} from "@/lib/ops/xai-platform-zdr-probe-shared";

export function OpsXaiPlatformTeamCard({
  platformTeam,
  inferenceKeyConfigured,
}: {
  platformTeam: OpsXaiPlatformTeamSnapshot | undefined;
  inferenceKeyConfigured: boolean;
}) {
  const probe = useMutation({
    mutationFn: () =>
      fetchOpsJson<{ result: OpsXaiZdrProbeResult }>("/api/ops/xai-zdr-probe", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    onError: (err: Error) => {
      toast.error(err.message || "ZDR probe failed");
    },
  });

  const zdr = probe.data?.result;
  const zdrView = zdr ? presentXaiZdrProbe(zdr) : null;

  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ShieldCheck className="size-4 text-[var(--ops-muted)]" aria-hidden />
          Platform team (ZDR)
        </CardTitle>
        <CardDescription>
          <code className="font-mono text-[11px]">XAI_TEAM_ID</code> must equal{" "}
          <code className="font-mono text-[11px]">XAI_WESTARA_APP_TEAM_ID</code>
          . Keys and team ids stay off this page.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1.5 rounded-lg border border-[var(--ops-border)] px-3 py-2">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span>Team id</span>
            {platformTeam ? (
              <StatusPill
                status={opsXaiTeamPillKey(platformTeam.status)}
                label={xaiPlatformTeamStatusLabel(platformTeam.status)}
              />
            ) : (
              <OpsMetricChip className="text-[10px]">…</OpsMetricChip>
            )}
          </div>
          {platformTeam ? (
            <p className="text-xs text-[var(--ops-muted)] leading-relaxed">
              {xaiPlatformTeamStatusDetail(platformTeam.status)}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!inferenceKeyConfigured || probe.isPending}
            onClick={() => probe.mutate()}
          >
            {probe.isPending ? "Checking…" : "Check ZDR header"}
          </Button>
          {zdrView ? (
            <StatusPill
              status={opsZdrPillKey(zdrView.label)}
              label={zdrView.label}
            />
          ) : null}
        </div>
        {zdrView ? (
          <p className="text-xs text-[var(--ops-muted)] leading-relaxed">
            {zdrView.detail}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
