"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { mcpRedirectHost } from "@/lib/captain/mcp/mcp-cimd-shared";
import {
  MCP_SCOPE_ORDER,
  mcpAuthorizationIssuer,
  mcpAuthorizationRedirect,
  mcpScopeIndex,
  parseMcpScopes,
} from "@/lib/captain/mcp/mcp-shared";
import { cn } from "@/lib/utils";

export type McpConsentRequest = {
  clientId: string;
  redirectUri: string;
  scope: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  state: string | null;
  resource: string | null;
};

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

/**
 * Consent screen.
 *
 * Requested reads start on, so Allow all is one click. Untick to narrow.
 * Art. 9 stays off and is granted later on Connected apps.
 */
export function McpConsentScreen({
  request,
  issuer,
  privacyHref,
}: {
  request: McpConsentRequest;
  /** Authorization-server issuer from the server render. Matches metadata. */
  issuer: string;
  /** Privacy policy (MCP section) shown before any data is shared. */
  privacyHref?: string;
}) {
  const t = useTranslations("mcp");
  const { toastCaptainError } = useCaptainErrorToast();
  const requested = MCP_SCOPE_ORDER.filter((scope) =>
    parseMcpScopes(request.scope).includes(scope),
  );
  // Every requested read starts on, so Allow all is one click.
  // Art. 9 stays off and is not in this list.
  const [selected, setSelected] = useState<string[]>(() => [...requested]);
  const [busy, setBusy] = useState(false);
  const allOn =
    requested.length > 0 &&
    requested.every((scope) => selected.includes(scope));

  function toggle(scope: string) {
    setSelected((current) =>
      current.includes(scope)
        ? current.filter((item) => item !== scope)
        : [...current, scope],
    );
  }

  async function grant(scopesToGrant: readonly string[]) {
    if (busy || scopesToGrant.length === 0) return;
    setSelected([...scopesToGrant]);
    setBusy(true);
    try {
      const result = await captainFetchJson<{
        code: string;
        iss?: string;
        issuer?: string;
      }>("/api/mcp/authorize/grant", {
        method: "POST",
        body: JSON.stringify({
          clientId: request.clientId,
          redirectUri: request.redirectUri,
          scope: scopesToGrant.join(" "),
          requestedScope: request.scope,
          codeChallenge: request.codeChallenge,
          codeChallengeMethod: request.codeChallengeMethod,
          state: request.state,
          resource: request.resource,
          includeArt9: false,
        }),
      });
      window.location.href = mcpAuthorizationRedirect({
        redirectUri: request.redirectUri,
        code: result.code,
        state: request.state,
        issuer: mcpAuthorizationIssuer(
          [issuer, result.issuer, result.iss],
          window.location.origin,
        ),
      });
    } catch (err) {
      toastCaptainError(t("toasts.grantFailed"), err);
      setBusy(false);
    }
  }

  // MCP authorization spec: show where the browser goes after consent.
  const redirectHost = mcpRedirectHost(request.redirectUri);

  function deny() {
    window.location.href = new URL(
      "/settings/connected-apps",
      window.location.origin,
    ).toString();
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <p className="text-sm text-pretty">{t("mcpOnBody")}</p>
        {redirectHost ? (
          <p className="captain-type-meta text-pretty text-muted-foreground">
            {t("consentReturnTo", { host: redirectHost })}
          </p>
        ) : null}
        <p className="captain-type-meta text-pretty text-muted-foreground">
          {t("mcpOnProvider")} {t("mcpOnRevoke")}
        </p>
        <p className="captain-type-meta text-pretty text-muted-foreground">
          {t("mcpArt9.mcpOnNote")}
        </p>
        {privacyHref ? (
          <p className="captain-type-meta text-pretty">
            <a
              href={privacyHref}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2"
            >
              {t("consentPrivacyLink")}
            </a>
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          type="button"
          className="captain-button-gold captain-touch h-11"
          disabled={busy || selected.length === 0}
          onClick={() => void grant(selected)}
        >
          {allOn ? t("allowAll") : t("allowSelected")}
        </Button>
        <button
          type="button"
          className="captain-touch captain-focus-ring inline-flex h-11 items-center text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-50"
          disabled={busy}
          onClick={deny}
        >
          {t("deny")}
        </button>
      </div>

      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-medium text-foreground">
            {t("consentAreas")}
          </h2>
          <button
            type="button"
            className="captain-focus-ring text-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline disabled:opacity-50"
            disabled={busy || requested.length === 0}
            onClick={() => {
              if (allOn) {
                setSelected([]);
                return;
              }
              void grant(requested);
            }}
          >
            {allOn ? t("clearAreas") : t("allowAll")}
          </button>
        </div>
        <ul className="divide-y divide-border/40 overflow-hidden rounded-lg border border-border/40">
          {requested.map((scope) => {
            const hintKey = mcpScopeIndex(scope);
            return (
              <li key={scope}>
                <label
                  className={cn(
                    "flex min-h-11 cursor-pointer items-start gap-3 px-3 py-3",
                    "transition-colors duration-captain-whisper ease-captain-calm",
                    "hover:bg-muted/40",
                  )}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 shrink-0 rounded border-border accent-[var(--captain-gold)]"
                    checked={selected.includes(scope)}
                    disabled={busy}
                    onChange={() => toggle(scope)}
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">
                      {t(SCOPE_LABELS[scope] ?? "scopeSummary")}
                    </span>
                    {hintKey >= 0 ? (
                      <span className="captain-type-meta block text-pretty text-muted-foreground">
                        {t(`scopeHints.${hintKey}`)}
                      </span>
                    ) : null}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
