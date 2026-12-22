"use client";

import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Copy } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainStatusPill } from "@/components/captain/status-pill";
import { Button } from "@/components/ui/button";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { formatDateTime } from "@/lib/captain/core/formatters";
import { mcpScopeForTool } from "@/lib/captain/mcp/mcp-shared";
import { captainToast } from "@/lib/captain/toast/captain-toast";

type McpConnection = {
  clientId: string;
  scopes: string[];
  includeArt9: boolean;
  grantedAt: string;
  lastUsedAt: string | null;
};

type McpCall = {
  id: number;
  clientId: string;
  tool: string;
  scopes: string[];
  result: string;
  rowCount: number;
  createdAt: string;
};

type McpConnectionsPayload = {
  connections: McpConnection[];
  recentCalls: McpCall[];
};

const QUERY_KEY = ["settings", "mcp-connections"] as const;

/** Existing scope* labels. Read-only on the list. No new copy. */
const SCOPE_LABELS: Record<string, string> = {
  "budget.summary.read": "scopeSummary",
  "budget.transactions.read": "scopeTransactions",
  "budget.rules.read": "scopeRules",
  "budget.contracts.read": "scopeContracts",
  "cash.wallets.read": "scopeCashWallets",
  "wealth.holdings.read": "scopeHoldings",
  "wealth.illiquid.read": "scopeIlliquid",
  "budget.savings_goals.read": "scopeSavingsGoals",
  "wealth.net_worth.read": "scopeNetWorth",
  "wealth.accounts.read": "scopeAccounts",
  "household.members.read": "scopeMembers",
  "budget.forecast.read": "scopeForecast",
};

const SECTION_CARD = "rounded-lg border border-border/60 p-4";
const STEP_BADGE_CLASS =
  "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border border-border/70 font-mono text-xs font-medium text-foreground";

function McpSetupGuide({ mcpServerUrl }: { mcpServerUrl?: string }) {
  const t = useTranslations("mcp");
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | null>(null);
  const serverUrl = mcpServerUrl?.trim() ?? "";

  useEffect(() => {
    return () => {
      if (copiedTimer.current !== null) {
        window.clearTimeout(copiedTimer.current);
      }
    };
  }, []);

  async function copyServerUrl() {
    if (!serverUrl) return;
    try {
      await navigator.clipboard.writeText(serverUrl);
      setCopied(true);
      captainToast.success(t("toasts.linkCopied"));
      if (copiedTimer.current !== null) {
        window.clearTimeout(copiedTimer.current);
      }
      copiedTimer.current = window.setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      captainToast.error(t("toasts.linkCopyFailed"));
    }
  }

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm leading-relaxed text-pretty text-muted-foreground">
        {t("setup.lead")}
      </p>
      <ol className="space-y-4">
        <li className="flex items-start gap-3">
          <span aria-hidden="true" className={STEP_BADGE_CLASS}>
            1
          </span>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="space-y-0.5">
              <p className="text-sm font-medium leading-snug text-foreground">
                {t("setup.step1Title")}
              </p>
              <p className="max-w-prose text-sm leading-relaxed text-pretty text-muted-foreground">
                {t("setup.step1Body")}
              </p>
            </div>
            {serverUrl ? (
              <div className="flex flex-col gap-2 rounded-md border border-border/60 bg-muted/30 p-2.5 sm:flex-row sm:items-center sm:px-3 sm:py-2">
                <code className="min-w-0 flex-1 break-all font-mono text-sm text-foreground select-all">
                  {serverUrl}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  className="captain-button-outline captain-touch h-11 w-full shrink-0 gap-1.5 px-3 sm:h-10 sm:w-auto"
                  onClick={() => void copyServerUrl()}
                  aria-label={
                    copied ? t("setup.copied") : t("setup.copyLinkAria")
                  }
                >
                  {copied ? (
                    <Check className="size-4" aria-hidden="true" />
                  ) : (
                    <Copy className="size-4" aria-hidden="true" />
                  )}
                  <span>
                    {copied ? t("setup.copied") : t("setup.copyLink")}
                  </span>
                </Button>
              </div>
            ) : null}
          </div>
        </li>
        <li className="flex items-start gap-3">
          <span aria-hidden="true" className={STEP_BADGE_CLASS}>
            2
          </span>
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-sm font-medium leading-snug text-foreground">
              {t("setup.step2Title")}
            </p>
            <p className="max-w-prose text-sm leading-relaxed text-pretty text-muted-foreground">
              {t("setup.step2Body")}
            </p>
          </div>
        </li>
        <li className="flex items-start gap-3">
          <span aria-hidden="true" className={STEP_BADGE_CLASS}>
            3
          </span>
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-sm font-medium leading-snug text-foreground">
              {t("setup.step3Title")}
            </p>
            <p className="max-w-prose text-sm leading-relaxed text-pretty text-muted-foreground">
              {t("setup.step3Body")}
            </p>
          </div>
        </li>
      </ol>
      <div className="space-y-1 border-t border-border/50 pt-3">
        <p className="max-w-prose text-sm leading-relaxed text-pretty text-muted-foreground">
          {t("setup.readOnlyNote")}
        </p>
        <Link
          href={t("empty.helpHref")}
          className="captain-focus-ring captain-touch captain-type-meta inline-flex min-h-11 items-center text-muted-foreground underline-offset-4 transition-colors duration-captain-whisper ease-captain-calm hover:text-foreground hover:underline"
        >
          {t("empty.help")}
        </Link>
      </div>
    </div>
  );
}

