"use client";

import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { OpsXaiPlatformTeamCard } from "@/components/ops/ops-xai-platform-team-card";
import { OpsPlatformRuntimeSettingsPanel } from "@/components/ops/platform-runtime-settings-panel";
import { StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  fetchOpsAiIntegrationQuery,
  OPS_AI_INTEGRATION_QUERY_KEY,
} from "@/lib/ops/ai-integration-query-shared";
import { OPS_AI_CONSOLE_LINKS } from "@/lib/ops/ai-integration-shared";
import type { OpsStatusKey } from "@/lib/ops/ops-status-tone";
import { cn } from "@/lib/utils";

function CheckRow({
  label,
  ok,
  missingStatus,
}: {
  label: string;
  ok: boolean;
  missingStatus: OpsStatusKey;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--ops-border)] px-3 py-2 text-sm">
      <span>{label}</span>
      <StatusPill
        status={ok ? "set" : missingStatus}
        label={ok ? "Set" : "Missing"}
      />
    </div>
  );
}

export function OpsAiNowPanel({ onOpenModels }: { onOpenModels: () => void }) {
  const integrationQuery = useQuery({
    queryKey: OPS_AI_INTEGRATION_QUERY_KEY,
    queryFn: fetchOpsAiIntegrationQuery,
  });
  const report = integrationQuery.data;
  const consoleHref = OPS_AI_CONSOLE_LINKS[0]?.href ?? "https://console.x.ai";

  return (
    <div className="space-y-6">
      <OpsPlatformRuntimeSettingsPanel section="flags" />

      <OpsXaiPlatformTeamCard
        platformTeam={report?.platformTeam}
        inferenceKeyConfigured={Boolean(report?.xaiApiKeyConfigured)}
      />

      <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
        <CardHeader>
          <CardTitle className="text-base">Keys</CardTitle>
          <CardDescription>Secrets stay in Vercel</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {integrationQuery.isPending ? (
            <Skeleton className="h-20 w-full bg-[var(--ops-hover)]" />
          ) : report ? (
            <>
              <CheckRow
                label="Inference key"
                ok={report.xaiApiKeyConfigured}
                missingStatus="missing_required"
              />
              <CheckRow
                label="Encrypt (personal keys)"
                ok={report.integrationSecretsKeyConfigured}
                missingStatus="optional_missing"
              />
            </>
          ) : (
            <p className="text-sm text-[var(--ops-muted)]">
              Could not load keys — use Refresh
            </p>
          )}
        </CardContent>
      </Card>

      <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="text-base">Model</CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-2">
              <span className="font-mono">
                {report?.xaiModelDefault ?? "grok-4.7"}
              </span>
              {report?.modelRoutingHasOverrides ? (
                <OpsMetricChip>Overrides</OpsMetricChip>
              ) : null}
            </CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={onOpenModels}>
            Change
          </Button>
        </CardHeader>
      </Card>

      <p>
        <Link
          href={consoleHref}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "captain-focus-ring inline-flex items-center gap-1.5 text-sm text-[var(--ops-muted)]",
            "underline-offset-2 hover:text-[var(--ops-fg)] hover:underline",
          )}
        >
          Open xAI console
          <ExternalLink className="size-3.5" aria-hidden />
        </Link>
      </p>
    </div>
  );
}
