"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { useState } from "react";

import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { HealthStatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { cn } from "@/lib/utils";

type OpsMcpReport = {
  generatedAt: string;
  deploymentMode: string;
  connectorEnabled: boolean;
  envEnabled: boolean;
  platformFlag: boolean | null;
  resourceUri: string;
  publicOrigin: string;
  banksapiBlocked: boolean;
  scopes: readonly string[];
  rateLimits: {
    perTokenMax: number;
    perUserMax: number;
    globalMax: number;
    windowMs: number;
  };
  totals: {
    grants: number;
    activeGrants: number;
    liveTokens: number;
    callsLast30Days: number;
    callsLast24Hours: number;
  };
  connections: Array<{
    clientId: string;
    scopes: string[];
    includeArt9: boolean;
    grantedAt: string;
    lastUsedAt: string | null;
    email: string;
  }>;
  toolUsage: Array<{ tool: string; calls: number; errors: number }>;
  connectedCaptains: number;
  clients: Array<{
    clientId: string;
    displayName: string;
    redirectUris: string[];
  }>;
  staticBearer: {
    state: "off" | "on" | "misconfigured";
    clientId: string | null;
    scopeCount: number;
  };
};

const QUERY_KEY = ["ops", "mcp-integration"] as const;

function staticBearerLabel(report: OpsMcpReport): string {
  if (report.staticBearer.state === "on") {
    const client = report.staticBearer.clientId ?? "client";
    const count = report.staticBearer.scopeCount;
    return `on · ${client} · ${count} scope${count === 1 ? "" : "s"}`;
  }
  if (report.staticBearer.state === "misconfigured") {
    return "flag on, ignored — token, user, or scopes missing";
  }
  return "off";
}

/**
 * One client's redirect allowlist.
 *
 * An empty box saves deny-all. The match is exact. Service-role SQL for the
 * same column is on `replaceMcpClientRedirectUris`.
 */
function ClientRedirectForm({
  client,
}: {
  client: OpsMcpReport["clients"][number];
}) {
  const qc = useQueryClient();
  const [value, setValue] = useState(client.redirectUris.join("\n"));
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      const redirectUris = value
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      return fetchOpsJson<{ redirectUris: string[] }>(
        "/api/ops/mcp-integration/redirects",
        {
          method: "POST",
          body: JSON.stringify({ clientId: client.clientId, redirectUris }),
        },
      );
    },
    onSuccess: async (result) => {
      setError(null);
      setValue(result.redirectUris.join("\n"));
      await qc.invalidateQueries({ queryKey: QUERY_KEY });
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Could not save");
    },
  });

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <label className="block text-sm text-[var(--ops-fg)]">
        <span className="font-mono text-xs">{client.clientId}</span>
        <span className="ml-2 text-[var(--ops-muted)]">
          {client.displayName}
        </span>
        <textarea
          value={value}
          onChange={(event) => setValue(event.target.value)}
          rows={3}
          spellCheck={false}
          aria-label={`${client.clientId} redirect URIs`}
          placeholder="One exact URI per line. Empty denies every redirect."
          className="mt-1 w-full rounded-md border border-[var(--ops-border)] bg-transparent px-2 py-1.5 font-mono text-xs text-[var(--ops-fg)]"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          variant="outline"
          size="sm"
          disabled={save.isPending}
        >
          Save {client.clientId}
        </Button>
        {error ? (
          <p className="text-sm text-[var(--ops-destructive)]">{error}</p>
        ) : null}
      </div>
    </form>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-[var(--ops-border)] px-3 py-2">
      <p className="text-xs text-[var(--ops-muted)]">{label}</p>
      <p className="mt-0.5 font-mono text-lg text-[var(--ops-fg)]">{value}</p>
    </div>
  );
}

/**
 * MCP connector — operator view.
 *
 * Counts and states only: no budget data, no payees, no amounts. The
 * connector hands a captain's budget data to a third-party AI client, so
 * the operator surface stays metadata only.
 */