function ScopeChips({
  scopes,
}: {
  scopes: readonly { id: string; label: string }[];
}) {
  if (scopes.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {scopes.map((scope) => (
        <li
          key={scope.id}
          className="rounded-md border border-border/60 px-2.5 py-1 text-sm leading-snug text-muted-foreground"
        >
          {scope.label}
        </li>
      ))}
    </ul>
  );
}

/**
 * Connected apps — this captain's MCP connections.
 *
 * Empty: one card with a copyable MCP link, three setup steps, and a help link.
 * No connect button — OAuth always starts in the AI app.
 * With connections: one card per client, a quiet disclosure to connect another
 * app, and recent calls in their own card.
 */
export function McpConnectionsSettings({
  mcpServerUrl,
}: {
  mcpServerUrl?: string;
}) {
  const t = useTranslations("mcp");
  const formatLocale = useFormatLocale();
  const { toastCaptainError } = useCaptainErrorToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<McpConnection | null>(null);
  const [art9Checked, setArt9Checked] = useState<Record<string, boolean>>({});

  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const result = await captainFetchJson<McpConnectionsPayload>(
        "/api/settings/mcp-connections",
      );
      return {
        connections: result.connections ?? [],
        recentCalls: result.recentCalls ?? [],
      };
    },
  });

  const data = query.data;
  if (!data) return null;

  async function setArt9(connection: McpConnection, on: boolean) {
    if (on && !art9Checked[connection.clientId]) return;
    setBusy(`art9:${connection.clientId}`);
    try {
      await captainFetchJson("/api/settings/mcp-connections", {
        method: "PATCH",
        body: JSON.stringify({
          clientId: connection.clientId,
          includeArt9: on,
        }),
      });
      captainToast.success(t(on ? "toasts.art9Granted" : "toasts.art9Revoked"));
      setArt9Checked((current) => ({
        ...current,
        [connection.clientId]: false,
      }));
      await query.refetch();
    } catch (err) {
      toastCaptainError(
        t(on ? "toasts.art9GrantFailed" : "toasts.art9RevokeFailed"),
        err,
      );
    } finally {
      setBusy(null);
    }
  }

  async function revoke(connection: McpConnection) {
    setBusy(connection.clientId);
    try {
      await captainFetchJson("/api/settings/mcp-connections", {
        method: "DELETE",
        body: JSON.stringify({ clientId: connection.clientId }),
      });
      captainToast.success(t("toasts.revoked"));
      setRevokeTarget(null);
      await query.refetch();
    } catch (err) {
      toastCaptainError(t("toasts.revokeFailed"), err);
    } finally {
      setBusy(null);
    }
  }

  function formatDate(value: string | null): string {
    if (!value) return t("never");
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return t("never");
    return formatDateTime(date, formatLocale);
  }

  function labelForScope(scope: string): string {
    return t(SCOPE_LABELS[scope] ?? "scopeSummary");
  }

  function labelForTool(tool: string): string {
    const scope = mcpScopeForTool(tool);
    const key = scope ? SCOPE_LABELS[scope] : undefined;
    if (key) return t(key);
    const readable = tool.replaceAll("_", " ").trim();
    return readable.length > 0 ? readable : tool;
  }

  const recentCalls =
    data.recentCalls.length > 0 ? (
      <section className={SECTION_CARD} aria-labelledby="mcp-recent-calls">
        <h2
          id="mcp-recent-calls"
          className="text-base font-semibold tracking-tight text-foreground"
        >
          {t("recentCalls")}
        </h2>
        <ul className="mt-1 divide-y divide-border/50">
          {data.recentCalls.slice(0, 10).map((call) => (
            <li
              key={call.id}
              className="flex items-start justify-between gap-3 py-3"
            >
              <p className="min-w-0 text-base leading-snug text-pretty sm:text-sm">
                <span className="font-medium text-foreground">
                  {labelForTool(call.tool)}
                </span>
                <span className="text-muted-foreground">
                  {" · "}
                  {t("callRows", { count: call.rowCount })}
                </span>
                {call.result === "ok" ? null : (
                  <span className="text-destructive">
                    {" · "}
                    {t("callError")}
                  </span>
                )}
              </p>
              <time
                dateTime={call.createdAt}
                className="shrink-0 text-base tabular-nums text-muted-foreground sm:text-sm"
              >
                {formatDate(call.createdAt)}
              </time>
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  const revokeDialog = (
    <CaptainConfirmDialog
      open={revokeTarget !== null}
      onOpenChange={(open) => {
        if (!open) setRevokeTarget(null);
      }}
      title={t("confirmRevokeTitle")}
      description={t("confirmRevokeDesc", {
        client: revokeTarget?.clientId ?? "",
      })}
      confirmLabel={t("confirmRevoke")}
      cancelLabel={t("cancel")}
      onConfirm={() => {
        if (revokeTarget) void revoke(revokeTarget);
      }}
      loading={busy !== null}
      variant="destructive"
    />
  );

  if (data.connections.length === 0) {
    return (
      <div className="space-y-4">
        <section
          className={`${SECTION_CARD} space-y-3 sm:p-5`}
          aria-labelledby="mcp-empty-title"
        >
          <h2
            id="mcp-empty-title"
            className="text-base font-semibold tracking-tight text-foreground"
          >
            {t("empty.title")}
          </h2>
          <McpSetupGuide mcpServerUrl={mcpServerUrl} />
        </section>
        {recentCalls}
        {revokeDialog}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {data.connections.map((connection) => {
        const art9On = connection.includeArt9;
        const checked = art9Checked[connection.clientId] === true;
        const scopeLabels = connection.scopes.map((scope) => ({
          id: scope,
          label: labelForScope(scope),
        }));
        return (
          <section
            key={connection.clientId}
            className={`${SECTION_CARD} space-y-3`}
            aria-labelledby={`mcp-connection-${connection.clientId}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
              <div className="min-w-0">
                <h2
                  id={`mcp-connection-${connection.clientId}`}
                  className="text-base font-semibold tracking-tight text-foreground"
                >
                  {connection.clientId}
                </h2>
                <p className="captain-type-meta mt-0.5 text-pretty text-muted-foreground">
                  {t("connectionDescription", {
                    granted: formatDate(connection.grantedAt),
                    lastUsed: formatDate(connection.lastUsedAt),
                  })}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <CaptainStatusPill tone="ok" label={t("connected")} />
                <Button
                  type="button"
                  variant="ghost"
                  className="captain-touch h-11 px-3 sm:h-10"
                  disabled={busy !== null}
                  onClick={() => setRevokeTarget(connection)}
                >
                  {t("revoke")}
                </Button>
              </div>
            </div>
            <ScopeChips scopes={scopeLabels} />
            <div className="space-y-3 border-t border-border/50 pt-3">
              <p className="text-sm leading-snug text-pretty text-muted-foreground">
                {art9On
                  ? t("mcpArt9.statusOn", { clientName: connection.clientId })
                  : t("mcpArt9.statusOff")}
              </p>
              {art9On ? (
                <Button
                  type="button"
                  variant="outline"
                  className="captain-button-outline captain-touch h-11 sm:h-10"
                  disabled={busy !== null}
                  onClick={() => void setArt9(connection, false)}
                >
                  {t("mcpArt9.revokeCta")}
                </Button>
              ) : (
                <details className="space-y-3">
                  <summary className="captain-focus-ring captain-touch flex min-h-11 cursor-pointer items-center text-sm font-medium text-foreground">
                    {t("mcpArt9.title")}
                  </summary>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-pretty text-muted-foreground">
                    {t("mcpArt9.body")}
                  </p>
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-1 size-4"
                      checked={checked}
                      onChange={(event) => {
                        const next = event.target.checked;
                        setArt9Checked((current) => ({
                          ...current,
                          [connection.clientId]: next,
                        }));
                      }}
                    />
                    <span className="text-sm leading-snug">
                      {t("mcpArt9.consentCheckbox")}
                    </span>
                  </label>
                  <Button
                    type="button"
                    variant="gold"
                    className="captain-touch h-11 sm:h-10"
                    disabled={busy !== null || !checked}
                    onClick={() => void setArt9(connection, true)}
                  >
                    {t("mcpArt9.enableCta")}
                  </Button>
                </details>
              )}
            </div>
          </section>
        );
      })}

      <details className="captain-disclosure group rounded-lg border border-border/60">
        <summary className="captain-focus-ring captain-touch flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-foreground [&::-webkit-details-marker]:hidden">
          <span>{t("setup.connectAnother")}</span>
          <ChevronDown
            className="size-4 shrink-0 text-muted-foreground transition-transform duration-captain-whisper ease-captain-calm group-open:rotate-180 motion-reduce:transition-none"
            aria-hidden="true"
          />
        </summary>
        <div className="captain-disclosure__panel">
          <div className="border-t border-border/50 p-4">
            <McpSetupGuide mcpServerUrl={mcpServerUrl} />
          </div>
        </div>
      </details>

      {recentCalls}
      {revokeDialog}
    </div>
  );
}
