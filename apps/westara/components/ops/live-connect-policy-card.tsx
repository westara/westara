"use client";

/**
 * Ops per-provider live-connect knobs (new connects + Holen/cron).
 * Secrets stay in Vercel. Env hard-off still wins.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useCallback, useState } from "react";

import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { PlatformRuntimeFlagRow as FlagRow } from "@/components/ops/platform-runtime-settings-fields";
import { StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  type LiveConnectFamily,
  type LiveConnectKnobPolicy,
  labelLiveConnectOpsState,
} from "@/lib/captain/live-connect/live-connect-catalog-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { OPS_ETORO_CONNECT_QUERY_KEY } from "@/lib/ops/etoro-connect-query-shared";
import {
  type OpsLiveConnectEffective,
  opsLiveConnectRowsForFamily,
} from "@/lib/ops/live-connect-ops-shared";
import { OPS_COCKPIT_QUERY_KEY } from "@/lib/ops/ops-cockpit-query-shared";
import { OPS_OPEN_BANKING_QUERY_KEY } from "@/lib/ops/ops-open-banking-query-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { opsLiveConnectPillKey } from "@/lib/ops/ops-status-tone";
import { OPS_PLATFORM_RUNTIME_QUERY_KEY } from "@/lib/ops/platform-runtime-settings-query-shared";
import {
  buildPlatformPolicyPatch,
  emptyPlatformRuntimeConnectors,
  type PlatformRuntimeSettings,
} from "@/lib/ops/platform-runtime-settings-shared";

type ApiPayload = {
  settings: PlatformRuntimeSettings;
  meta: {
    updatedAt: string | null;
    updatedBy: string | null;
    source: "db" | "defaults";
  };
  effective: {
    connectors: OpsLiveConnectEffective[];
  };
};

export function OpsLiveConnectPolicyCard({
  family,
  renderRowExtra,
}: {
  family: LiveConnectFamily;
  /** Facts that belong on one broker row. Banks leaves this unset. */
  renderRowExtra?: (row: OpsLiveConnectEffective) => ReactNode;
}) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: OPS_PLATFORM_RUNTIME_QUERY_KEY,
    queryFn: () =>
      fetchOpsJson<ApiPayload>("/api/ops/platform-runtime-settings"),
  });

  const [localDraft, setLocalDraft] = useState<PlatformRuntimeSettings | null>(
    null,
  );
  const saved = query.data?.settings ?? null;
  const draft = localDraft ?? saved;
  const effectiveRows = opsLiveConnectRowsForFamily(
    query.data?.effective.connectors ?? [],
    family,
  );
  const dirty = Boolean(
    draft &&
      saved &&
      JSON.stringify(draft.connectors) !== JSON.stringify(saved.connectors),
  );

  const patchProvider = useCallback(
    (
      id: OpsLiveConnectEffective["id"],
      knobs: Partial<LiveConnectKnobPolicy>,
    ) => {
      setLocalDraft((prev) => {
        const server = qc.getQueryData<ApiPayload>(
          OPS_PLATFORM_RUNTIME_QUERY_KEY,
        )?.settings;
        const base = prev ?? server;
        if (!base) return prev;
        const connectors = {
          ...emptyPlatformRuntimeConnectors(),
          ...base.connectors,
        };
        connectors[id] = {
          ...connectors[id],
          ...knobs,
        };
        return { ...base, connectors };
      });
    },
    [qc],
  );

  const section = family === "ais" ? "connectorsAis" : "connectorsBroker";
  const save = useMutation({
    mutationFn: (body: ReturnType<typeof buildPlatformPolicyPatch>) =>
      fetchOpsJson<ApiPayload & { ok: true }>(
        "/api/ops/platform-runtime-settings",
        {
          method: "PATCH",
          body: JSON.stringify(body),
        },
      ),
    onSuccess: (data) => {
      qc.setQueryData(OPS_PLATFORM_RUNTIME_QUERY_KEY, data);
      setLocalDraft(null);
      toast.message("Connectors saved");
      void qc.invalidateQueries({ queryKey: OPS_COCKPIT_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: OPS_OPEN_BANKING_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: OPS_ETORO_CONNECT_QUERY_KEY });
    },
    onError: (err: Error) => {
      toast.error(err.message || "Could not save connectors");
    },
  });

  const busy = save.isPending || query.isFetching;

  if (query.isLoading && !draft) {
    return (
      <Card className="border-[var(--ops-border)]">
        <CardHeader>
          <CardTitle className="text-base">Connectors</CardTitle>
          <CardDescription>Loading…</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (query.error && !draft) {
    return (
      <OpsErrorCard
        title="Connectors"
        message={query.error.message}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }

  if (!draft) return null;

  return (
    <Card className="border-[var(--ops-border)]">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Connectors</CardTitle>
        <CardDescription>
          {family === "ais"
            ? "AIS aggregators. Off does not revoke bank consent or delete Istwerte. Secrets stay in Vercel."
            : "Depot APIs. Off does not delete keys or Activity rows — disconnect stays a tenant action. Secrets stay in Vercel."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {effectiveRows.map((row) => {
          const db = draft.connectors[row.id] ?? {
            newConnects: null,
            sync: null,
          };
          const locked = !row.clientRegistered;
          const extra = renderRowExtra?.(row);
          return (
            <div
              key={row.id}
              className="space-y-2 rounded-lg border border-[var(--ops-border)] px-3 py-3"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="text-sm font-medium text-[var(--ops-fg)]">
                  {row.label}
                </p>
                <StatusPill
                  status={opsLiveConnectPillKey(row.state)}
                  label={labelLiveConnectOpsState(row.state)}
                />
                {row.envHardOff ? (
                  <StatusPill status="warn" label="Env hard-off" />
                ) : null}
                {row.clientRegistered && !row.secretsPresent ? (
                  <StatusPill
                    status="missing_required"
                    label={
                      row.family === "broker"
                        ? "Encrypt missing"
                        : "Secrets missing"
                    }
                  />
                ) : null}
              </div>
              <FlagRow
                label="New connects"
                title="Hide from Bank verbinden / the Read-key sheet"
                value={db.newConnects}
                effective={row.newConnects}
                hardOff={row.envHardOff}
                disabled={busy || locked}
                onChange={(next) =>
                  patchProvider(row.id, { newConnects: next })
                }
              />
              <FlagRow
                label="Sync"
                title="Pause Holen and the daily job for this vendor"
                value={db.sync}
                effective={row.sync}
                hardOff={row.envHardOff}
                disabled={busy || locked}
                onChange={(next) => patchProvider(row.id, { sync: next })}
              />
              {extra ? (
                <div className="space-y-3 border-t border-[var(--ops-border)] pt-3 text-sm">
                  {extra}
                </div>
              ) : null}
            </div>
          );
        })}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={!dirty || busy}
            onClick={() => {
              if (!draft) return;
              save.mutate(buildPlatformPolicyPatch(section, draft));
            }}
          >
            Save
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!dirty || busy}
            onClick={() => setLocalDraft(null)}
          >
            Reset
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