export function OpsMcpPanel({ hideChrome = false }: { hideChrome?: boolean }) {
  const qc = useQueryClient();
  const [confirmAll, setConfirmAll] = useState(false);

  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () =>
      fetchOpsJson<{ report: OpsMcpReport }>("/api/ops/mcp-integration"),
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  const revoke = useMutation({
    mutationFn: async (body: { all?: boolean; clientId?: string }) => {
      await fetchOpsJson("/api/ops/mcp-integration", {
        method: "POST",
        body: JSON.stringify(body),
      });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });

  if (query.isLoading) {
    return (
      <p className="text-sm text-[var(--ops-muted)]">Loading MCP connector…</p>
    );
  }
  if (query.error || !query.data) {
    return (
      <OpsErrorCard
        title="Could not load the MCP connector status"
        message={
          query.error instanceof Error ? query.error.message : "Unknown error"
        }
      />
    );
  }

  const report = query.data.report;
  const status = report.connectorEnabled ? "ok" : "warn";
  const detail = report.connectorEnabled
    ? "Connector is live"
    : report.envEnabled
      ? "Paused in Ops"
      : "Off — env hard-off";

  return (
    <div className="space-y-5">
      {hideChrome ? null : (
        <OpsPageHeader
          title="MCP connector"
          description="Read-only connector for AI clients (Grok Bot, Cursor). Counts and states only, no captain budget data."
        />
      )}

      <section
        aria-label="MCP connector status"
        className={cn(
          "rounded-xl border bg-[var(--ops-panel)] px-4 py-3 sm:px-5",
          status === "ok"
            ? "border-[var(--ops-border)]"
            : "border-amber-500/35 dark:border-amber-500/30",
        )}
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <HealthStatusPill status={status} detail={detail} />
          {!report.connectorEnabled ? (
            <p className="text-sm text-[var(--ops-muted)]">
              No AI client can reach Westara right now.
            </p>
          ) : null}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Connected captains" value={report.connectedCaptains} />
        <Stat label="Active grants" value={report.totals.activeGrants} />
        <Stat label="Live tokens" value={report.totals.liveTokens} />
        <Stat label="Calls (24 h)" value={report.totals.callsLast24Hours} />
      </div>

      <section className="rounded-xl border border-[var(--ops-border)] bg-[var(--ops-panel)] px-4 py-3 sm:px-5">
        <h2 className="text-sm font-medium text-[var(--ops-fg)]">Wiring</h2>
        <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
            <dt className="text-[var(--ops-muted)]">Endpoint</dt>
            <dd className="min-w-0 break-all font-mono text-sm text-[var(--ops-fg)]">
              {report.resourceUri}
            </dd>
          </div>
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <dt className="text-[var(--ops-muted)]">Env hard-off</dt>
            <dd className="text-[var(--ops-fg)]">
              {report.envEnabled ? "on" : "off"}
            </dd>
          </div>
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <dt className="text-[var(--ops-muted)]">Ops soft pause</dt>
            <dd className="text-[var(--ops-fg)]">
              {report.platformFlag === null
                ? "inherits env"
                : report.platformFlag
                  ? "on"
                  : "off"}
            </dd>
          </div>
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <dt className="text-[var(--ops-muted)]">Static bearer</dt>
            <dd className="text-[var(--ops-fg)]">
              {staticBearerLabel(report)}
            </dd>
          </div>
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <dt className="text-[var(--ops-muted)]">BANKSapi rows</dt>
            <dd className="text-[var(--ops-fg)]">
              {report.banksapiBlocked ? "blocked" : "allowed"}
            </dd>
          </div>
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <dt className="text-[var(--ops-muted)]">Rate limit</dt>
            <dd className="text-[var(--ops-fg)]">
              {report.rateLimits.perTokenMax}/token ·{" "}
              {report.rateLimits.perUserMax}/captain ·{" "}
              {report.rateLimits.globalMax} global
            </dd>
          </div>
        </dl>
      </section>

      <section className="rounded-xl border border-[var(--ops-border)] bg-[var(--ops-panel)] px-4 py-3 sm:px-5">
        <h2 className="text-sm font-medium text-[var(--ops-fg)]">
          Redirect URIs
        </h2>
        <p className="mt-1 text-sm text-[var(--ops-muted)]">
          One exact callback per line for grok, grok-bot, and cursor. An empty
          list denies every redirect. https, localhost http, or a private scheme
          such as cursor://. Saving replaces the whole list. MCP Inspector web
          is http://127.0.0.1:6274/oauth/callback. CLI and TUI are
          http://127.0.0.1:6276/oauth/callback. localhost is a different string.
        </p>
        <div className="mt-3 space-y-4">
          {report.clients.length === 0 ? (
            <p className="text-sm text-[var(--ops-muted)]">
              No pre-registered clients. Migration 0182 seeds grok, grok-bot,
              and cursor.
            </p>
          ) : (
            report.clients.map((client) => (
              <ClientRedirectForm key={client.clientId} client={client} />
            ))
          )}
        </div>
      </section>

      <section className="rounded-xl border border-[var(--ops-border)] bg-[var(--ops-panel)] px-4 py-3 sm:px-5">
        <h2 className="text-sm font-medium text-[var(--ops-fg)]">
          Tool usage (30 days)
        </h2>
        {report.toolUsage.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--ops-muted)]">
            No tool calls in the last 30 days.
          </p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm">
            {report.toolUsage.map((row) => (
              <li
                key={row.tool}
                className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5"
              >
                <span className="min-w-0 break-all font-mono text-sm text-[var(--ops-fg)]">
                  {row.tool}
                </span>
                <span className="text-[var(--ops-muted)]">
                  {row.calls} calls
                  {row.errors > 0 ? ` · ${row.errors} errors` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-[var(--ops-border)] bg-[var(--ops-panel)] px-4 py-3 sm:px-5">
        <h2 className="text-sm font-medium text-[var(--ops-fg)]">
          Connections
        </h2>
        {report.connections.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--ops-muted)]">
            No captain has connected an AI client.
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5 text-sm">
            {report.connections.map((row) => (
              <li
                key={`${row.email}-${row.clientId}`}
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5"
              >
                <span className="min-w-0 truncate text-[var(--ops-fg)]">
                  {row.email}
                  <span className="ml-2 font-mono text-xs text-[var(--ops-muted)]">
                    {row.clientId}
                  </span>
                </span>
                <span className="text-xs text-[var(--ops-muted)]">
                  {row.scopes.length} scope{row.scopes.length === 1 ? "" : "s"}
                  {row.lastUsedAt
                    ? ` · last ${row.lastUsedAt.slice(0, 10)}`
                    : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-red-500/35 bg-[var(--ops-panel)] px-4 py-3 sm:px-5 dark:border-red-500/30">
        <h2 className="flex items-center gap-2 text-sm font-medium text-[var(--ops-fg)]">
          <ShieldAlert className="h-4 w-4" aria-hidden />
          Kill switch
        </h2>
        <p className="mt-1 text-sm text-[var(--ops-muted)]">
          Revoking a grant deletes its tokens. Every access token stops working
          immediately and the captain has to consent again.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={revoke.isPending || report.totals.activeGrants === 0}
            onClick={() => revoke.mutate({ all: true })}
          >
            Revoke every connection
          </Button>
          {confirmAll ? (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={revoke.isPending}
              onClick={() => {
                revoke.mutate({ all: true });
                setConfirmAll(false);
              }}
            >
              Yes, revoke all
            </Button>
          ) : null}
        </div>
      </section>
    </div>
  );
}
