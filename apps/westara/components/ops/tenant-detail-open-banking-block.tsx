"use client";

import Link from "next/link";
import { StatusPill } from "@/components/ops/status-pill";
import { compactOpsOpenBankingPlaybookSteps } from "@/lib/ops/ops-open-banking-attention-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import {
  formatOpsTenantConnectLoginsBlock,
  formatOpsTenantOpenBankingDetail,
  labelOpsTenantOpenBankingStatus,
  type OpsTenantOpenBankingSummary,
  resolveOpsTenantOpenBankingPlaybook,
} from "@/lib/ops/tenant-support-context-shared";

export function OpsTenantOpenBankingSupportBlock({
  summary,
  compact = false,
}: {
  summary: OpsTenantOpenBankingSummary;
  compact?: boolean;
}) {
  const tone = labelOpsTenantOpenBankingStatus(summary);
  const playbook = resolveOpsTenantOpenBankingPlaybook(summary);
  const loginLines = formatOpsTenantConnectLoginsBlock(summary);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusPill
          status={
            tone.status === "ok" && summary.connectionCount > 0
              ? "connected"
              : tone.status === "warn"
                ? "warn"
                : "not_configured"
          }
          label={tone.label}
        />
      </div>
      <p className="text-xs text-[var(--ops-muted)]">
        {formatOpsTenantOpenBankingDetail(summary)}
        {summary.lastSyncedAt
          ? ` · last sync ${formatOpsWhen(summary.lastSyncedAt)}`
          : ""}
      </p>
      {loginLines.length > 0 ? (
        <ul className="m-0 space-y-1 p-0 list-none">
          {loginLines.map((line) => (
            <li
              key={line}
              className="text-xs leading-snug text-[var(--ops-fg)]"
            >
              {line}
            </li>
          ))}
        </ul>
      ) : null}
      {playbook ? (
        <div className="space-y-1.5 rounded-md border border-amber-500/30 bg-amber-500/5 px-2.5 py-2">
          <p className="text-xs font-medium text-[var(--ops-fg)]">
            {playbook.headline}
          </p>
          <ol className="m-0 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-[var(--ops-muted)]">
            {(compact
              ? compactOpsOpenBankingPlaybookSteps(playbook.steps)
              : playbook.steps
            ).map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {compact ? (
            <p className="text-sm text-[var(--ops-muted)]">
              Full steps are on the Support tab
            </p>
          ) : (
            <Link
              href="/ops/connect"
              className="inline-block text-sm underline-offset-2 hover:underline"
            >
              Open Banking radar
            </Link>
          )}
        </div>
      ) : null}
    </div>
  );
}
